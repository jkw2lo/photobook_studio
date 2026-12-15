import type { ColorGrade, Gradient, ImageElement, PhotoWash, Rect } from './model';

// What a grade does to a photo besides its colours: how crisp it is, the gradients and vignette
// drawn over it, and edges that fade away. Everything here is plain numbers, so the page view (CSS
// and SVG) and the exporters (pixels) draw the same thing.

export interface GradientStop {
  /** 0–1 along the gradient. */
  at: number;
  color: string;
  /** 0–1. */
  alpha: number;
}

/** A gradient's colours and where they sit. */
export const gradientStops = (g: Gradient): GradientStop[] => [
  { at: 0, color: g.from, alpha: 1 },
  ...(g.via ? [{ at: 0.5, color: g.via, alpha: 1 }] : []),
  { at: 1, color: g.to, alpha: 1 },
];

/** A gradient's colours passed through `fn` (a page's grade). */
export const mapGradient = (g: Gradient, fn: (hex: string) => string): Gradient => ({ ...g, from: fn(g.from), to: fn(g.to), ...(g.via ? { via: fn(g.via) } : {}) });

const rgba = ({ color, alpha }: GradientStop) => {
  const [r, g, b] = hexRgb(color);
  return `rgba(${r}, ${g}, ${b}, ${Math.round(alpha * 1000) / 1000})`;
};

export function hexRgb(hex: string): [number, number, number] {
  const x = hex.replace('#', '');
  const full = x.length === 3 ? [...x].map((c) => c + c).join('') : x.padEnd(6, '0');
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) || 0) as [number, number, number];
}

function stopsCss(stops: GradientStop[], shape: { radial?: boolean; angleDeg: number }): string {
  const list = stops.map((s) => `${rgba(s)} ${Math.round(s.at * 1000) / 10}%`).join(', ');
  return shape.radial ? `radial-gradient(ellipse farthest-corner at center, ${list})` : `linear-gradient(${shape.angleDeg}deg, ${list})`;
}

/** CSS for a gradient filling a box. */
export const gradientCss = (g: Gradient): string => stopsCss(gradientStops(g), g);

// ---- over the photo --------------------------------------------------------------------------

/** The colours of a gradient over a photo; `clear` fades the first colour to nothing. */
export const washStops = (w: PhotoWash): GradientStop[] => (w.clear
  ? [{ at: 0, color: w.gradient.from, alpha: 1 }, { at: 1, color: w.gradient.from, alpha: 0 }]
  : gradientStops(w.gradient));

export const washCss = (w: PhotoWash): string => stopsCss(washStops(w), w.gradient);

/** Gradients over a photo, bottom one first: its own, its page's, the document's. */
export const washesOf = (grades: (ColorGrade | undefined)[]): PhotoWash[] => grades.flatMap((g) => (g?.wash && g.wash.opacity > 0 ? [g.wash] : []));

const total = (grades: (ColorGrade | undefined)[], key: 'sharpness' | 'vignette') => Math.max(-100, Math.min(100, grades.reduce((n, g) => n + (g?.[key] ?? 0), 0)));

/** Dark (or, negative, white) corners: an ellipse reaching the photo's corners, clear in the middle. */
export function vignetteStops(grades: (ColorGrade | undefined)[]): GradientStop[] | null {
  const v = total(grades, 'vignette');
  if (!v) return null;
  const color = v > 0 ? '#000000' : '#ffffff';
  const strength = Math.min(1, (Math.abs(v) / 100) * 0.85);
  return [0, 0.35, 0.5, 0.65, 0.8, 0.9, 1].map((at) => {
    const t = Math.max(0, (at - 0.35) / 0.65);
    return { at, color, alpha: strength * t * t * (3 - 2 * t) };
  });
}

export const vignetteCss = (stops: GradientStop[]): string => stopsCss(stops, { radial: true, angleDeg: 0 });

// ---- crispness ---------------------------------------------------------------------------------

/**
 * How crisp or soft: blur by `blurMm`; or sharpen, adding back `amount` of the difference from a
 * copy blurred by `radiusMm`. null = as it is.
 */
export function photoDetail(grades: (ColorGrade | undefined)[]): { blurMm: number } | { radiusMm: number; amount: number } | null {
  const s = total(grades, 'sharpness');
  if (!s) return null;
  return s < 0 ? { blurMm: (s / 100) ** 2 * 4 } : { radiusMm: 0.25, amount: (s / 100) * 1.2 };
}

// ---- edges -------------------------------------------------------------------------------------

/** How far in from each edge of the photo (`dest`, mm) it fades. */
export const softEdgeMm = (el: Pick<ImageElement, 'softEdge'>, dest: Pick<Rect, 'w' | 'h'>): number => (Math.max(0, Math.min(1, el.softEdge ?? 0)) * Math.min(dest.w, dest.h)) / 2;

/** The gradient along which a point of a w × h box lies, 0–1: CSS's linear angle, or an ellipse through the corners. */
export function gradientAt(g: { radial?: boolean; angleDeg: number }, w: number, h: number): (x: number, y: number) => number {
  if (g.radial) return (x, y) => Math.min(1, Math.sqrt((((2 * x) / w - 1) ** 2 + ((2 * y) / h - 1) ** 2) / 2));
  const a = (g.angleDeg * Math.PI) / 180;
  const dx = Math.sin(a);
  const dy = -Math.cos(a);
  const len = Math.abs(w * dx) + Math.abs(h * dy);
  return (x, y) => Math.min(1, Math.max(0, ((x - w / 2) * dx + (y - h / 2) * dy) / len + 0.5));
}

/** The colour and strength at `t` (0–1) along some stops, blended as CSS does (by strength). */
export function stopAt(stops: GradientStop[], t: number): [number, number, number, number] {
  let i = 0;
  while (i < stops.length - 2 && t > stops[i + 1].at) i++;
  const a = stops[i];
  const b = stops[i + 1];
  const k = Math.min(1, Math.max(0, (t - a.at) / (b.at - a.at)));
  const alpha = a.alpha + (b.alpha - a.alpha) * k;
  const ca = hexRgb(a.color);
  const cb = hexRgb(b.color);
  if (alpha <= 0) return [ca[0], ca[1], ca[2], 0];
  const mix = [0, 1, 2].map((c) => (ca[c] * a.alpha * (1 - k) + cb[c] * b.alpha * k) / alpha);
  return [mix[0], mix[1], mix[2], alpha];
}

/** Ready-made gradients. */
export const GRADIENT_PRESETS: { id: string; name: string; gradient: Gradient }[] = [
  { id: 'sunset', name: 'Sunset', gradient: { from: '#ff512f', via: '#f09819', to: '#ffd86f', angleDeg: 90 } },
  { id: 'peach', name: 'Peach', gradient: { from: '#ff9a8b', to: '#ffd3a5', angleDeg: 90 } },
  { id: 'rose', name: 'Rose', gradient: { from: '#b24592', to: '#f15f79', angleDeg: 90 } },
  { id: 'candy', name: 'Candy', gradient: { from: '#a18cd1', to: '#fbc2eb', angleDeg: 90 } },
  { id: 'ocean', name: 'Ocean', gradient: { from: '#2b5876', via: '#2193b0', to: '#6dd5ed', angleDeg: 90 } },
  { id: 'forest', name: 'Forest', gradient: { from: '#134e5e', to: '#71b280', angleDeg: 90 } },
  { id: 'dusk', name: 'Dusk', gradient: { from: '#2c3e50', via: '#8e5572', to: '#fd746c', angleDeg: 90 } },
  { id: 'gold', name: 'Gold', gradient: { from: '#8f6a1f', via: '#f6e27a', to: '#b8902f', angleDeg: 160 } },
  { id: 'silver', name: 'Silver', gradient: { from: '#7b838c', via: '#f2f4f6', to: '#8e969e', angleDeg: 160 } },
  { id: 'rainbow', name: 'Rainbow', gradient: { from: '#ff5f6d', via: '#ffc371', to: '#4facfe', angleDeg: 90 } },
  { id: 'ink', name: 'Ink', gradient: { from: '#0f2027', to: '#2c5364', angleDeg: 90 } },
  { id: 'night', name: 'Night', gradient: { from: '#141e30', via: '#3f3d77', to: '#8e7cc3', angleDeg: 90 } },
];
