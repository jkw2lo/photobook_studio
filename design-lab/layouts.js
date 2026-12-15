// Layout archetypes and their variants.
//
// A variant is a small resolver: (identity tokens, photo ids, text) → a resolved spread of plain data
// (frames and text boxes in millimetres, spread space: x 0–480, y 0–300, left page 0–240).
// That output is what an editor would store and what both the preview and a PDF renderer would draw.
//
// Two kinds of photo slot:
//   place(): the frame takes the photo's own proportions, as large as fits a box, aligned in it.
//   fill():  the frame is fixed (a bled page, a band, a cell); the photo is cropped around its focal point.
//
// Many variants are shared and read the identity's `behaviour` (bleed / butt / mat / stepped), so one
// geometry idea takes a different shape per identity without a hand-made copy for each.

import { PAGE } from './data/identities.js';
import { PHOTOS, aspect, orientation, dateLabel } from './data/photos.js';

const W = PAGE.width, H = PAGE.height, B = PAGE.bleed;

// ---------- geometry helpers ----------

/** Live area of a page (inside margins). page: 'L' | 'R'. */
export function live(I, page) {
  const m = I.margins;
  return page === 'L'
    ? { x0: m.outer, x1: W - m.inner, y0: m.top, y1: H - m.bottom }
    : { x0: W + m.inner, x1: 2 * W - m.outer, y0: m.top, y1: H - m.bottom };
}
const width = (a) => a.x1 - a.x0;
const height = (a) => a.y1 - a.y0;
const beh = (I) => I.behaviour ?? {};
const matOf = (I) => beh(I).mat ?? 0;

/** Column positions on a page grid. */
function grid(I, page) {
  const a = live(I, page), n = I.columns, g = Math.max(I.gap, 4);
  const col = (width(a) - (n - 1) * g) / n;
  return { col, x: (i) => a.x0 + i * (col + g), span: (k) => k * col + (k - 1) * g };
}

/** A frame with the photo's own aspect, as large as fits {x,y,w,h}, aligned by ax/ay ∈ [0,1]. */
function place(photo, box, ax = 0.5, ay = 0.5, extra = {}) {
  const a = aspect(photo);
  let w = box.w, h = w / a;
  if (box.h != null && h > box.h) { h = box.h; w = h * a; }
  return { kind: 'image', photo, x: box.x + (box.w - w) * ax, y: box.y + ((box.h ?? h) - h) * ay, w, h, ...extra };
}
/** A fixed frame; the photo is cropped to it around its focal point. */
const fill = (photo, x, y, w, h, extra = {}) => ({ kind: 'image', photo, x, y, w, h, fill: true, ...extra });
const bleedPage = (photo, page) => fill(photo, page === 'L' ? -B : W, -B, W + B, H + 2 * B);
const bleedSpread = (photo) => fill(photo, -B, -B, 2 * W + 2 * B, H + 2 * B);

/** Text box. y is the top edge, or the bottom edge when anchor: 'bottom'. */
const text = (role, x, y, w, content, opts = {}) => ({ kind: 'text', role, x, y, w, content, ...opts });
const bottom = (f) => f.y + f.h;
const right = (f) => f.x + f.w;

/** Photos in one row at a shared height, as large as fits width w (and maxH), aligned by ax. */
function row(photos, x0, w, y, maxH, gap, ax = 0) {
  const sum = photos.reduce((s, p) => s + aspect(p), 0);
  const h = Math.min(maxH, (w - gap * (photos.length - 1)) / sum);
  let x = x0 + (w - (h * sum + gap * (photos.length - 1))) * ax;
  return photos.map((p) => { const f = { kind: 'image', photo: p, x, y, w: h * aspect(p), h }; x += f.w + gap; return f; });
}

/** Two photos on one page: stacked or side by side, whichever shows them larger. */
function pagePair([a, b], box, gap) {
  const side = Math.min(box.h, (box.w - gap) / (aspect(a) + aspect(b)));             // shared height
  const stackW = Math.min(box.w, (box.h - gap) / (1 / aspect(a) + 1 / aspect(b)));    // shared width
  const sideArea = side * side * (aspect(a) + aspect(b));
  const stackArea = stackW * stackW * (1 / aspect(a) + 1 / aspect(b));
  if (sideArea >= stackArea) return row([a, b], box.x, box.w, box.y + (box.h - side) / 2, side, gap, 0.5);
  const fa = place(a, { x: box.x + (box.w - stackW) / 2, y: box.y + (box.h - stackW / aspect(a) - stackW / aspect(b) - gap) / 2, w: stackW });
  return [fa, place(b, { x: fa.x, y: bottom(fa) + gap, w: stackW })];
}

/** Split photos (in order) into k rows whose aspect sums are as even as possible (linear partition). */
function partition(photos, k) {
  const a = photos.map(aspect), n = a.length, pre = [0];
  for (const x of a) pre.push(pre[pre.length - 1] + x);
  const target = pre[n] / k, cost = (i, j) => (pre[j] - pre[i] - target) ** 2;
  const D = Array.from({ length: k + 1 }, () => Array(n + 1).fill(Infinity)), P = D.map((r) => r.map(() => 0));
  D[0][0] = 0;
  for (let r = 1; r <= k; r++) for (let j = r; j <= n; j++) for (let i = r - 1; i < j; i++) {
    const c = D[r - 1][i] + cost(i, j);
    if (c < D[r][j]) { D[r][j] = c; P[r][j] = i; }
  }
  const rows = []; let j = n;
  for (let r = k; r > 0; r--) { const i = P[r][j]; rows.unshift(photos.slice(i, j)); j = i; }
  return rows;
}

/**
 * Justified rows: every photo keeps its shape, each row shares one height, no orphans.
 * Tries every row count; a block too tall for maxH is scaled down (narrower, aligned by ax).
 * Keeps the arrangement that shows the photos largest.
 */
function justify(photos, x0, w, y0, maxH, gap, label = 0, maxRow = 400, ax = 0) {
  let best = null;
  for (let k = 1; k <= photos.length; k++) {
    const rows = partition(photos, k).map((r) => ({ r, h: (w - gap * (r.length - 1)) / r.reduce((s, p) => s + aspect(p), 0) }));
    const tallest = Math.max(...rows.map((q) => q.h));
    const imgH = rows.reduce((s, q) => s + q.h, 0), fixed = k * label + gap * (k - 1);
    const scale = Math.min(1, maxRow / tallest, (maxH - fixed) / imgH);
    const area = scale * scale * rows.reduce((s, q) => s + q.h * (w - gap * (q.r.length - 1)), 0);
    if (scale > 0 && (!best || area > best.area * 1.02)) best = { rows, scale, area };
  }
  const { rows, scale } = best, bw = (w - gap) * scale + gap; // approximate block width after scaling
  const frames = []; let y = y0;
  for (const q of rows) {
    const h = q.h * scale, rowW = q.r.reduce((s, p) => s + h * aspect(p), 0) + gap * (q.r.length - 1);
    let x = x0 + (w - rowW) * ax;
    for (const p of q.r) { frames.push({ kind: 'image', photo: p, x, y, w: h * aspect(p), h }); x += h * aspect(p) + gap; }
    y += h + label + gap;
  }
  return frames;
}

/** A block of fills that covers {x,y,w,h} exactly: balanced rows, each cropped a little to fit. */
function blockFill(photos, x0, y0, w, h, gap) {
  let best = null, bestErr = Infinity;
  for (let k = 1; k <= photos.length; k++) {
    const rows = partition(photos, k).map((r) => ({ r, h: (w - gap * (r.length - 1)) / r.reduce((s, p) => s + aspect(p), 0) }));
    const err = Math.abs(Math.log((rows.reduce((s, q) => s + q.h, 0) + gap * (k - 1)) / h));
    if (err < bestErr) { best = rows; bestErr = err; }
  }
  const scale = (h - gap * (best.length - 1)) / best.reduce((s, q) => s + q.h, 0);
  const frames = []; let y = y0;
  for (const q of best) {
    const rh = q.h * scale; let x = x0;
    q.r.forEach((p, i) => {
      const fw = i === q.r.length - 1 ? x0 + w - x : q.h * aspect(p);
      frames.push(fill(p, x, y, fw, rh)); x += fw + gap;
    });
    y += rh + gap;
  }
  return frames;
}

// ---------- captions (the identity decides how a caption reads, or that there are none) ----------

function caption(I, photo, n) {
  const p = PHOTOS[photo];
  if (I.captions === 'end') return null; // gathered in the index at the back
  if (I.captions === 'numbered') return `<b>${n ?? ''}</b>${n ? '&ensp;' : ''}${p.note}. ${p.place}, ${dateLabel(photo)}.`;
  if (I.captions === 'plate') return `${p.note}, ${dateLabel(photo)}`;
  return p.note;
}
const captionUnder = (I, f, n, opts = {}) =>
  text('caption', f.x, bottom(f) + (opts.gap ?? Math.max(I.gap, 4) + 1.5 + matOf(I)), opts.w ?? Math.max(f.w, 48), caption(I, f.photo, n), opts);
const captionList = (I, frames, start = 1) => {
  const parts = frames.map((f, i) => caption(I, f.photo, start + i)).filter(Boolean);
  return parts.length ? parts.join('<br>') : null;
};
/** Vertical label (Japanese Quiet): set top-to-bottom beside a photo. */
const vlabel = (x, y, content, opts = {}) => text('utility', x, y, 6, content, { vertical: true, color: 'muted', ...opts });

const pad2 = (n) => String(n).padStart(2, '0');

// ---------- archetypes ----------
// photos: A is the reference set; B and C swap in other shapes to test adaptability.
// pick: the variant each identity uses.

export const ARCHETYPES = [
  {
    id: 'title', code: 'S02', name: 'Title spread',
    purpose: 'Name the book and set its tone before any story begins.',
    photos: { A: ['arrival'], B: ['lakeDusk'], C: ['tilesSq'] },
    text: { title: 'Beijing', sub: 'Photographs, November 2026', dates: '20 — 30 November 2026' },
    pick: { editorial: 'image-title', quiet: 'quiet-title', monograph: 'frontispiece', grandtour: 'colour-title', atelier: 'atelier-title', heritage: 'frontispiece' },
    variants: {
      'image-title': {
        name: 'Image left, title right',
        resolve(I, [p], t) {
          const R = live(I, 'R'), g = grid(I, 'R');
          return {
            folios: false,
            items: [
              aspect(p) < 1 ? bleedPage(p, 'L') : place(p, { x: live(I, 'L').x0, y: 0, w: width(live(I, 'L')), h: H }, 0.5, 0.42),
              text('utility', R.x0, R.y0, g.span(3), t.dates, { color: 'accent' }),
              text('display', R.x0 - 1.5, 214, width(R), t.title, { anchor: 'bottom', size: 96 }),
              text('editorial', R.x0, 222, g.span(4), t.sub),
            ],
          };
        },
      },
      'quiet-title': {
        name: 'Photo on stone, title set vertically',
        resolve(I, [p], t) {
          const L = live(I, 'L'), R = live(I, 'R');
          const f = place(p, { x: L.x1 - 132, y: L.y0, w: 132, h: height(L) }, 1, 1);
          return {
            background: { L: 'stone' },
            items: [
              f,
              text('display', R.x1 - 12, R.y0 + 6, 12, t.title, { vertical: true, size: 24 }),
              vlabel(R.x1 - 26, R.y0 + 7, 'November 2026'),
            ],
          };
        },
      },
      frontispiece: {
        name: 'Frontispiece and title page',
        resolve(I, [p], t) {
          const L = live(I, 'L'), R = live(I, 'R');
          const f = place(p, { x: L.x0 + 18, y: 56, w: width(L) - 36, h: 176 }, 0.5, 0.5);
          return {
            items: [
              f,
              text('display', R.x0, 120, width(R), t.title, { align: 'center', size: 20 }),
              text('editorial', R.x0, 133, width(R), t.sub, { align: 'center' }),
            ],
          };
        },
      },
      'colour-title': {
        name: 'Colour page and a bled photograph',
        resolve(I, [p], t) {
          const L = live(I, 'L');
          return {
            background: { L: 'accentPage' }, folios: false,
            items: [
              aspect(p) < 1 ? bleedPage(p, 'R') : fill(p, W, -B, W + B, H + 2 * B),
              text('utility', L.x0, L.y0 + 2, 160, t.dates, { color: 'onAccent' }),
              text('display', L.x0 - 2, L.y1 - 14, width(L) + 20, t.title, { anchor: 'bottom', color: 'onAccent', size: 128 }),
              text('editorial', L.x0, L.y1 - 6, 160, t.sub, { color: 'onAccent' }),
            ],
          };
        },
      },
      'atelier-title': {
        name: 'Photo to the gutter, title at the head',
        resolve(I, [p], t) {
          const R = live(I, 'R');
          return {
            folios: false,
            items: [
              aspect(p) < 1 ? bleedPage(p, 'L') : fill(p, -B, -B, W + B, H + 2 * B),
              text('display', R.x0, R.y0, width(R), t.title, { size: 52 }),
              text('editorial', R.x0, R.y0 + 26, width(R), t.sub),
              text('utility', R.x0, R.y1, width(R), t.dates, { anchor: 'bottom', color: 'muted' }),
            ],
          };
        },
      },
    },
    explorations: [],
  },

  {
    id: 'opener', code: 'S01', name: 'Chapter opener',
    purpose: 'Mark a new place or day with one strong image and a clear title.',
    photos: { A: ['archWindow'], B: ['wallDusk'], C: ['tilesSq'] },
    text: { kicker: 'One · 25 November', title: 'The Wall', standfirst: 'A day on the ridges north of the city, from the first tower to the last light.', date: '25 November 2026', numeral: '01', roman: 'I' },
    pick: { editorial: 'title-bleed', quiet: 'quiet-plate', monograph: 'dark-field', grandtour: 'colour-opener', atelier: 'numeral-opener', heritage: 'plate-opener' },
    variants: {
      'title-bleed': {
        name: 'Title page facing a bled image',
        resolve(I, [p], t) {
          const L = live(I, 'L'), g = grid(I, 'L');
          return {
            folios: { R: false },
            items: [
              aspect(p) < 1 ? bleedPage(p, 'R') : place(p, { x: live(I, 'R').x0, y: 0, w: width(live(I, 'R')), h: H }, 0.5, 0.45),
              text('utility', L.x0, L.y0, g.span(3), t.kicker, { color: 'accent' }),
              text('display', L.x0 - 1.5, 206, width(L), t.title, { anchor: 'bottom' }),
              text('editorial', L.x0, 216, g.span(4), t.standfirst),
            ],
          };
        },
      },
      'dark-field': {
        name: 'Dark page facing a bled image',
        resolve(I, [p], t) {
          const L = live(I, 'L');
          return {
            background: { L: 'charcoal' }, folios: false,
            items: [
              aspect(p) < 1 ? bleedPage(p, 'R') : place(p, { x: live(I, 'R').x0, y: 0, w: width(live(I, 'R')), h: H }, 0.5, 0.45),
              text('display', L.x0, 128, width(L), t.title, { align: 'center', color: 'onDark' }),
              text('editorial', L.x0, 140, width(L), t.date, { align: 'center', color: 'onDark', opacity: 0.7 }),
            ],
          };
        },
      },
      'quiet-plate': {
        name: 'Vertical title facing a large photo',
        resolve(I, [p], t) {
          const L = live(I, 'L'), R = live(I, 'R');
          // The title runs down beside the gutter; the photo's foot is the page's foot.
          const f = place(p, { x: R.x0 + 14, y: R.y0, w: width(R) - 14, h: height(R) }, 1, 1);
          return {
            items: [
              f,
              text('display', L.x1 - 14, L.y0 + 4, 12, t.title, { vertical: true, size: 22 }),
              vlabel(L.x1 - 27, L.y0 + 5, t.kicker),
              text('editorial', L.x0, L.y1, 96, t.standfirst, { anchor: 'bottom', color: 'muted' }),
            ],
          };
        },
      },
      'colour-opener': {
        name: 'Bled photograph, title on the colour page',
        resolve(I, [p], t) {
          const R = live(I, 'R');
          return {
            background: { R: 'accentPage' }, folios: false,
            items: [
              aspect(p) < 1 ? bleedPage(p, 'L') : fill(p, -B, -B, W + B, H + 2 * B),
              text('utility', R.x0, R.y0 + 2, 160, t.kicker, { color: 'onAccent' }),
              text('display', R.x0 - 2, 196, width(R) + 10, t.title, { anchor: 'bottom', color: 'onAccent', size: 96 }),
              text('editorial', R.x0, 206, 150, t.standfirst, { color: 'onAccent' }),
            ],
          };
        },
      },
      'numeral-opener': {
        name: 'Photo to the gutter, chapter numeral',
        resolve(I, [p], t) {
          const R = live(I, 'R');
          return {
            folios: false,
            items: [
              aspect(p) < 1 ? bleedPage(p, 'L') : fill(p, -B, -B, W + B, H + 2 * B),
              text('numeral', R.x0 - 2, R.y0 - 4, 120, t.numeral, { size: 150 }),
              text('display', R.x0, R.y1 - 34, width(R), t.title, { anchor: 'bottom', size: 34 }),
              text('body', R.x0, R.y1 - 28, 120, t.standfirst),
            ],
          };
        },
      },
      'plate-opener': {
        name: 'Section title facing a matted plate',
        resolve(I, [p], t) {
          const L = live(I, 'L'), R = live(I, 'R');
          const f = place(p, { x: R.x0 + 12, y: 50, w: width(R) - 24, h: 180 }, 0.5, 0.5);
          return {
            folios: false,
            items: [
              f,
              text('editorial', L.x0, 112, width(L), t.roman, { align: 'center', size: 22 }),
              text('display', L.x0, 132, width(L), t.title, { align: 'center' }),
              text('caption', L.x0, 145, width(L), t.date, { align: 'center', color: 'muted' }),
            ],
          };
        },
      },
    },
    explorations: [
      {
        id: 'overlay', name: 'Title set over a spread-wide image', verdict: 'rejected',
        photos: ['wallDusk'],
        why: 'Tempting, and common in magazines, but it makes the title fight the photograph and puts type at the mercy of whatever sky the photo has. It also spends the strongest landscape of the chapter on the opener, leaving nothing for the panorama that follows.',
        resolve(I, [p], t) {
          const L = live(I, 'L');
          return {
            folios: false,
            items: [bleedSpread(p),
              text('utility', L.x0, L.y0, 120, t.kicker, { color: 'onImage' }),
              text('display', L.x0 - 1.5, L.y0 + 34, 200, t.title, { anchor: 'bottom', color: 'onImage' })],
          };
        },
      },
    ],
  },

  {
    id: 'panorama', code: 'H01', name: 'Panoramic hero',
    purpose: 'Let one wide photograph carry the spread; the turn of the page is the event.',
    photos: { A: ['wallDusk'], B: ['lakeDusk'], C: ['templeP'] },
    text: {},
    pick: { editorial: 'bleed-foot', quiet: 'band', monograph: 'full-bleed', grandtour: 'full-bleed', atelier: 'band-bleed', heritage: 'band' },
    variants: {
      'bleed-foot': {
        name: 'Bled image with a paper foot',
        resolve(I, [p]) {
          const L = live(I, 'L');
          const f = fill(p, -B, -B, 2 * W + 2 * B, 236 + B);
          return { items: [f, text('caption', L.x0, 244, 120, caption(I, p))] };
        },
      },
      'full-bleed': {
        name: 'Full bleed, no words',
        resolve(I, [p]) { return { folios: false, items: [bleedSpread(p)] }; },
      },
      band: {
        name: 'Letterbox band',
        resolve(I, [p]) {
          const L = live(I, 'L'), R = live(I, 'R');
          const quiet = beh(I).stepped, x0 = L.x0 + (quiet ? 0 : 6), w = R.x1 - (quiet ? 0 : 6) - x0, h = w / (quiet ? 2.3 : 2.5);
          const f = fill(p, x0, quiet ? 64 : 70, w, h);
          const items = [f, captionUnder(I, f, null, { w: 80 })];
          if (quiet) items.push(vlabel(R.x1 - 4, bottom(f) + 8, PHOTOS[p].place));
          return { items };
        },
      },
      'band-bleed': {
        name: 'Cinematic band, bled left and right',
        resolve(I, [p]) {
          const L = live(I, 'L');
          const f = fill(p, -B, 46, 2 * W + 2 * B, 186);
          return { items: [f, captionUnder(I, { ...f, x: L.x0 }, null, { w: 100 })] };
        },
      },
    },
    explorations: [],
  },

  {
    id: 'trio', code: 'E02', name: 'Asymmetric trio',
    purpose: 'Three photos of one place with a clear order of importance: the view, the walk, the detail.',
    photos: { A: ['wallBlue', 'wallRidge', 'cat'], B: ['plaza', 'lakeDusk', 'duckSq'], C: ['wallRidge', 'tilesSq', 'cat'] },
    text: {},
    pick: { editorial: 'large-medium-small', quiet: 'shared-line', monograph: 'one-and-pair', grandtour: 'two-bleeds-and-detail', atelier: 'butted-blocks', heritage: 'one-and-pair' },
    variants: {
      'large-medium-small': {
        name: 'Large, medium, small',
        resolve(I, [a, b, c]) {
          const L = live(I, 'L'), R = live(I, 'R'), g = grid(I, 'R');
          const big = aspect(a) < 1 ? bleedPage(a, 'L') : place(a, { x: L.x0, y: L.y0, w: width(L), h: height(L) }, 0.5, 0);
          const med = place(b, { x: R.x0, y: R.y0, w: width(R), h: 158 }, 0, 0);
          const small = place(c, { x: R.x0, y: bottom(med) + 14, w: g.span(2), h: R.y1 - bottom(med) - 14 }, 0, 1);
          const caps = text('caption', g.x(4), R.y1, g.span(2), captionList(I, [big, med, small]), { anchor: 'bottom' });
          return { folios: { L: !big.fill }, items: [big, med, small, caps] };
        },
      },
      'shared-line': {
        name: 'Three sizes hung from one line',
        resolve(I, [a, b, c]) {
          const L = live(I, 'L'), R = live(I, 'R'), top = 72;
          const fb = place(b, { x: L.x0 + 10, y: top, w: width(L) - 10, h: 150 }, 1, 0);
          const fa = place(a, { x: R.x0, y: top, w: 112, h: 160 }, 0, 0);
          const fc = place(c, { x: right(fa) + I.gap, y: top, w: 60, h: 80 }, 0, 0);
          return { items: [fb, fa, fc, captionUnder(I, fb, null, { w: 80 }), captionUnder(I, fc, null, { w: 60 }), vlabel(R.x1 - 4, top, PHOTOS[a].place)] };
        },
      },
      'one-and-pair': {
        name: 'One plate facing a matched pair',
        resolve(I, [a, b, c]) {
          const L = live(I, 'L'), R = live(I, 'R'), base = 208, m = matOf(I);
          const hero = place(b, { x: R.x0 + m, y: 60, w: width(R) - 2 * m, h: base - 60 }, 0.5, 1);
          const pair = row([a, c], L.x0 + m, width(L) - 2 * m, 0, 116, I.gap + 2 * m, 0.5);
          pair.forEach((f) => { f.y = base - f.h; });
          return {
            items: [hero, ...pair,
              text('caption', pair[0].x, base + 7 + m, right(pair[1]) - pair[0].x, captionList(I, pair)),
              text('caption', hero.x, base + 7 + m, hero.w, caption(I, b))],
          };
        },
      },
      'two-bleeds-and-detail': {
        name: 'A bled page facing a tiled page',
        resolve(I, [a, b, c]) {
          const R = live(I, 'R');
          const big = aspect(a) < 1 ? bleedPage(a, 'L') : fill(a, -B, -B, W + B, H + 2 * B);
          // The right page is tiled edge to edge: the walk above, the detail below, no stray frame on paper.
          const top = fill(b, W + 1.5, -B, W + B - 1.5, 176 + B);
          const below = fill(c, W + 1.5, bottom(top) + 3, W + B - 1.5, H + B - bottom(top) - 3);
          return { folios: false, items: [big, top, below] };
        },
      },
      'butted-blocks': {
        name: 'Blocks butted at the gutter and the head',
        resolve(I, [a, b, c]) {
          const R = live(I, 'R');
          // Left: two portraits touching each other and the gutter. Right: the landscape from the gutter.
          const h = (W + B) / (aspect(a) + aspect(c));
          const fa = fill(a, -B, -B, h * aspect(a), h + B);
          const fc = fill(c, right(fa), -B, W - right(fa), h + B);
          const fb = fill(b, W, -B, Math.min(W + B, (h + B) * aspect(b)), h + B);
          return {
            items: [fa, fc, fb,
              text('numeral', R.x0, bottom(fb) + 12, 80, '03', { size: 64 }),
              text('caption', R.x1 - 90, bottom(fb) + 14, 90, captionList(I, [fa, fb, fc]), { align: 'right' })],
          };
        },
      },
    },
    explorations: [
      {
        id: 'equal-thirds', name: 'Three equal frames', verdict: 'rejected',
        why: 'This is the photo-album default the product must not produce. Equal frames say all three photos matter equally, so nothing leads; the landscape is cropped to a portrait and loses the line of the wall. Shown as the baseline to beat.',
        resolve(I, [a, b, c]) {
          const L = live(I, 'L'), R = live(I, 'R');
          const w = (R.x1 - L.x0 - 2 * 30) / 3, h = w * 4 / 3, y = (H - h) / 2;
          return { items: [fill(a, L.x0, y, w, h), fill(b, L.x0 + w + 30, y, w, h), fill(c, R.x1 - w, y, w, h)] };
        },
      },
    ],
  },

  {
    id: 'sequence', code: 'G03', name: 'Numbered sequence',
    purpose: 'Six moments in the order they happened: a walk, an afternoon. Rhythm over hierarchy.',
    photos: {
      A: ['wallFirst', 'ridgeHaze', 'ridgeWalk', 'ridgePine', 'cliffWall', 'rockPath'],
      B: ['ridgeSun', 'ridgeHaze', 'ridgeWalk', 'ridgePine', 'rockPath', 'wallRidge'],
      C: ['wallFirst', 'tilesSq', 'cat', 'duckSq', 'cliffWall', 'stone'],
    },
    text: {},
    pick: { editorial: 'numbered-rows', quiet: 'numbered-rows', monograph: 'numbered-rows', grandtour: 'strip-bleed', atelier: 'numbered-rows', heritage: 'numbered-rows' },
    variants: {
      'numbered-rows': {
        name: 'Three per page, balanced, numbered',
        resolve(I, photos) {
          const items = [], m = matOf(I), { butt, stepped } = beh(I);
          ['L', 'R'].forEach((page, pi) => {
            const a = live(I, page), set = photos.slice(pi * 3, pi * 3 + 3);
            if (butt) {
              // Atelier: a block touching the head, the outer edge and the gutter.
              const fr = blockFill(set, page === 'L' ? -B : W, -B, W + B, 236, 0);
              items.push(...fr);
              items.push(text('numeral', page === 'L' ? a.x0 : a.x1 - 120, a.y1, 120, `${pad2(pi * 3 + 1)}—${pad2(pi * 3 + 3)}`, { anchor: 'bottom', size: 30, align: page === 'L' ? 'left' : 'right' }));
              return;
            }
            const inset = stepped ? 12 : 0, label = 8, gap = Math.max(I.gap, 4) + 2 * m;
            const w = width(a) - 2 * m - inset, maxH = height(a) - 2 * m - 16;
            const fr = justify(set, page === 'L' ? a.x0 + m + inset : a.x0 + m, w, 0, maxH, gap, label);
            const blockH = Math.max(...fr.map((f) => bottom(f))) + label;
            const top = a.y0 + m + (maxH - blockH) * (stepped ? 0.2 : 0.42);
            fr.forEach((f, i) => {
              f.y += top; items.push(f);
              items.push(text('utility', f.x, bottom(f) + 3 + m, Math.max(f.w, 30), `${pad2(pi * 3 + i + 1)}&ensp;${dateLabel(f.photo, 'time')}`, { color: 'muted' }));
            });
          });
          if (I.captions !== 'end') {
            const L = live(I, 'L');
            items.push(text('caption', L.x0, L.y1 + 2, 200, captionList(I, items.filter((x) => x.kind === 'image')).replaceAll('<br>', ' · '), { anchor: 'bottom' }));
          }
          return { folios: butt ? false : undefined, items };
        },
      },
      'strip-bleed': {
        name: 'Edge to edge, three per page',
        resolve(I, photos) {
          const gap = 3;
          return { folios: false, items: [...blockFill(photos.slice(0, 3), -B, -B, W + B - gap / 2, H + 2 * B, gap), ...blockFill(photos.slice(3), W + gap / 2, -B, W + B - gap / 2, H + 2 * B, gap)] };
        },
      },
    },
    explorations: [],
  },

  {
    id: 'hero', code: 'E01', name: 'Hero + supporting',
    purpose: 'One photo of the place, with details that let the reader step closer.',
    photos: { A: ['hall', 'marble', 'tilesSq'], B: ['templeP', 'duckSq', 'cat'], C: ['tiananmen', 'tilesSq', 'duckSq'] },
    text: { heading: 'Imperial Beijing' },
    pick: { editorial: 'hero-and-details', quiet: 'hero-on-one-line', monograph: 'plate-and-details', grandtour: 'hero-band', atelier: 'hero-and-details', heritage: 'plate-and-details' },
    variants: {
      'hero-and-details': {
        name: 'Hero over the page, details on its line',
        resolve(I, [a, b, c], t) {
          const L = live(I, 'L'), R = live(I, 'R'), g = grid(I, 'L'), butt = beh(I).butt;
          const heroW = butt ? W + B : L.x1 + B;
          const hero = aspect(a) >= 1 ? fill(a, -B, -B, heroW, 190 + B) : bleedPage(a, 'L');
          const line = aspect(a) >= 1 ? bottom(hero) : 190;
          const gap = butt ? 0 : I.gap;
          const h = Math.min(118, (width(R) - gap) / (aspect(b) + aspect(c)));
          const fb = place(b, { x: butt ? W : R.x1 - h * aspect(c) - gap - h * aspect(b), y: line - h, w: h * aspect(b), h });
          const fc = place(c, { x: right(fb) + gap, y: line - h, w: h * aspect(c), h });
          const items = [hero, fb, fc];
          if (aspect(a) >= 1) {
            items.push(text('editorial', L.x0, line + 12, g.span(5), t.heading, { size: butt ? undefined : 24 }));
            items.push(text('caption', L.x0, line + 27, g.span(3), caption(I, a, 1)));
          }
          items.push(text('caption', fb.x, line + 8, right(fc) - fb.x, captionList(I, [fb, fc], 2)));
          return { folios: { L: aspect(a) >= 1 }, items };
        },
      },
      'hero-band': {
        name: 'Hero over a paper foot, details tiled opposite',
        resolve(I, [a, b, c], t) {
          const L = live(I, 'L'), bandH = 200;
          // The hero stays on its own page: a centred subject would land in the fold if it crossed.
          const hero = fill(a, -B, -B, W + B - 1.5, bandH + B);
          const details = blockFill([b, c], W + 1.5, -B, W + B - 1.5, H + 2 * B, 3);
          return {
            folios: false,
            items: [hero, ...details,
              text('display', L.x0 - 1, H - 26, width(L) + 10, t.heading, { anchor: 'bottom', size: 52 }),
              text('utility', L.x0, H - 18, 160, `${PHOTOS[a].place} · ${dateLabel(a)}`, { color: 'accent' })],
          };
        },
      },
      'hero-on-one-line': {
        name: 'Hero and details standing on one line',
        resolve(I, [a, b, c]) {
          const L = live(I, 'L'), R = live(I, 'R');
          const hero = place(a, { x: R.x0, y: 70, w: width(R), h: 170 }, 0.5, 1);
          const line = bottom(hero);
          const pair = row([c, b], L.x0 + 20, width(L) - 20, 0, 116, I.gap, 1);
          pair.forEach((f) => { f.y = line - f.h; });
          return { items: [hero, ...pair, captionUnder(I, hero, null, { w: 90 }), captionUnder(I, pair[0], null, { w: 60 }), vlabel(L.x0, line - pair[0].h, PHOTOS[a].place)] };
        },
      },
      'plate-and-details': {
        name: 'Plate facing a column of details',
        resolve(I, [a, b, c]) {
          const L = live(I, 'L'), R = live(I, 'R'), base = 208, m = matOf(I);
          const hero = place(a, { x: R.x0 + m, y: 60, w: width(R) - 2 * m, h: base - 60 }, 0.5, 1);
          const gap = I.gap + 2 * m;
          const w = (hero.h - gap) / (1 / aspect(b) + 1 / aspect(c));
          const fc = place(c, { x: L.x1 - m - w, y: hero.y, w });
          const fb = place(b, { x: L.x1 - m - w, y: bottom(fc) + gap, w });
          return {
            items: [hero, fb, fc,
              text('caption', fc.x - m - 66, hero.y, 58, caption(I, c), { align: 'right' }),
              text('caption', fb.x - m - 66, bottom(fb), 58, caption(I, b), { align: 'right', anchor: 'bottom' }),
              text('caption', hero.x, base + 7 + m, hero.w, caption(I, a))],
          };
        },
      },
    },
    explorations: [
      {
        id: 'across-gutter', name: 'Hero across the gutter', verdict: 'rejected',
        why: 'A bigger hero, but the fold lands on the hall’s roof (see the gutter guide), and the two details squeezed into the remaining column become thumbnails. A hero only crosses the gutter when the photo has nothing important where the fold falls: a per-photo check, not a template.',
        resolve(I, [a, b, c]) {
          const R = live(I, 'R');
          const hero = fill(a, -B, -B, 333, 252);
          const x = 346, w = R.x1 - x;
          const fc = place(c, { x, y: R.y0, w, h: 100 }, 0, 0);
          const fb = place(b, { x, y: bottom(fc) + I.gap, w, h: R.y1 - bottom(fc) - I.gap }, 0, 0);
          return { items: [hero, fb, fc] };
        },
      },
    ],
  },

  {
    id: 'grid4', code: 'E03', name: 'Four-frame grid',
    purpose: 'Four photos of equal standing, in a disciplined grid: around a place, at one hour.',
    photos: { A: ['tiananmen2', 'lampPost', 'duskGate', 'duckSq'], B: ['ridgeSun', 'ridgeHaze', 'ridgePine', 'rockPath'], C: ['lampPost', 'alley', 'tilesP', 'gateNight'] },
    text: {},
    pick: { editorial: 'two-per-page', quiet: 'stepped-pairs', monograph: 'quad-page', grandtour: 'quad-bleed', atelier: 'butted-block', heritage: 'quad-page' },
    variants: {
      'two-per-page': {
        name: 'Two per page, arranged by shape',
        resolve(I, photos) {
          const items = [], m = matOf(I), quiet = beh(I).stepped;
          ['L', 'R'].forEach((page, pi) => {
            const a = live(I, page), inset = quiet ? 10 : 0;
            const box = { x: a.x0 + inset, y: a.y0 + inset, w: width(a) - 2 * inset, h: height(a) - 14 - 2 * inset };
            const fs = pagePair(photos.slice(pi * 2, pi * 2 + 2), box, Math.max(I.gap, 5) + 2 * m);
            items.push(...fs);
          });
          const imgs = items.slice();
          if (I.captions !== 'end') items.push(text('caption', live(I, 'R').x0, live(I, 'R').y1, width(live(I, 'R')), captionList(I, imgs), { anchor: 'bottom', align: 'right' }));
          return { items };
        },
      },
      'stepped-pairs': {
        name: 'Two pairs, stepped about the gutter',
        resolve(I, photos) {
          const L = live(I, 'L'), R = live(I, 'R'), bw = width(L) - 16, bh = 140;
          // Each pair is one row at a shared height. One hangs from the top margin against the gutter;
          // the other stands on the foot against the gutter: a step across the spread.
          const top = row(photos.slice(0, 2), L.x1 - bw, bw, L.y0, bh, I.gap, 1);
          const low = row(photos.slice(2, 4), R.x0, bw, 0, bh, I.gap, 0);
          low.forEach((f) => { f.y = R.y1 - f.h; });
          const lowRight = Math.max(...low.map(right));
          return {
            items: [...top, ...low,
              text('caption', top[0].x, Math.max(...top.map(bottom)) + 7, 90, captionList(I, top)),
              text('caption', lowRight + 8, R.y1, 50, captionList(I, low), { anchor: 'bottom' }),
              vlabel(Math.min(...top.map((f) => f.x)) - 12, L.y0, PHOTOS[photos[0]].place)],
          };
        },
      },
      'quad-page': {
        name: 'Four plates on one page, list opposite',
        resolve(I, photos) {
          const L = live(I, 'L'), R = live(I, 'R'), m = matOf(I), gap = I.gap + 2 * m;
          const cell = (width(R) - 2 * m - gap) / 2, ch = (height(R) - 2 * m - gap) / 2;
          const items = photos.map((p, i) => place(p, { x: R.x0 + m + (i % 2) * (cell + gap), y: R.y0 + m + Math.floor(i / 2) * (ch + gap), w: cell, h: ch }, i % 2 ? 0 : 1, i < 2 ? 1 : 0));
          items.push(text('caption', L.x0, L.y1, 110, photos.map((p, i) => `${i + 1}&ensp;${caption(I, p)}`).join('<br>'), { anchor: 'bottom' }));
          return { items };
        },
      },
      'quad-bleed': {
        name: 'Four cells, edge to edge',
        resolve(I, photos) {
          const gap = 3;
          return {
            folios: false,
            items: [...blockFill(photos.slice(0, 2), -B, -B, W + B - gap / 2, H + 2 * B, gap), ...blockFill(photos.slice(2), W + gap / 2, -B, W + B - gap / 2, H + 2 * B, gap)],
          };
        },
      },
      'butted-block': {
        name: 'One block at the gutter',
        resolve(I, photos) {
          const R = live(I, 'R');
          // Four frames touching, centred on the gutter and hung from the head of the page.
          const cw = 150, ch = 112;
          const items = photos.map((p, i) => fill(p, W - cw + (i % 2) * cw, -B + Math.floor(i / 2) * ch, cw, ch + (i < 2 ? B : 0)));
          items.push(text('numeral', R.x1 - 60, R.y1, 60, '04', { anchor: 'bottom', size: 48, align: 'right' }));
          items.push(text('caption', live(I, 'L').x0, R.y1, 120, captionList(I, items.filter((x) => x.kind === 'image')), { anchor: 'bottom' }));
          return { items };
        },
      },
    },
    explorations: [],
  },

  {
    id: 'diptych', code: 'H03', name: 'Diptych',
    purpose: 'Two photos read as a pair: a rhyme, a contrast, a before and after.',
    photos: { A: ['templeP', 'gateNight'], B: ['hall', 'tiananmen'], C: ['templeP', 'tilesSq'] },
    text: {},
    pick: { editorial: 'facing-pair', quiet: 'stepped-pair', monograph: 'plates', grandtour: 'plates-on-colour', atelier: 'butted-pair', heritage: 'plates' },
    variants: {
      'facing-pair': {
        name: 'Facing pair at the gutter',
        resolve(I, [a, b]) {
          const L = live(I, 'L'), R = live(I, 'R'), boxW = 160, boxH = 214;
          const hOf = (p) => Math.min(boxH, boxW / aspect(p));
          const top = (H - Math.max(hOf(a), hOf(b))) / 2 - 12;
          const fa = place(a, { x: L.x1 - boxW, y: top, w: boxW, h: boxH }, 1, 0);
          const fb = place(b, { x: R.x0, y: top, w: boxW, h: boxH }, 0, 0);
          const h = Math.max(fa.h, fb.h);
          return { items: [fa, fb, text('caption', fa.x, top + h + 6, 96, caption(I, a, 1)), text('caption', fb.x, top + h + 6, 96, caption(I, b, 2))] };
        },
      },
      'stepped-pair': {
        name: 'Stepped pair',
        resolve(I, [a, b]) {
          const L = live(I, 'L'), R = live(I, 'R'), w = 122, off = 26, h = 166;
          const fa = place(a, { x: W - off - w, y: L.y0, w, h }, 1, 0);
          const fb = place(b, { x: W + off, y: R.y1 - h, w, h }, 0, 1);
          return {
            items: [fa, fb, captionUnder(I, fa, null, { w: 70 }),
              text('caption', right(fb) + 8, R.y1, 50, caption(I, b), { anchor: 'bottom' }),
              vlabel(fa.x - 12, fa.y, PHOTOS[a].place)],
          };
        },
      },
      plates: {
        name: 'Matched plates',
        resolve(I, [a, b]) {
          const L = live(I, 'L'), R = live(I, 'R'), m = matOf(I), w = 132 - 2 * m, h = 176 - 2 * m;
          const fa = place(a, { x: (L.x0 + L.x1) / 2 - w / 2, y: 52 + m, w, h }, 0.5, 1);
          const fb = place(b, { x: (R.x0 + R.x1) / 2 - w / 2, y: 52 + m, w, h }, 0.5, 1);
          return { items: [fa, fb, captionUnder(I, fa, null, { gap: 7 + m }), captionUnder(I, fb, null, { gap: 7 + m })] };
        },
      },
      'bleed-both': {
        name: 'Both pages bled',
        resolve(I, [a, b]) { return { folios: false, items: [bleedPage(a, 'L'), bleedPage(b, 'R')] }; },
      },
      'plates-on-colour': {
        name: 'A pair framed on the book colour',
        resolve(I, [a, b]) {
          // Same size, same height, each centred on a colour page: the book's red becomes the mount.
          const w = 172, h = 216, y = (H - h) / 2 - 6;
          const fa = place(a, { x: W / 2 - w / 2, y, w, h }, 0.5, 0.5);
          const fb = place(b, { x: W + W / 2 - w / 2, y, w, h }, 0.5, 0.5);
          const line = Math.max(bottom(fa), bottom(fb));
          return {
            background: { L: 'accentPage', R: 'accentPage' }, folios: false,
            items: [fa, fb,
              text('utility', fa.x, line + 8, fa.w, PHOTOS[a].note, { color: 'onAccent' }),
              text('utility', fb.x, line + 8, fb.w, PHOTOS[b].note, { color: 'onAccent', align: 'right' })],
          };
        },
      },
      'butted-pair': {
        name: 'Pair meeting at the gutter',
        resolve(I, [a, b]) {
          const L = live(I, 'L'), R = live(I, 'R');
          const h = Math.min(232, W / Math.max(aspect(a), aspect(b)));
          const fa = fill(a, W - h * aspect(a), -B, h * aspect(a), h + B);
          const fb = fill(b, W, -B, h * aspect(b), h + B);
          return {
            items: [fa, fb,
              text('caption', L.x0, bottom(fa) + 10, 100, caption(I, a)),
              text('caption', R.x1 - 100, bottom(fb) + 10, 100, caption(I, b), { align: 'right' })],
          };
        },
      },
    },
    explorations: [
      {
        id: 'one-page', name: 'Both on the right page', verdict: 'rejected',
        why: 'An empty left page can be powerful, but here it reads as a missing photo rather than a pause: two small frames side by side on one page look like a scrapbook page, not a pair given room.',
        resolve(I, [a, b]) {
          const R = live(I, 'R');
          return { items: row([a, b], R.x0, width(R), 80, 140, I.gap) };
        },
      },
    ],
  },

  {
    id: 'mosaic', code: 'E05', name: 'Feature + four',
    purpose: 'A day’s worth of photos on one spread: one leads, four follow in disciplined rows.',
    photos: { A: ['templeL', 'crowdTemple', 'tilesP', 'alley', 'paifang'], B: ['plaza', 'station', 'tiananmen2', 'lampDusk', 'archGate'], C: ['tilesSq', 'crowdTemple', 'duckSq', 'alley', 'paifang'] },
    text: {},
    pick: { editorial: 'feature-and-rows', quiet: 'feature-and-rows', monograph: 'rows-and-plate', grandtour: 'feature-and-rows', atelier: 'feature-and-rows', heritage: 'rows-and-plate' },
    variants: {
      'rows-and-plate': {
        name: 'Rows facing a plate, on one baseline',
        resolve(I, [hero, ...rest]) {
          const L = live(I, 'L'), R = live(I, 'R'), m = matOf(I), base = 208;
          const plate = place(hero, { x: R.x0 + m, y: 60, w: width(R) - 2 * m, h: base - 60 }, 0.5, 1);
          // The four smaller photos form one block whose foot is the plate's foot.
          const frames = justify(rest, L.x0 + m, width(L) - 2 * m, 0, base - 50, I.gap + 2 * m, 0, 400, 1);
          const shift = base - Math.max(...frames.map(bottom));
          frames.forEach((f) => { f.y += shift; });
          const right0 = Math.max(...frames.map(right)), dx = L.x1 - m - right0;
          frames.forEach((f) => { f.x += dx; });
          const left0 = Math.min(...frames.map((f) => f.x));
          return {
            items: [plate, ...frames,
              text('caption', left0, base + 7 + m, L.x1 - left0, captionList(I, frames)),
              text('caption', plate.x, base + 7 + m, plate.w, caption(I, hero))],
          };
        },
      },
      'feature-and-rows': {
        name: 'Feature left, rows right',
        resolve(I, [hero, ...rest]) {
          const L = live(I, 'L'), R = live(I, 'R'), { bleed, butt, stepped, colour } = beh(I), m = matOf(I);
          if (colour) return { folios: false, items: [bleedPage(hero, 'L'), ...blockFill(rest, W + 1.5, -B, W + B - 1.5, H + 2 * B, 3)] };
          let f;
          if (bleed) f = aspect(hero) < 1 ? bleedPage(hero, 'L') : fill(hero, -B, -B, W + B, (W + B) / aspect(hero));
          else if (butt) f = fill(hero, -B, -B, W + B, Math.min(H, (W + B) / aspect(hero)) + B);
          else f = place(hero, { x: L.x0 + m, y: L.y0 + m + (stepped ? 20 : 0), w: width(L) - 2 * m, h: height(L) - 2 * m - (stepped ? 20 : 0) }, 1, 0);
          const gap = butt ? 0 : Math.max(I.gap, 4) + 2 * m;
          const top = butt ? -B : R.y0 + m + (stepped ? 20 : 0);
          const frames = justify(rest, R.x0 + m - (butt ? I.margins.inner : 0), width(R) - 2 * m + (butt ? I.margins.inner + I.margins.outer + B : 0), top, (butt ? H : R.y1 - top - m) * (stepped ? 0.8 : 1), gap, butt ? 0 : 0, 200);
          const items = [f, ...frames];
          if (I.captions !== 'end') {
            const lastBottom = Math.max(...frames.map(bottom));
            items.push(text('caption', R.x0, Math.min(lastBottom + 8 + m, R.y1 - 10), width(R), captionList(I, [f, ...frames])));
          }
          return { folios: { L: !(bleed && aspect(hero) < 1) }, items };
        },
      },
    },
    explorations: [],
  },

  {
    id: 'fullpair', code: 'H02', name: 'Two full pages',
    purpose: 'Two strong photographs given a page each, as large as the page allows.',
    photos: { A: ['willow', 'ducks2'], B: ['templeL', 'lakeDusk'], C: ['tilesSq', 'ducks'] },
    text: {},
    pick: { editorial: 'bleed-both', quiet: 'large-unequal', monograph: 'large-plates', grandtour: 'bleed-both', atelier: 'bleed-both', heritage: 'large-plates' },
    variants: {
      'bleed-both': {
        name: 'Both pages bled',
        resolve(I, [a, b]) {
          const side = (p, page) => aspect(p) < 1 ? bleedPage(p, page) : place(p, { ...live(I, page), x: live(I, page).x0, y: 0, w: width(live(I, page)), h: H });
          return { folios: false, items: [side(a, 'L'), side(b, 'R')] };
        },
      },
      'large-plates': {
        name: 'Two large plates',
        resolve(I, [a, b]) {
          const m = matOf(I);
          const plate = (p, page) => { const A = live(I, page); return place(p, { x: A.x0 + m, y: A.y0 + m, w: width(A) - 2 * m, h: height(A) - 2 * m - 12 }, 0.5, 0.5); };
          const fa = plate(a, 'L'), fb = plate(b, 'R');
          return { items: [fa, fb, captionUnder(I, fa, null, { gap: 6 + m }), captionUnder(I, fb, null, { gap: 6 + m })] };
        },
      },
      'large-unequal': {
        name: 'Large and smaller, on one foot',
        resolve(I, [a, b]) {
          const L = live(I, 'L'), R = live(I, 'R');
          const fa = place(a, { x: L.x0, y: L.y0, w: width(L), h: height(L) }, 1, 1);
          const fb = place(b, { x: R.x0 + 24, y: R.y0, w: 118, h: height(R) }, 0, 1);
          return { items: [fa, fb, text('caption', right(fb) + 8, R.y1, 44, caption(I, b), { anchor: 'bottom' }), vlabel(R.x1 - 4, R.y0, PHOTOS[a].note)] };
        },
      },
      'butted-pair': {
        name: 'Pair meeting at the gutter',
        resolve(I, ps) { return ARCHETYPES.find((x) => x.id === 'diptych').variants['butted-pair'].resolve(I, ps); },
      },
    },
    explorations: [],
  },

  {
    id: 'quiet', code: 'J01', name: 'Quiet frame',
    purpose: 'A pause. One photograph and a great deal of paper, to slow the reader down.',
    photos: { A: ['lamp'], B: ['templeL'], C: ['duckSq'] },
    text: { section: 'Evening' },
    pick: { editorial: 'centred-small', quiet: 'high-and-outer', monograph: 'plate-facing-caption', grandtour: 'centred-small', atelier: 'gutter-small', heritage: 'plate-facing-caption' },
    variants: {
      'centred-small': {
        name: 'Interlude: small frame and a section line',
        resolve(I, [p], t) {
          const L = live(I, 'L'), R = live(I, 'R'), cx = (R.x0 + R.x1) / 2;
          const f = place(p, { x: cx - 52, y: 70, w: 104, h: 132 }, 0.5, 0);
          return {
            items: [f, captionUnder(I, f, null, { w: 104 }),
              text('editorial', L.x0, f.y - 3, 140, t.section, { size: 30 }),
              text('utility', L.x0, f.y + 13, 100, '28 November, after five', { color: 'accent' })],
          };
        },
      },
      'high-and-outer': {
        name: 'Frame high and outer, label beside it',
        resolve(I, [p]) {
          const R = live(I, 'R');
          const f = place(p, { x: R.x1 - 104, y: R.y0, w: 104, h: 140 }, 1, 0);
          return { items: [f, captionUnder(I, f, null, { w: 80 }), vlabel(f.x - 12, f.y, 'Evening, 28 November')] };
        },
      },
      'plate-facing-caption': {
        name: 'Plate, with its caption on the facing page',
        resolve(I, [p]) {
          const L = live(I, 'L'), R = live(I, 'R');
          const f = place(p, { x: (R.x0 + R.x1) / 2 - 60, y: 56, w: 120, h: 160 }, 0.5, 1);
          return { items: [f, text('caption', L.x0, bottom(f), 90, caption(I, p), { anchor: 'bottom' })] };
        },
      },
      'gutter-small': {
        name: 'Small frame from the gutter',
        resolve(I, [p]) {
          const R = live(I, 'R');
          const f = fill(p, W, -B, 108, 108 / aspect(p) + B);
          return { items: [f, text('caption', W + 4, bottom(f) + 8, 100, caption(I, p)), text('numeral', R.x1 - 60, R.y1, 60, '07', { anchor: 'bottom', size: 48, align: 'right' })] };
        },
      },
    },
    explorations: [
      {
        id: 'low-inner', name: 'Small frame low on the left page', verdict: 'alternative',
        why: 'Placing the pause on the left page and low makes the eye travel across empty paper first: quieter still. Valid, but it works best after a busy spread. Worth keeping as a mirrored variant.',
        resolve(I, [p]) {
          const L = live(I, 'L');
          const f = place(p, { x: L.x1 - 70, y: L.y1 - 94, w: 70, h: 94 }, 1, 1);
          return { items: [f, text('caption', L.x1 - 70 - 62, L.y1, 56, caption(I, p), { anchor: 'bottom' })] };
        },
      },
    ],
  },

  {
    id: 'story', code: 'T02', name: 'Location story',
    purpose: 'A place name, a date, and a small group of photographs that belong to it.',
    photos: { A: ['pond', 'ducks', 'ducks3', 'archGate'], B: ['ridgeHaze', 'wallFirst', 'cat', 'stone'], C: ['duckSq', 'ducks', 'ducks3', 'tilesSq'] },
    text: { place: 'The parks', dates: '29 — 30 November' },
    pick: { editorial: 'place-story', quiet: 'place-story', monograph: 'place-story', grandtour: 'place-story', atelier: 'place-story', heritage: 'place-story' },
    variants: {
      'place-story': {
        name: 'Place name and a group',
        resolve(I, [lead, ...rest], t) {
          const L = live(I, 'L'), R = live(I, 'R'), { colour, butt, stepped } = beh(I), m = matOf(I);
          const items = [];
          const onC = colour ? 'onAccent' : 'ink';
          if (stepped) {
            items.push(text('display', L.x1 - 12, L.y0 + 4, 12, t.place, { vertical: true, size: 22 }));
            items.push(vlabel(L.x1 - 25, L.y0 + 5, t.dates));
          } else {
            items.push(text('utility', L.x0, L.y0, 120, t.dates, { color: colour ? 'onAccent' : 'accent' }));
            items.push(text('display', L.x0 - 1.5, L.y0 + 10, width(L) + 20, t.place, { size: colour ? 84 : butt ? 40 : I.type.display.size > 40 ? 64 : 22, color: onC }));
          }
          const leadBox = stepped
            ? { x: L.x0, y: L.y0 + 40, w: width(L) - 40, h: height(L) - 40 }
            : { x: L.x0 + m, y: L.y0 + 74, w: width(L) - 2 * m, h: height(L) - 74 - m };
          if (!colour && !butt) items.push(place(lead, leadBox, 0, 1));
          const pool = colour || butt ? [lead, ...rest] : rest;
          if (colour) { items.push(...blockFill(pool, W, -B, W + B, H + 2 * B, 3)); return { background: { L: 'accentPage' }, folios: false, items }; }
          if (butt) { items.push(...blockFill(pool, W, -B, W + B, H + 2 * B, 0)); return { folios: { R: false }, items }; }
          const rgap = Math.max(I.gap, 4) + 2 * m;
          const frames = justify(pool, R.x0 + m, width(R) - 2 * m, R.y0 + m, height(R) - 2 * m - 12, rgap, 0, 220);
          // Rows sit on the foot of the page, so the group shares the lead photo's baseline.
          const shift = (R.y1 - m) - Math.max(...frames.map(bottom));
          frames.forEach((f) => { f.y += shift; });
          items.push(...frames);
          return { background: colour ? { L: 'accentPage' } : undefined, items };
        },
      },
    },
    explorations: [],
  },

  {
    id: 'index', code: 'E04', name: 'Contact sheet / index',
    purpose: 'The whole trip at a glance, every photo in its own shape, in the order it was taken.',
    photos: { A: [] }, // filled with the whole set, in time order
    text: { title: 'Index' },
    pick: { editorial: 'sheet', quiet: 'sheet', monograph: 'sheet', grandtour: 'sheet', atelier: 'sheet', heritage: 'sheet' },
    variants: {
      sheet: {
        name: 'Justified rows, every photo in its own shape',
        resolve(I, photos, t) {
          const items = [], half = Math.ceil(photos.length / 2), quiet = beh(I).stepped, end = I.captions === 'end';
          ['L', 'R'].forEach((page, pi) => {
            const a = live(I, page), label = end ? 9 : 7, gap = quiet ? 6 : Math.max(I.gap, 3);
            const top = a.y0 + 14;
            const frames = justify(photos.slice(pi * half, (pi + 1) * half), a.x0, width(a), top, a.y1 - top, gap, label, 60);
            frames.forEach((f, i) => {
              items.push(f);
              const n = pad2(pi * half + i + 1);
              const lbl = end ? `${n}&ensp;${PHOTOS[f.photo].note}` : `${n}&ensp;${dateLabel(f.photo, 'short')}`;
              items.push(text(end ? 'caption' : 'utility', f.x, f.y + f.h + 2, Math.max(f.w, 24), lbl, { color: 'muted', size: end ? 4.6 : undefined }));
            });
          });
          items.push(text('utility', live(I, 'L').x0, live(I, 'L').y0, 120, end ? 'Index of photographs' : t.title, { color: 'accent' }));
          return { items };
        },
      },
    },
    explorations: [],
  },

  {
    id: 'closing', code: 'S03', name: 'Closing spread',
    purpose: 'End deliberately: one last image, then paper.',
    photos: { A: ['lakeDusk'], B: ['willow'], C: ['duckSq'] },
    text: { line: 'Beijing, 20 — 30 November 2026' },
    pick: { editorial: 'last-image', quiet: 'last-small', monograph: 'last-plate', grandtour: 'last-colour', atelier: 'last-image', heritage: 'last-plate' },
    variants: {
      'last-image': {
        name: 'Last image, then the dates',
        resolve(I, [p], t) {
          const L = live(I, 'L'), R = live(I, 'R');
          const f = beh(I).butt ? fill(p, -B, -B, W + B, (W + B) / Math.max(aspect(p), 1)) : place(p, { x: L.x0, y: 64, w: width(L), h: 170 }, 0, 0.5);
          return { items: [f, captionUnder(I, beh(I).butt ? { ...f, x: L.x0 } : f, null, { w: 120 }), text('utility', R.x0, bottom(f) + Math.max(I.gap, 4) + 2, 120, t.line, { color: 'muted' })] };
        },
      },
      'last-small': {
        name: 'A last frame, then a stone page',
        resolve(I, [p]) {
          const L = live(I, 'L');
          const f = place(p, { x: L.x0 + 30, y: L.y0, w: width(L) - 30, h: height(L) - 16 }, 1, 1);
          return { background: { R: 'stone' }, folios: { R: false }, items: [f, captionUnder(I, f, null, { w: 86, gap: 6 })] };
        },
      },
      'last-plate': {
        name: 'Last plate on the verso',
        resolve(I, [p]) {
          const L = live(I, 'L'), m = matOf(I);
          const f = place(p, { x: L.x0 + m, y: 60 + m, w: width(L) - 2 * m, h: 148 - 2 * m }, 0.5, 1);
          return { items: [f, captionUnder(I, f, null, { gap: 7 + m })] };
        },
      },
      'last-colour': {
        name: 'Bled last photo, the colour page closes',
        resolve(I, [p], t) {
          const R = live(I, 'R');
          return {
            background: { R: 'accentPage' }, folios: false,
            items: [fill(p, -B, -B, W + B, H + 2 * B), text('editorial', R.x0, R.y1, width(R), t.line, { anchor: 'bottom', color: 'onAccent' })],
          };
        },
      },
    },
    explorations: [],
  },
];

/**
 * Per-spread crop adjustments: { zoom ≥ 1, cx, cy } = the image point shown at the frame centre,
 * the same model the app already uses (src/core/geometry.ts). Here they move the wall off the fold.
 */
export const COMPOSITION = {
  'panorama:bleed-foot': { wallDusk: { zoom: 1.3, cx: 0.435, cy: 0.47 } },
  'panorama:full-bleed': { wallDusk: { zoom: 1.3, cx: 0.435, cy: 0.49 } },
  'panorama:band': { wallDusk: { zoom: 1.3, cx: 0.45, cy: 0.5 } },
  'panorama:band-bleed': { wallDusk: { zoom: 1.3, cx: 0.435, cy: 0.48 } },
};

export const archetype = (id) => ARCHETYPES.find((a) => a.id === id);

/**
 * Resolve one variant (or exploration) for an identity and a photo set.
 * override: { photos, text } from a book sequence (the composition), applied to set A only.
 */
export function resolveSpread(I, arch, variantId, setKey = 'A', override = {}) {
  const v = arch.variants[variantId] ?? arch.explorations.find((e) => e.id === variantId);
  let photos = (setKey === 'A' && override.photos) || (v.photos && setKey === 'A' ? v.photos : null) || arch.photos[setKey] || arch.photos.A;
  if (arch.id === 'index' && !photos.length) photos = Object.keys(PHOTOS).sort((x, y) => PHOTOS[x].taken.localeCompare(PHOTOS[y].taken));
  const spread = v.resolve(I, photos, { ...arch.text, ...(override.text ?? {}) });
  spread.items = spread.items.filter((i) => i && !(i.kind === 'text' && !i.content));
  const crops = COMPOSITION[`${arch.id}:${variantId}`] ?? {};
  for (const item of spread.items) if (item.kind === 'image' && crops[item.photo]) item.crop = crops[item.photo];
  return { ...spread, photos, variant: v, arch };
}

export { orientation };
