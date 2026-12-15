import type { BookStyle, ColorGrade, PhotoArt } from './model';
import { DEFAULT_ACCENT } from './accent';
import { mulberry32 } from './random';

// Photos turned into something else: cut paper, screen prints, halftones, colour fields… Unlike a
// colour grade these redraw the picture, so they work on its pixels: one piece of code, run by the
// server both for what the page view shows and for print, so the two are the same picture at
// different sizes. Every measure is a share of the photo's short side.

export interface ArtEffect {
  id: string;
  name: string;
  hint: string;
  /** What its size slider changes. */
  size: string;
  /** Printed in inks rather than the photo's own colours: how many at most. 'own' = either. */
  inks?: 2 | 4 | 'own';
  /** Has a choice of how many colours. */
  colors?: boolean;
  angle?: boolean;
}

export const ART_EFFECTS: ArtEffect[] = [
  { id: 'cutpaper', name: 'Cut paper', hint: 'Flat shapes of colour, like a paper collage', size: 'Simpler', inks: 'own', colors: true },
  { id: 'screenprint', name: 'Screen print', hint: 'Three or four inks, one for each tone', size: 'Simpler', inks: 4 },
  { id: 'stamp', name: 'Linocut', hint: 'Two colours, carved like a block print', size: 'Simpler', inks: 2 },
  { id: 'halftone', name: 'Halftone', hint: 'Printed in dots, like an old newspaper', size: 'Dot size', inks: 2, angle: true },
  { id: 'lines', name: 'Engraving', hint: 'Drawn in lines that swell with the shadows', size: 'Line size', inks: 2, angle: true },
  { id: 'sketch', name: 'Ink sketch', hint: 'Outlines and shadows in ink', size: 'Looser', inks: 2 },
  { id: 'colorfield', name: 'Colour field', hint: 'Only its colours, swept into bands', size: 'More abstract', angle: true },
  { id: 'facets', name: 'Facets', hint: 'Broken into flat triangles', size: 'Facet size' },
  { id: 'mosaic', name: 'Blocks', hint: 'A grid of colour squares', size: 'Block size' },
  { id: 'sliced', name: 'Sliced', hint: 'Cut into strips and shifted', size: 'Strip width', angle: true },
  { id: 'kaleido', name: 'Mirrored', hint: 'Mirrored into a pattern', size: 'Zoom' },
  { id: 'paint', name: 'Painted', hint: 'Soft, flat brushstrokes', size: 'Brush size' },
];

export const artEffect = (id: string | undefined) => ART_EFFECTS.find((e) => e.id === id);

export const INK_SETS: { id: string; name: string; inks: string[] }[] = [
  { id: 'ink', name: 'Black ink', inks: ['#141414', '#8b8579', '#f4f0e6'] },
  { id: 'riso', name: 'Riso', inks: ['#1b2a6b', '#ff5a4a', '#fbe9d0'] },
  { id: 'bauhaus', name: 'Bauhaus', inks: ['#16161a', '#d8352a', '#f2b632', '#f3eee0'] },
  { id: 'clay', name: 'Clay', inks: ['#3a1d12', '#b5573a', '#e8b48a', '#faf0e4'] },
  { id: 'forest', name: 'Forest', inks: ['#10251e', '#3f7055', '#b9c89a', '#f3f0df'] },
  { id: 'midnight', name: 'Midnight', inks: ['#0d1222', '#2f4b8f', '#8fb4e8', '#f2f4fa'] },
  { id: 'plum', name: 'Plum', inks: ['#2a0f2b', '#8e2f62', '#f08a6b', '#ffe3cf'] },
  { id: 'sea', name: 'Sea', inks: ['#06303d', '#127a85', '#7fd1c0', '#f4f7ec'] },
];

const rgbOf = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) || 0) as [number, number, number];
const brightness = ([r, g, b]: ArrayLike<number> & Iterable<number>) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

/** The book's own colours as inks, dark to light. */
export const bookInks = (s: Pick<BookStyle, 'background' | 'textColor' | 'accentColor'>): string[] =>
  [...new Set([s.textColor, s.accentColor ?? DEFAULT_ACCENT, s.background])].sort((a, b) => brightness(rgbOf(a)) - brightness(rgbOf(b)));

/** An effect as first put on: in the book's colours, if it needs inks. */
export function newArt(id: string, style: Pick<BookStyle, 'background' | 'textColor' | 'accentColor'>): PhotoArt {
  const e = artEffect(id);
  return { id, size: 50, ...(e?.inks && e.inks !== 'own' ? { inks: bookInks(style) } : {}), ...(e?.colors ? { colors: 6 } : {}) };
}

/** The effect on a photo: its own, else its page's, else the document's. */
export const artOf = (grades: (ColorGrade | undefined)[]): PhotoArt | undefined => grades.find((g) => g?.art)?.art;

/** Anything claiming to be an effect, made safe to use. */
export function cleanArt(raw: unknown): PhotoArt | undefined {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<PhotoArt>;
  if (!artEffect(r.id)) return undefined;
  const num = (v: unknown, lo: number, hi: number, or: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : or);
  const inks = Array.isArray(r.inks) ? r.inks.filter((c): c is string => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)).slice(0, 6) : [];
  return {
    id: r.id!, size: num(r.size, 0, 100, 50), ...(inks.length > 1 ? { inks } : {}), ...(r.colors !== undefined ? { colors: Math.round(num(r.colors, 2, 10, 6)) } : {}),
    ...(r.strength !== undefined ? { strength: num(r.strength, 0, 1, 1) } : {}), ...(r.angleDeg !== undefined ? { angleDeg: num(r.angleDeg, -180, 180, 0) } : {}),
  };
}

// ---- pixels ------------------------------------------------------------------------------------

/** RGBA, 8 bits. */
export interface ArtImage {
  data: Uint8Array;
  width: number;
  height: number;
}

/** One value per pixel. */
interface Field {
  v: Float32Array;
  w: number;
  h: number;
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (lo: number, hi: number, x: number) => {
  const t = clamp01((x - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
};

function channel(p: ArtImage, c: number): Field {
  const v = new Float32Array(p.width * p.height);
  for (let i = 0; i < v.length; i++) v[i] = p.data[i * 4 + c] / 255;
  return { v, w: p.width, h: p.height };
}

/** How bright each pixel is. See-through ones count as white. */
function luma(p: ArtImage): Field {
  const v = new Float32Array(p.width * p.height);
  for (let i = 0, j = 0; i < v.length; i++, j += 4) {
    const a = p.data[j + 3] / 255;
    v[i] = ((0.2126 * p.data[j] + 0.7152 * p.data[j + 1] + 0.0722 * p.data[j + 2]) / 255) * a + 1 - a;
  }
  return { v, w: p.width, h: p.height };
}

/** Spread so the darkest and lightest parts reach black and white. */
function stretch(f: Field): Field {
  const bins = new Uint32Array(256);
  for (const x of f.v) bins[Math.min(255, Math.max(0, Math.round(x * 255)))]++;
  const at = (share: number) => {
    let n = 0;
    for (let i = 0; i < 256; i++) {
      n += bins[i];
      if (n >= share * f.v.length) return i / 255;
    }
    return 1;
  };
  const lo = at(0.02);
  const span = Math.max(0.08, at(0.98) - lo);
  return { ...f, v: f.v.map((x) => clamp01((x - lo) / span)) };
}

/** Evened out, part of the way to having as much of every tone as any other: no photo comes out all ink, or all paper. */
function even(f: Field, share = 0.6): Field {
  const bins = new Float64Array(256);
  const bin = (x: number) => Math.min(255, Math.max(0, Math.round(x * 255)));
  for (const x of f.v) bins[bin(x)]++;
  let n = 0;
  const rank = bins.map((b) => {
    const mid = n + b / 2;
    n += b;
    return mid / f.v.length;
  });
  // Between neighbouring tones too, so smooth parts stay smooth.
  return { ...f, v: f.v.map((x) => {
    const p = clamp01(x) * 255;
    const i = Math.min(254, Math.floor(p));
    return lerp(x, lerp(rank[i], rank[i + 1], p - i), share);
  }) };
}

/** Box blur along rows (`dx` radius) and columns (`dy`), edges held. */
function box(f: Field, dx: number, dy = dx): Field {
  const pass = (src: Float32Array, n: number, lines: number, step: number, next: number, r: number) => {
    const out = new Float32Array(src.length);
    for (let l = 0; l < lines; l++) {
      const o = l * next;
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += src[o + Math.min(n - 1, Math.max(0, i)) * step];
      for (let i = 0; i < n; i++) {
        out[o + i * step] = sum / (2 * r + 1);
        sum += src[o + Math.min(n - 1, i + r + 1) * step] - src[o + Math.max(0, i - r) * step];
      }
    }
    return out;
  };
  let v = f.v;
  if (dx >= 1) v = pass(v, f.w, f.h, 1, f.w, Math.round(dx));
  if (dy >= 1) v = pass(v, f.h, f.w, f.w, 1, Math.round(dy));
  return { ...f, v };
}

/** Close enough to a Gaussian. */
const soft = (f: Field, r: number) => (r < 1 ? f : box(box(f, r), r));

/** A field's value at a point of an image `W` × `H` laid over it. */
function reader(f: Field, W: number, H: number): (x: number, y: number) => number {
  const kx = f.w / W;
  const ky = f.h / H;
  return (x, y) => {
    const sx = Math.min(f.w - 1, Math.max(0, (x + 0.5) * kx - 0.5));
    const sy = Math.min(f.h - 1, Math.max(0, (y + 0.5) * ky - 0.5));
    const x0 = sx | 0;
    const y0 = sy | 0;
    const x1 = x0 + 1 < f.w ? x0 + 1 : x0;
    const y1 = y0 + 1 < f.h ? y0 + 1 : y0;
    const tx = sx - x0;
    const ty = sy - y0;
    const a = f.v[y0 * f.w + x0];
    const b = f.v[y0 * f.w + x1];
    const c = f.v[y1 * f.w + x0];
    const d = f.v[y1 * f.w + x1];
    return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
  };
}

/**
 * Flattens texture but keeps edges (a Kuwahara filter): each pixel takes the average of whichever
 * of the four squares around it is plainest.
 */
function flatten(rgb: Field[], r: number): Field[] {
  const { w, h } = rgb[0];
  const W = w + 1;
  const sums = (get: (i: number) => number) => {
    const s = new Float64Array(W * (h + 1));
    for (let y = 0; y < h; y++) {
      let row = 0;
      for (let x = 0; x < w; x++) {
        row += get(y * w + x);
        s[(y + 1) * W + x + 1] = s[y * W + x + 1] + row;
      }
    }
    return s;
  };
  const l = new Float32Array(w * h);
  for (let i = 0; i < l.length; i++) l[i] = 0.2126 * rgb[0].v[i] + 0.7152 * rgb[1].v[i] + 0.0722 * rgb[2].v[i];
  const sl = sums((i) => l[i]);
  const s2 = sums((i) => l[i] * l[i]);
  const sc = rgb.map((f) => sums((i) => f.v[i]));
  const out = rgb.map(() => new Float32Array(w * h));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let best = Infinity;
      let pick = [0, 0, 0, 0, 1];
      for (let q = 0; q < 4; q++) {
        const x0 = Math.max(0, q & 1 ? x : x - r);
        const x1 = Math.min(w, (q & 1 ? x + r : x) + 1);
        const y0 = Math.max(0, q & 2 ? y : y - r);
        const y1 = Math.min(h, (q & 2 ? y + r : y) + 1);
        const n = (x1 - x0) * (y1 - y0);
        const of = (s: Float64Array) => s[y1 * W + x1] - s[y0 * W + x1] - s[y1 * W + x0] + s[y0 * W + x0];
        const m = of(sl) / n;
        const spread = of(s2) / n - m * m;
        if (spread < best) {
          best = spread;
          pick = [x0, x1, y0, y1, n];
        }
      }
      const [x0, x1, y0, y1, n] = pick;
      for (let c = 0; c < 3; c++) out[c][y * w + x] = (sc[c][y1 * W + x1] - sc[c][y0 * W + x1] - sc[c][y1 * W + x0] + sc[c][y0 * W + x0]) / n;
    }
  }
  return out.map((v) => ({ v, w, h }));
}

/** The few colours that sum a picture up, dark to light. */
function palette(rgb: Field[], k: number): number[][] {
  const n = rgb[0].v.length;
  const step = Math.max(1, Math.floor(n / 6000));
  const pts: number[][] = [];
  for (let i = 0; i < n; i += step) pts.push([rgb[0].v[i], rgb[1].v[i], rgb[2].v[i]]);
  const dist = (a: number[], b: number[]) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  // Start from colours as far apart as possible, so small bright details get one too.
  const mean = [0, 1, 2].map((c) => pts.reduce((s, p) => s + p[c], 0) / pts.length);
  let centres = [pts.reduce((b, p) => (dist(p, mean) < dist(b, mean) ? p : b), pts[0])];
  while (centres.length < k) {
    const far = pts.reduce<{ p: number[]; d: number }>((b, p) => {
      const d = Math.min(...centres.map((c) => dist(c, p)));
      return d > b.d ? { p, d } : b;
    }, { p: pts[0], d: -1 });
    if (far.d < 1e-4) break;
    centres.push(far.p);
  }
  for (let it = 0; it < 12; it++) {
    const acc = centres.map(() => [0, 0, 0, 0]);
    for (const p of pts) {
      let b = 0;
      for (let j = 1; j < centres.length; j++) if (dist(centres[j], p) < dist(centres[b], p)) b = j;
      acc[b][0] += p[0];
      acc[b][1] += p[1];
      acc[b][2] += p[2];
      acc[b][3]++;
    }
    centres = centres.map((c, j) => (acc[j][3] ? acc[j].slice(0, 3).map((x) => x / acc[j][3]) : c));
  }
  return centres.sort((a, b) => brightness(a) - brightness(b));
}

// ---- the effects ---------------------------------------------------------------------------------

/**
 * Redraw a picture. `full`: the picture at the size to make; `small`: the same one smaller, for
 * working out shapes. Returns a new picture the size of `full`.
 */
export function stylize(small: ArtImage, full: ArtImage, art: PhotoArt): ArtImage {
  const { width: W, height: H } = full;
  const t = (art.size ?? 50) / 100;
  const short = Math.min(W, H);
  const sShort = Math.min(small.width, small.height);
  const out = new Uint8Array(W * H * 4);
  const inks = (art.inks ?? ['#141414', '#f4f0e6']).map(rgbOf);
  const dark = inks[0];
  const light = inks[inks.length - 1];
  const turn = ((art.angleDeg ?? 0) * Math.PI) / 180;

  /** Every pixel's colour, 0–255. See-through parts stay so. */
  const each = (fn: (x: number, y: number, i: number) => ArrayLike<number>) => {
    for (let y = 0, i = 0; y < H; y++) {
      for (let x = 0; x < W; x++, i += 4) {
        const c = fn(x, y, i);
        out[i] = c[0];
        out[i + 1] = c[1];
        out[i + 2] = c[2];
        out[i + 3] = full.data[i + 3];
      }
    }
  };
  const c3 = [0, 0, 0];
  /** Between paper and ink: 1 = all ink. */
  const inked = (a: number) => {
    for (let c = 0; c < 3; c++) c3[c] = light[c] + (dark[c] - light[c]) * a;
    return c3;
  };
  const rgb = () => [0, 1, 2].map((c) => channel(small, c));
  const smooth = (fs: Field[]) => {
    const read = fs.map((f) => reader(f, W, H));
    each((x, y) => {
      for (let c = 0; c < 3; c++) c3[c] = read[c](x, y) * 255;
      return c3;
    });
  };

  switch (art.id) {
    case 'paint': {
      const r = Math.max(1, Math.round(sShort * lerp(0.004, 0.018, t)));
      smooth(flatten(flatten(rgb(), r), Math.max(1, Math.round(r * 0.6))));
      break;
    }
    case 'cutpaper': {
      const r = Math.max(1, Math.round(sShort * lerp(0.006, 0.032, t)));
      const flat = flatten(flatten(rgb(), r), r).map((f) => soft(f, r * 0.25));
      const colours = palette(flat, art.colors ?? 6);
      const k = colours.length;
      const n = small.width * small.height;
      const masks = colours.map(() => new Float32Array(n));
      for (let i = 0; i < n; i++) {
        let b = 0;
        let bd = Infinity;
        for (let j = 0; j < k; j++) {
          const d = (flat[0].v[i] - colours[j][0]) ** 2 + (flat[1].v[i] - colours[j][1]) ** 2 + (flat[2].v[i] - colours[j][2]) ** 2;
          if (d < bd) [bd, b] = [d, j];
        }
        masks[b][i] = 1;
      }
      // Each colour's shape, its edges rounded off; the strongest one shows.
      const read = masks.map((v) => reader(soft({ v, w: small.width, h: small.height }, Math.max(1.5, r * 0.4)), W, H));
      const ink = colours.map((c, j) => {
        // A little livelier than life: paper comes in clean colours.
        if (!art.inks) return c.map((x) => 255 * clamp01(brightness(c) * 255 + (x - brightness(c) * 255) * 1.3));
        const at = k > 1 ? (j / (k - 1)) * (inks.length - 1) : 0;
        const i = Math.min(inks.length - 2, Math.floor(at));
        return [0, 1, 2].map((q) => lerp(inks[i][q], inks[i + 1][q], at - i));
      });
      each((x, y) => {
        let b = 0;
        let best = -1;
        let next = -1;
        let second = 0;
        for (let j = 0; j < k; j++) {
          const v = read[j](x, y);
          if (v > best) {
            [next, second] = [best, b];
            [best, b] = [v, j];
          } else if (v > next) [next, second] = [v, j];
        }
        // A hair of blending where two shapes meet, so edges aren't jagged.
        const edge = 0.5 - 0.5 * clamp01((best - next) / 0.06);
        for (let c = 0; c < 3; c++) c3[c] = ink[b][c] + (ink[second][c] - ink[b][c]) * edge;
        return c3;
      });
      break;
    }
    case 'screenprint': {
      const r = Math.max(1, sShort * lerp(0.002, 0.016, t));
      const tone = stretch(soft(flatten(rgb(), Math.max(1, Math.round(r))).reduce<Field>((l, f, c) => {
        const k = [0.2126, 0.7152, 0.0722][c];
        for (let i = 0; i < l.v.length; i++) l.v[i] += f.v[i] * k;
        return l;
      }, { v: new Float32Array(small.width * small.height), w: small.width, h: small.height }), r * 0.5));
      const read = reader(even(tone), W, H);
      const n = inks.length;
      each((x, y) => {
        const v = Math.min(0.9999, read(x, y)) * n;
        const k = Math.floor(v);
        const up = k < n - 1 ? ease(0.96, 1.0, v - k) * 0.5 : 0;
        const down = k > 0 ? (1 - ease(0, 0.04, v - k)) * 0.5 : 0;
        for (let c = 0; c < 3; c++) c3[c] = inks[k][c] + (up ? (inks[k + 1][c] - inks[k][c]) * up : 0) + (down ? (inks[k - 1][c] - inks[k][c]) * down : 0);
        return c3;
      });
      break;
    }
    case 'stamp': {
      const l = stretch(luma(small));
      const around = soft(l, sShort * 0.09);
      const local: Field = { ...l, v: l.v.map((x, i) => x - (around.v[i] - 0.5) * 0.55) };
      const read = reader(soft(local, Math.max(1, sShort * lerp(0.002, 0.012, t))), W, H);
      each((x, y) => inked(1 - ease(0.46, 0.51, read(x, y))));
      break;
    }
    case 'halftone': {
      const cell = Math.max(3, short * lerp(0.01, 0.04, t));
      const read = reader(soft(even(stretch(luma(small)), 0.4), (cell / short) * sShort * 0.3), W, H);
      const a = turn + Math.PI / 4;
      const [cs, sn] = [Math.cos(a) / cell, Math.sin(a) / cell];
      const edge = Math.min(0.35, 1.6 / cell);
      each((x, y) => {
        const u = x * cs + y * sn;
        const v = y * cs - x * sn;
        const spot = 0.5 + 0.25 * (Math.cos(2 * Math.PI * u) + Math.cos(2 * Math.PI * v));
        return inked(ease(-edge, edge, spot - 0.04 - read(x, y) * 0.94));
      });
      break;
    }
    case 'lines': {
      const cell = Math.max(4, short * lerp(0.008, 0.028, t));
      const read = reader(soft(even(stretch(luma(small)), 0.4), Math.max(1, (cell / short) * sShort * 0.5)), W, H);
      const [cs, sn] = [Math.cos(turn), Math.sin(turn)];
      const edge = Math.min(0.5, 2.4 / cell);
      each((x, y) => {
        const l = read(x, y);
        // Lines rise and fall with the light, which gives the picture its relief.
        const p = (y * cs - x * sn) / cell + l * 1.1;
        const ridge = Math.abs(p - Math.floor(p) - 0.5) * 2;
        return inked(1 - ease(-edge, edge, ridge - (0.94 - 0.86 * l)));
      });
      break;
    }
    case 'sketch': {
      const l = stretch(luma(small));
      const s = Math.max(0.6, sShort * lerp(0.0015, 0.008, t));
      const a = soft(l, Math.max(1, s));
      const b = soft(l, Math.max(2, s * 2.2));
      const p = 14;
      const x = l.v.map((_, i) => {
        const d = (1 + p) * a.v[i] - p * b.v[i];
        return d >= 0.55 ? 1 : 1 + Math.tanh(6 * (d - 0.55));
      });
      const read = reader(soft({ ...l, v: x }, 1), W, H);
      each((px, py) => inked(1 - ease(0.15, 0.85, read(px, py))));
      break;
    }
    case 'colorfield': {
      const upright = Math.abs(Math.sin(turn)) > 0.7;
      const r = (upright ? small.height : small.width) * lerp(0.12, 1.2, t);
      const thin = sShort * lerp(0.002, 0.012, t);
      const fs = rgb().map((f) => {
        let g = f;
        for (let i = 0; i < 3; i++) g = upright ? box(g, 0, r) : box(g, r, 0);
        return upright ? box(g, thin, 0) : box(g, 0, thin);
      });
      // Averaging greys colours; bring some of them back.
      for (let i = 0; i < fs[0].v.length; i++) {
        const l = 0.2126 * fs[0].v[i] + 0.7152 * fs[1].v[i] + 0.0722 * fs[2].v[i];
        for (const f of fs) f.v[i] = clamp01(l + (f.v[i] - l) * 1.35);
      }
      smooth(fs);
      break;
    }
    case 'mosaic': {
      const cell = short * lerp(0.025, 0.14, t);
      const nx = Math.max(2, Math.round(W / cell));
      const ny = Math.max(2, Math.round(H / cell));
      const fs = rgb().map((f) => reader(soft(f, Math.max(1, (small.width / nx) * 0.3)), nx, ny));
      const tiles = Array.from({ length: nx * ny }, (_, i) => fs.map((f) => f(i % nx, Math.floor(i / nx)) * 255));
      each((x, y) => tiles[Math.floor((y * ny) / H) * nx + Math.floor((x * nx) / W)]);
      break;
    }
    case 'facets': {
      const cell = short * lerp(0.035, 0.16, t);
      const nx = Math.max(2, Math.round(W / cell));
      const ny = Math.max(2, Math.round(H / cell));
      const rng = mulberry32(7);
      const pts = Array.from({ length: (nx + 1) * (ny + 1) }, (_, i) => {
        const [gx, gy] = [i % (nx + 1), Math.floor(i / (nx + 1))];
        const jog = () => (rng() - 0.5) * 0.75;
        const [jx, jy] = [jog(), jog()];
        return [(gx + (gx > 0 && gx < nx ? jx : 0)) * (W / nx), (gy + (gy > 0 && gy < ny ? jy : 0)) * (H / ny)];
      });
      const read = rgb().map((f) => reader(soft(f, Math.max(1, (cell / short) * sShort * 0.18)), W, H));
      const fill = (a: number[], b: number[], c: number[]) => {
        const [mx, my] = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3];
        const col = read.map((f) => f(mx, my) * 255);
        const side = (p: number[], q: number[], x: number, y: number) => (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]);
        const flip = side(a, b, c[0], c[1]) < 0 ? -1 : 1;
        const x1 = Math.min(W - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
        const y1 = Math.min(H - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
        for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))); y <= y1; y++) {
          for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))); x <= x1; x++) {
            const [px, py] = [x + 0.5, y + 0.5];
            if (side(a, b, px, py) * flip < -1e-6 || side(b, c, px, py) * flip < -1e-6 || side(c, a, px, py) * flip < -1e-6) continue;
            const i = (y * W + x) * 4;
            out[i] = col[0];
            out[i + 1] = col[1];
            out[i + 2] = col[2];
            out[i + 3] = full.data[i + 3];
          }
        }
      };
      for (let gy = 0; gy < ny; gy++) {
        for (let gx = 0; gx < nx; gx++) {
          const p = (x: number, y: number) => pts[y * (nx + 1) + x];
          const [a, b, c, d] = [p(gx, gy), p(gx + 1, gy), p(gx + 1, gy + 1), p(gx, gy + 1)];
          if (rng() < 0.5) {
            fill(a, b, c);
            fill(a, c, d);
          } else {
            fill(a, b, d);
            fill(b, c, d);
          }
        }
      }
      break;
    }
    case 'sliced': {
      const across = Math.abs(Math.sin(turn)) > 0.7;
      const [along, cross] = across ? [W, H] : [H, W];
      const n = Math.round(lerp(22, 5, t));
      const rng = mulberry32(11);
      const shift = Array.from({ length: n }, (_, i) => (i % 2 ? 1 : -1) * along * (0.05 + 0.07 * rng()));
      const bounce = (v: number, max: number) => {
        const m = ((Math.round(v) % (2 * max)) + 2 * max) % (2 * max);
        return m < max ? m : 2 * max - 1 - m;
      };
      for (let y = 0, i = 0; y < H; y++) {
        for (let x = 0; x < W; x++, i += 4) {
          const s = shift[Math.min(n - 1, Math.floor(((across ? y : x) * n) / cross))];
          const j = across ? (y * W + bounce(x + s, W)) * 4 : (bounce(y + s, H) * W + x) * 4;
          for (let c = 0; c < 4; c++) out[i + c] = full.data[j + c];
        }
      }
      break;
    }
    case 'kaleido': {
      const k = lerp(0.95, 0.4, t);
      for (let y = 0, i = 0; y < H; y++) {
        const sy = Math.min(H - 1, Math.floor(H * ((1 - k) / 2 + k * Math.abs((2 * y + 1) / H - 1))));
        for (let x = 0; x < W; x++, i += 4) {
          const sx = Math.min(W - 1, Math.floor(W * ((1 - k) / 2 + k * Math.abs((2 * x + 1) / W - 1))));
          const j = (sy * W + sx) * 4;
          for (let c = 0; c < 4; c++) out[i + c] = full.data[j + c];
        }
      }
      break;
    }
    default:
      out.set(full.data);
  }

  const mix = art.strength ?? 1;
  if (mix < 1) for (let i = 0; i < out.length; i++) out[i] = Math.round(full.data[i] + (out[i] - full.data[i]) * mix);
  return { data: out, width: W, height: H };
}
