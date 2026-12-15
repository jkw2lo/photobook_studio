import type { ColorGrade } from './model';

// Colour grading for a photo, a page or a whole document: presets plus sliders, reduced to a short
// list of steps on sRGB values — colour matrices (rgb' = M · rgb + o) and, for highlights and
// shadows, a tone curve. The editor applies them with an SVG filter (in sRGB) and the exporters to
// the pixels (server/photo.ts), so the print matches the preview. What a grade draws over a photo
// (gradients, vignettes) and how crisp it is are in photoLook.ts.

export interface GradePreset {
  id: string;
  name: string;
  grade: Omit<ColorGrade, 'preset'>;
}

const g = (over: Partial<Omit<ColorGrade, 'preset'>>): Omit<ColorGrade, 'preset'> => ({ brightness: 0, contrast: 0, saturation: 0, warmth: 0, fade: 0, ...over });

export const GRADE_PRESETS: GradePreset[] = [
  { id: 'none', name: 'Original', grade: g({}) },
  { id: 'warm', name: 'Warm', grade: g({ warmth: 40, saturation: 10 }) },
  { id: 'cool', name: 'Cool', grade: g({ warmth: -40, saturation: -5 }) },
  { id: 'vivid', name: 'Vivid', grade: g({ saturation: 40, contrast: 15 }) },
  { id: 'bright', name: 'Bright', grade: g({ brightness: 20, contrast: -5, fade: 5 }) },
  { id: 'matte', name: 'Matte', grade: g({ contrast: -20, fade: 30 }) },
  { id: 'film', name: 'Film', grade: g({ contrast: 20, saturation: -15, fade: 12, warmth: 10 }) },
  { id: 'vintage', name: 'Vintage', grade: g({ warmth: 25, saturation: -35, fade: 25, contrast: -10 }) },
  { id: 'bw', name: 'Black & white', grade: g({ mono: 'bw', contrast: 15 }) },
  { id: 'sepia', name: 'Sepia', grade: g({ mono: 'sepia', fade: 10 }) },
  { id: 'noir', name: 'Noir', grade: g({ mono: 'bw', contrast: 40, brightness: -8, shadows: -20, vignette: 45 }) },
  { id: 'golden', name: 'Golden hour', grade: g({ warmth: 45, brightness: 6, saturation: 8, shadows: 15, vignette: 15, wash: { gradient: { from: '#ffb347', to: '#ff6b6b', angleDeg: 180 }, opacity: 0.45, blend: 'soft-light' } }) },
  { id: 'dusk', name: 'Dusk', grade: g({ contrast: -8, fade: 10, wash: { gradient: { from: '#ff9a8b', to: '#4b4a8f', angleDeg: 0 }, opacity: 0.55, blend: 'soft-light' } }) },
  { id: 'dream', name: 'Dreamy', grade: g({ brightness: 8, contrast: -12, saturation: -8, fade: 14, sharpness: -30, vignette: -25 }) },
  { id: 'ink', name: 'Blue ink', grade: g({ contrast: 10, duotone: { dark: '#14213d', light: '#f3eee3', amount: 1 } }) },
];

export const NO_GRADE: ColorGrade = { preset: 'none', ...GRADE_PRESETS[0].grade };

export function gradeFromPreset(id: string): ColorGrade {
  const p = GRADE_PRESETS.find((x) => x.id === id) ?? GRADE_PRESETS[0];
  return { preset: p.id, ...p.grade };
}

/** Does a grade change the photo's own colours (rather than only what's laid over them)? */
const hasColour = (gr: ColorGrade | undefined): boolean =>
  !!gr && !!(gr.mono || gr.invert || gr.brightness || gr.contrast || gr.saturation || gr.warmth || gr.fade || gr.tint || gr.highlights || gr.shadows || gr.duotone?.amount);

export const isNeutralGrade = (gr: ColorGrade | undefined) => !hasColour(gr) && !gr?.art && !gr?.sharpness && !gr?.vignette && !gr?.wash?.opacity;

type M3 = [number, number, number, number, number, number, number, number, number];
interface Affine {
  m: M3;
  o: [number, number, number];
}

const I: M3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const scale = (r: number, gg: number, b: number): Affine => ({ m: [r, 0, 0, 0, gg, 0, 0, 0, b], o: [0, 0, 0] });

/** b after a: (b ∘ a)(x) = Mb (Ma x + oa) + ob. */
function then(a: Affine, b: Affine): Affine {
  const m = Array(9).fill(0) as M3;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) m[i * 3 + j] += b.m[i * 3 + k] * a.m[k * 3 + j];
  const o = [0, 1, 2].map((i) => b.m[i * 3] * a.o[0] + b.m[i * 3 + 1] * a.o[1] + b.m[i * 3 + 2] * a.o[2] + b.o[i]) as [number, number, number];
  return { m, o };
}

// Rec. 709 luminance weights.
const LR = 0.2126;
const LG = 0.7152;
const LB = 0.0722;

function saturation(s: number): Affine {
  const a = 1 - s;
  return {
    m: [a * LR + s, a * LG, a * LB, a * LR, a * LG + s, a * LB, a * LR, a * LG, a * LB + s],
    o: [0, 0, 0],
  };
}

const SEPIA: M3 = [0.393, 0.769, 0.189, 0.349, 0.686, 0.168, 0.272, 0.534, 0.131];

const hex01 = (hex: string): [number, number, number] => {
  const x = hex.replace('#', '');
  const full = x.length === 3 ? [...x].map((c) => c + c).join('') : x.padEnd(6, '0');
  return [0, 2, 4].map((i) => (parseInt(full.slice(i, i + 2), 16) || 0) / 255) as [number, number, number];
};

/** Before the tone curve: the sliders. */
function baseMatrix(gr: ColorGrade): Affine {
  let t: Affine = { m: [...I] as M3, o: [0, 0, 0] };
  if (gr.mono === 'bw') t = then(t, saturation(0));
  else if (gr.mono === 'sepia') t = then(t, { m: SEPIA, o: [0, 0, 0] });
  if (gr.saturation) t = then(t, saturation(Math.max(0, 1 + gr.saturation / 100)));
  if (gr.warmth) {
    const w = gr.warmth / 100;
    t = then(t, scale(1 + 0.15 * w, 1 + 0.03 * w, 1 - 0.15 * w));
  }
  if (gr.tint) {
    const p = gr.tint / 100;
    t = then(t, scale(1 + 0.06 * p, 1 - 0.12 * p, 1 + 0.06 * p));
  }
  if (gr.contrast) {
    const k = 1 + (gr.contrast / 100) * 0.6;
    t = then(t, { m: [k, 0, 0, 0, k, 0, 0, 0, k], o: [0.5 * (1 - k), 0.5 * (1 - k), 0.5 * (1 - k)] });
  }
  if (gr.brightness) {
    const b = 1 + (gr.brightness / 100) * 0.4;
    t = then(t, scale(b, b, b));
  }
  if (gr.fade) {
    // Lift the blacks (and soften the whites a touch), like a faded print.
    const a = (gr.fade / 100) * 0.25;
    t = then(t, { m: [1 - a, 0, 0, 0, 1 - a, 0, 0, 0, 1 - a], o: [a, a, a] });
  }
  return t;
}

/** After the tone curve: two-colour photos, and negatives last. */
function finishMatrix(gr: ColorGrade): Affine | null {
  let t: Affine | null = null;
  if (gr.duotone?.amount) {
    // Dark parts take one colour, light parts the other, by how bright they are.
    const a = Math.min(1, gr.duotone.amount);
    const d = hex01(gr.duotone.dark);
    const l = hex01(gr.duotone.light);
    const lum = [LR, LG, LB];
    t = {
      m: [0, 1, 2].flatMap((i) => [0, 1, 2].map((k) => (l[i] - d[i]) * lum[k] * a + (i === k ? 1 - a : 0))) as M3,
      o: d.map((v) => v * a) as [number, number, number],
    };
  }
  const negative: Affine = { m: [-1, 0, 0, 0, -1, 0, 0, 0, -1], o: [1, 1, 1] };
  if (gr.invert) t = t ? then(t, negative) : negative;
  return t;
}

/** Values of the tone curve for 0, 1/32 … 1. */
const CURVE_STEPS = 32;

/**
 * Highlights and shadows: lift or lower the bright or the dark part of the range, leaving its ends
 * where they are. The curve never turns back on itself, so no tones are reversed.
 */
function toneCurve(highlights: number, shadows: number): number[] {
  // A bump peaking (at 1) a quarter of the way up.
  const bump = (x: number) => (x * (1 - x) ** 3) / 0.10546875;
  // Toward an end of the range there's less room than toward the middle.
  const s = (shadows / 100) * (shadows > 0 ? 0.2 : 0.1);
  const h = (highlights / 100) * (highlights < 0 ? 0.2 : 0.1);
  return Array.from({ length: CURVE_STEPS + 1 }, (_, i) => {
    const x = i / CURVE_STEPS;
    return Math.min(1, Math.max(0, x + s * bump(x) + h * bump(1 - x)));
  });
}

/** One step of a grade: a colour matrix, or a tone curve (evenly spaced values, straight between). */
export type GradeStep = ({ kind: 'matrix' } & Affine) | { kind: 'curve'; values: number[] };

/** The grade without its tone curve, as rgb' = M · rgb + o on sRGB values in 0…1. */
export function gradeMatrix(gr: ColorGrade): Affine {
  const end = finishMatrix(gr);
  return end ? then(baseMatrix(gr), end) : baseMatrix(gr);
}

/** Several grades applied one after another (a photo's own, its page's, the document's), as few steps as possible. */
export function gradeSteps(grades: (ColorGrade | undefined)[]): GradeStep[] {
  const out: GradeStep[] = [];
  const matrix = (a: Affine) => {
    const last = out[out.length - 1];
    if (last?.kind === 'matrix') out[out.length - 1] = { kind: 'matrix', ...then(last, a) };
    else out.push({ kind: 'matrix', ...a });
  };
  for (const gr of grades) {
    if (!gr || !hasColour(gr)) continue;
    matrix(baseMatrix(gr));
    if (gr.highlights || gr.shadows) out.push({ kind: 'curve', values: toneCurve(gr.highlights ?? 0, gr.shadows ?? 0) });
    const end = finishMatrix(gr);
    if (end) matrix(end);
  }
  return out;
}

export const isNeutralChain = (grades: (ColorGrade | undefined)[]) => grades.every(isNeutralGrade);

/** Cache key for a chain of grades ('' when nothing changes). */
export const gradeChainKey = (grades: (ColorGrade | undefined)[]) =>
  isNeutralChain(grades) ? '' : JSON.stringify([gradeSteps(grades), grades.map((gr) => [gr?.sharpness, gr?.vignette, gr?.wash, gr?.art])]);

/**
 * One-click enhancement from the photo's analysis: lift dark photos and calm bright ones toward
 * mid-grey, add a little contrast where nothing is clipped, neutralise a strong colour cast and
 * add a touch of colour.
 */
export function autoAdjust(analysis: { meanLuma: number; clippedShadows: number; clippedHighlights: number; avgColor?: [number, number, number] } | null): ColorGrade {
  const clamp = (v: number, lo: number, hi: number) => Math.round(Math.min(hi, Math.max(lo, v)));
  if (!analysis) return { preset: 'auto', brightness: 0, contrast: 10, saturation: 8, warmth: 0, fade: 0 };
  const brightness = clamp((0.5 - analysis.meanLuma) * 110, -35, 45);
  const clipped = analysis.clippedShadows + analysis.clippedHighlights;
  const contrast = clipped < 0.01 ? 14 : clipped < 0.04 ? 6 : -6;
  const [r, , b] = analysis.avgColor ?? [128, 128, 128];
  const warmth = clamp(((b - r) / 255) * 70, -25, 25);
  return { preset: 'auto', brightness, contrast, saturation: 10, warmth, fade: 0 };
}

/** A colour (0–1, unclamped) through the steps of a grade. Each step's result is clamped, as in an SVG filter. */
function throughSteps(steps: GradeStep[], rgb: number[]): number[] {
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  return steps.reduce((x, st) => {
    if (st.kind === 'matrix') return [0, 1, 2].map((i) => clamp(st.m[i * 3] * x[0] + st.m[i * 3 + 1] * x[1] + st.m[i * 3 + 2] * x[2] + st.o[i]));
    const n = st.values.length - 1;
    return x.map((v) => {
      const k = Math.min(n - 1, Math.floor(v * n));
      return st.values[k] + (st.values[k + 1] - st.values[k]) * (v * n - k);
    });
  }, rgb);
}

/** Apply a grade to one colour (0–255), clamped — for swatches and the colours of a whole-page grade. */
export function gradeColor(gr: ColorGrade, rgb: [number, number, number]): [number, number, number] {
  return throughSteps(gradeSteps([gr]), rgb.map((v) => v / 255)).map((v) => Math.round(255 * v)) as [number, number, number];
}

/** Values for an SVG <feColorMatrix type="matrix"> (alpha untouched). */
export function affineSvg({ m, o }: { m: number[]; o: number[] }): string {
  const f = (n: number) => String(Math.round(n * 10000) / 10000);
  return [0, 1, 2].map((i) => [m[i * 3], m[i * 3 + 1], m[i * 3 + 2], 0, o[i]].map(f).join(' ')).concat('0 0 0 1 0').join(' ');
}
