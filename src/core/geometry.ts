import type { Crop, Element, FitMode, ImageElement, PhotoAsset, Rect } from './model';
import { clamp, mmToInch } from './units';

// The single source of truth for how a photo sits inside its frame.
// Both the CSS preview and the PDF exporter call imagePlacement(); nothing else computes crops.

export interface Size {
  w: number;
  h: number;
}

/** The frame's photo area: the frame minus its border. Frame-local mm. */
export function innerBox(el: Pick<ImageElement, 'widthMm' | 'heightMm' | 'borderMm'>): Rect {
  const b = Math.max(0, Math.min(el.borderMm, el.widthMm / 2 - 0.5, el.heightMm / 2 - 0.5));
  return { x: b, y: b, w: el.widthMm - 2 * b, h: el.heightMm - 2 * b };
}

/**
 * Where the *whole* source image lands, relative to the inner box origin (mm).
 * The image may extend beyond the box; the box clips it.
 *
 * cover:   baseline scale fills the box; zoom ≥ 1 enlarges. The image always covers the box.
 * contain: baseline scale fits the whole image in the box; zoom ≥ 1 enlarges. Centred while smaller.
 * (cx, cy) is the normalized source point placed at the box centre, clamped so no gap appears.
 */
export function imagePlacement(box: Size, img: Size, crop: Crop, fit: FitMode, tiltDeg = 0): Rect {
  const zoom = Math.max(1, crop.zoom || 1);
  // A levelled photo: lay it out upright in the box as *it* sees it (the box turned the other way,
  // so a bigger one), then turn the result by `tiltDeg` about the box's centre. The photo always
  // reaches the box's corners, however far it is turned.
  const v = tiltedSize(box, tiltDeg);
  const around = tiltedSize(img, tiltDeg);
  const base = fit === 'cover' ? Math.max(v.w / img.w, v.h / img.h) : Math.min(box.w / around.w, box.h / around.h);
  const s = base * zoom;
  const w = img.w * s;
  const h = img.h * s;
  return { x: placeAxis(v.w, w, crop.cx) + (box.w - v.w) / 2, y: placeAxis(v.h, h, crop.cy) + (box.h - v.h) / 2, w, h };
}

/** Size of the upright box around a size turned by `deg`. */
export function tiltedSize(s: Size, deg: number): Size {
  if (!deg) return s;
  const c = Math.abs(Math.cos((deg * Math.PI) / 180));
  const n = Math.abs(Math.sin((deg * Math.PI) / 180));
  return { w: s.w * c + s.h * n, h: s.w * n + s.h * c };
}

/** A vector (or a point about `o`) turned by `deg`, clockwise as on the page. */
export function turnPoint(p: { x: number; y: number }, deg: number, o = { x: 0, y: 0 }): { x: number; y: number } {
  if (!deg) return p;
  const c = Math.cos((deg * Math.PI) / 180);
  const n = Math.sin((deg * Math.PI) / 180);
  const dx = p.x - o.x;
  const dy = p.y - o.y;
  return { x: o.x + dx * c - dy * n, y: o.y + dx * n + dy * c };
}

type Posed = Pick<ImageElement, 'turn' | 'tiltDeg' | 'flipX' | 'flipY'>;

/** A photo's size as shown in its frame: on its side when turned a quarter. */
export function photoSize(asset: Pick<PhotoAsset, 'widthPx' | 'heightPx'>, el: Pick<ImageElement, 'turn'> = {}): Size {
  return (el.turn ?? 0) % 2 ? { w: asset.heightPx, h: asset.widthPx } : { w: asset.widthPx, h: asset.heightPx };
}

/**
 * How to draw the original picture so it lands where a placement says: its own size (before
 * turning), where its centre goes (box-local mm), and how it is turned and mirrored about that
 * centre. Mirroring comes first, then the turn — as in CSS `rotate() scale()`.
 */
export function photoPose(box: Size, placement: Rect, el: Posed) {
  const quarter = ((el.turn ?? 0) % 4) * 90;
  const side = quarter % 180 !== 0;
  const centre = turnPoint({ x: placement.x + placement.w / 2, y: placement.y + placement.h / 2 }, el.tiltDeg ?? 0, { x: box.w / 2, y: box.h / 2 });
  return {
    w: side ? placement.h : placement.w,
    h: side ? placement.w : placement.h,
    cx: centre.x,
    cy: centre.y,
    rotateDeg: quarter + (el.tiltDeg ?? 0),
    scaleX: el.flipX ? -1 : 1,
    scaleY: el.flipY ? -1 : 1,
  };
}

function placeAxis(boxLen: number, imgLen: number, c: number): number {
  if (imgLen <= boxLen) return (boxLen - imgLen) / 2;
  return clamp(boxLen / 2 - c * imgLen, boxLen - imgLen, 0);
}

/** The crop that a placement actually shows (after clamping). Used to store a clean crop after panning. */
export function cropFromPlacement(box: Size, placement: Rect, zoom: number): Crop {
  return {
    cx: clamp((box.w / 2 - placement.x) / placement.w, 0, 1),
    cy: clamp((box.h / 2 - placement.y) / placement.h, 0, 1),
    zoom,
  };
}

export interface VisibleRegion {
  /** Destination rect inside the inner box (mm, box-local). */
  dest: Rect;
  /** Matching source rect, normalized 0..1 of the oriented source image. */
  src: Rect;
}

/** Intersection of the placed image with its box — exactly what is visible on the page. */
export function visibleRegion(box: Size, placement: Rect): VisibleRegion | null {
  const x0 = Math.max(0, placement.x);
  const y0 = Math.max(0, placement.y);
  const x1 = Math.min(box.w, placement.x + placement.w);
  const y1 = Math.min(box.h, placement.y + placement.h);
  if (x1 - x0 <= 1e-6 || y1 - y0 <= 1e-6) return null;
  return {
    dest: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 },
    src: {
      x: (x0 - placement.x) / placement.w,
      y: (y0 - placement.y) / placement.h,
      w: (x1 - x0) / placement.w,
      h: (y1 - y0) / placement.h,
    },
  };
}

/**
 * Where a frame's photo goes. `placement` is upright: a levelled photo is then turned by its
 * `tiltDeg` about the box's centre (photoPose does that sum). `visible` is null when nothing
 * shows; for a levelled photo its `src` is everything the box could show.
 */
export function elementPlacement(el: ImageElement, asset: Pick<PhotoAsset, 'widthPx' | 'heightPx'>) {
  const box = innerBox(el);
  const tilt = el.tiltDeg ?? 0;
  const placement = imagePlacement(box, photoSize(asset, el), el.crop, el.fit, tilt);
  if (!tilt) return { box, placement, visible: visibleRegion(box, placement) };
  // Seen from the photo: the box's bounds, and the part of the photo in them.
  const v = tiltedSize(box, tilt);
  const o = { x: (box.w - v.w) / 2, y: (box.h - v.h) / 2 };
  const seen = visibleRegion(v, { ...placement, x: placement.x - o.x, y: placement.y - o.y });
  if (!seen) return { box, placement, visible: null };
  // On the page: the bounds of that part once turned, inside the box.
  const c = turnPoint({ x: o.x + seen.dest.x + seen.dest.w / 2, y: o.y + seen.dest.y + seen.dest.h / 2 }, tilt, { x: box.w / 2, y: box.h / 2 });
  const size = tiltedSize({ w: seen.dest.w, h: seen.dest.h }, tilt);
  const x0 = Math.max(0, c.x - size.w / 2);
  const y0 = Math.max(0, c.y - size.h / 2);
  return { box, placement, visible: { src: seen.src, dest: { x: x0, y: y0, w: Math.min(box.w, c.x + size.w / 2) - x0, h: Math.min(box.h, c.y + size.h / 2) - y0 } } };
}

/** Pixels per inch the photo will print at, given its frame size and crop. */
export function effectiveDpi(el: ImageElement, asset: Pick<PhotoAsset, 'widthPx' | 'heightPx'>): number {
  const { placement, visible } = elementPlacement(el, asset);
  return visible ? photoSize(asset, el).w / mmToInch(placement.w) : 0;
}

/** Default crop: centred on the photo's saliency point, softened toward the middle. */
export function defaultCrop(asset: Pick<PhotoAsset, 'analysis'> | null | undefined): Crop {
  const sx = asset?.analysis?.saliencyX ?? 0.5;
  const sy = asset?.analysis?.saliencyY ?? 0.45;
  return { cx: 0.5 + (sx - 0.5) * 0.7, cy: 0.5 + (sy - 0.5) * 0.7, zoom: 1 };
}

// ---- Rect helpers -------------------------------------------------------------------------

export const rectRight = (r: Rect) => r.x + r.w;
export const rectBottom = (r: Rect) => r.y + r.h;

export function intersects(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

export function containsRect(outer: Rect, inner: Rect, eps = 0.01): boolean {
  return (
    inner.x >= outer.x - eps &&
    inner.y >= outer.y - eps &&
    inner.x + inner.w <= outer.x + outer.w + eps &&
    inner.y + inner.h <= outer.y + outer.h + eps
  );
}

export function elementRect(el: Pick<Element, 'xMm' | 'yMm' | 'widthMm' | 'heightMm'>): Rect {
  return { x: el.xMm, y: el.yMm, w: el.widthMm, h: el.heightMm };
}

/** Axis-aligned bounding box of a rotated element. */
export function elementBounds(el: Pick<Element, 'xMm' | 'yMm' | 'widthMm' | 'heightMm' | 'rotationDeg'>): Rect {
  const r = elementRect(el);
  const rad = (el.rotationDeg * Math.PI) / 180;
  if (Math.abs(rad) < 1e-9) return r;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const w = r.w * cos + r.h * sin;
  const h = r.w * sin + r.h * cos;
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

/** Is a spread-space point inside a (possibly rotated) element? */
export function pointInElement(el: Element, px: number, py: number): boolean {
  const cx = el.xMm + el.widthMm / 2;
  const cy = el.yMm + el.heightMm / 2;
  const rad = (-el.rotationDeg * Math.PI) / 180;
  const dx = px - cx;
  const dy = py - cy;
  const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
  const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
  return Math.abs(lx) <= el.widthMm / 2 && Math.abs(ly) <= el.heightMm / 2;
}

// ---- crop editing (pure, shared by the canvas and tests) ------------------------------------

/**
 * Zoom a frame's photo by `factor`, keeping the image point under `at` (inner-box mm coordinates)
 * fixed on screen — like pinch-zooming a photo in place. Result is clamped so cover crops never
 * show a gap.
 */
export function zoomCropAt(box: Size, img: Size, crop: Crop, fit: FitMode, factor: number, at: { x: number; y: number }, maxZoom = 5, tiltDeg = 0): Crop {
  const zoom = clamp((crop.zoom || 1) * factor, 1, maxZoom);
  at = turnPoint(at, -tiltDeg, { x: box.w / 2, y: box.h / 2 });
  const p = imagePlacement(box, img, crop, fit, tiltDeg);
  const u = (at.x - p.x) / p.w;
  const v = (at.y - p.y) / p.h;
  const k = zoom / (crop.zoom || 1);
  const w = p.w * k;
  const h = p.h * k;
  const nx = at.x - u * w;
  const ny = at.y - v * h;
  const next = imagePlacement(box, img, { cx: (box.w / 2 - nx) / w, cy: (box.h / 2 - ny) / h, zoom }, fit, tiltDeg);
  return cropFromPlacement(box, next, zoom);
}

/** Move a frame's photo by (dx, dy) mm inside its frame, clamped. */
export function panCrop(box: Size, img: Size, crop: Crop, fit: FitMode, dx: number, dy: number, tiltDeg = 0): Crop {
  const d = turnPoint({ x: dx, y: dy }, -tiltDeg);
  const p = imagePlacement(box, img, crop, fit, tiltDeg);
  const moved = imagePlacement(box, img, { ...crop, cx: (box.w / 2 - (p.x + d.x)) / p.w, cy: (box.h / 2 - (p.y + d.y)) / p.h }, fit, tiltDeg);
  return cropFromPlacement(box, moved, crop.zoom || 1);
}

/** Spread-space point → a frame's inner-box coordinates (undoing the frame's rotation). */
export function toInnerBox(el: Pick<ImageElement, 'xMm' | 'yMm' | 'widthMm' | 'heightMm' | 'rotationDeg' | 'borderMm'>, px: number, py: number): { x: number; y: number } {
  const cx = el.xMm + el.widthMm / 2;
  const cy = el.yMm + el.heightMm / 2;
  const rad = (-el.rotationDeg * Math.PI) / 180;
  const dx = px - cx;
  const dy = py - cy;
  const lx = dx * Math.cos(rad) - dy * Math.sin(rad) + el.widthMm / 2;
  const ly = dx * Math.sin(rad) + dy * Math.cos(rad) + el.heightMm / 2;
  const box = innerBox(el);
  return { x: lx - box.x, y: ly - box.y };
}

export type CropHandle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

/** One side of the crop box: where it can go and how a new size is laid out. */
function cropAxis(len: number, lo: number, hi: number, moveLo: boolean, moveHi: boolean, d: number) {
  if (moveHi) {
    const anchor = clamp(0, lo, hi);
    return { want: len + d - anchor, max: hi - anchor, place: (s: number) => [anchor, anchor + s] as const };
  }
  if (moveLo) {
    const anchor = clamp(len, lo, hi);
    return { want: anchor - d, max: anchor - lo, place: (s: number) => [anchor - s, anchor] as const };
  }
  const a = Math.max(0, lo);
  const b = Math.min(len, hi);
  const c = clamp((a + b) / 2, lo, hi);
  return { want: b - a, max: 2 * Math.min(c - lo, hi - c), place: (s: number) => [c - s / 2, c + s / 2] as const };
}

interface Edges {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * For a photo turned in its frame: the crop box nearest `want` that stays inside the photo, on the
 * way from `from` (the box as it is). Edges are frame-local mm; `p` is the photo's upright
 * placement in the inner box.
 */
function withinTilted(want: Edges, from: Edges, p: Rect, box: Rect, tilt: number): Edges {
  const b = box.x;
  const pivot = { x: box.w / 2, y: box.h / 2 };
  const inside = (e: Edges) => [[e.x0 + b, e.y0 + b], [e.x1 - b, e.y0 + b], [e.x1 - b, e.y1 - b], [e.x0 + b, e.y1 - b]].every(([x, y]) => {
    const q = turnPoint({ x: x - b, y: y - b }, -tilt, pivot);
    return q.x >= p.x - 1e-6 && q.x <= p.x + p.w + 1e-6 && q.y >= p.y - 1e-6 && q.y <= p.y + p.h + 1e-6;
  });
  const between = (a: Edges, z: Edges, t: number): Edges => ({ x0: a.x0 + (z.x0 - a.x0) * t, y0: a.y0 + (z.y0 - a.y0) * t, x1: a.x1 + (z.x1 - a.x1) * t, y1: a.y1 + (z.y1 - a.y1) * t });
  const furthest = (a: Edges, z: Edges): Edges => {
    if (inside(z)) return z;
    let [lo, hi] = [0, 1];
    for (let i = 0; i < 30; i++) {
      const t = (lo + hi) / 2;
      if (inside(between(a, z, t))) lo = t;
      else hi = t;
    }
    return between(a, z, lo);
  };
  let start = from;
  if (!inside(from)) {
    // Shown whole, with gaps at the corners: begin from the same shape about the photo's middle.
    const c = turnPoint({ x: p.x + p.w / 2, y: p.y + p.h / 2 }, tilt, pivot);
    const k = 0.02;
    const hw = ((from.x1 - from.x0 - 2 * b) / 2) * k + b;
    const hh = ((from.y1 - from.y0 - 2 * b) / 2) * k + b;
    start = furthest({ x0: c.x + b - hw, x1: c.x + b + hw, y0: c.y + b - hh, y1: c.y + b + hh }, from);
  }
  return furthest(start, want);
}

/**
 * The crop tool's box: move a frame's edges (`handle` dragged by dx, dy in the frame's own mm) while
 * its photo stays exactly where it is on the page. The box stays inside the photo, so the photo
 * always fills it (a fitted photo becomes a filling one). `ratio` (width / height) keeps the box's
 * shape; with no handle, the box takes that shape about its centre, as large as fits.
 */
export function reframeCrop(el: ImageElement, img: Size, handle: CropHandle | null, dx: number, dy: number, ratio?: number | null) {
  const MIN = 5;
  const box = innerBox(el);
  const b = box.x;
  const tilt = el.tiltDeg ?? 0;
  const p = imagePlacement(box, img, el.crop, el.fit, tilt);
  // Frame edges may go as far as the photo's edges (plus the border, which sits outside the photo).
  // A levelled photo's edges run at an angle: it's fitted inside them afterwards (withinTilted).
  const far = 1e5;
  const lim = tilt ? { x0: -far, y0: -far, x1: far, y1: far } : { x0: p.x, y0: p.y, x1: p.x + p.w + 2 * b, y1: p.y + p.h + 2 * b };
  const h = handle ?? '';
  const ax = cropAxis(el.widthMm, lim.x0, lim.x1, h.includes('w'), h.includes('e'), dx);
  const ay = cropAxis(el.heightMm, lim.y0, lim.y1, h.includes('n'), h.includes('s'), dy);
  let W = ax.want;
  let H = ay.want;
  if (ratio && ratio > 0) {
    const movesX = h.includes('w') || h.includes('e');
    const movesY = h.includes('n') || h.includes('s');
    if (movesX && !movesY) H = W / ratio;
    else if (movesY && !movesX) W = H * ratio;
    else if (W / H > ratio) H = W / ratio;
    else W = H * ratio;
    const k = Math.min(1, ax.max / W, ay.max / H);
    W *= k;
    H *= k;
    const up = Math.max(1, MIN / W, MIN / H);
    W *= up;
    H *= up;
  } else {
    W = clamp(W, Math.min(MIN, ax.max), ax.max);
    H = clamp(H, Math.min(MIN, ay.max), ay.max);
  }
  let [x0, x1] = ax.place(W);
  let [y0, y1] = ay.place(H);
  if (tilt) ({ x0, y0, x1, y1 } = withinTilted({ x0, y0, x1, y1 }, { x0: 0, y0: 0, x1: el.widthMm, y1: el.heightMm }, p, box, tilt));
  // Same photo scale and position; a new box around it.
  const inner = tiltedSize({ w: x1 - x0 - 2 * b, h: y1 - y0 - 2 * b }, tilt);
  const scale = p.w / img.w;
  const base = Math.max(inner.w / img.w, inner.h / img.h);
  const mid = turnPoint({ x: (x0 + x1) / 2 - b, y: (y0 + y1) / 2 - b }, -tilt, { x: box.w / 2, y: box.h / 2 });
  const crop: Crop = { cx: clamp(mid.x - p.x, 0, p.w) / p.w, cy: clamp(mid.y - p.y, 0, p.h) / p.h, zoom: Math.max(1, scale / base) };
  const rad = (el.rotationDeg * Math.PI) / 180;
  const ox = (x0 + x1) / 2 - el.widthMm / 2;
  const oy = (y0 + y1) / 2 - el.heightMm / 2;
  const cx = el.xMm + el.widthMm / 2 + ox * Math.cos(rad) - oy * Math.sin(rad);
  const cy = el.yMm + el.heightMm / 2 + ox * Math.sin(rad) + oy * Math.cos(rad);
  return { xMm: cx - (x1 - x0) / 2, yMm: cy - (y1 - y0) / 2, widthMm: x1 - x0, heightMm: y1 - y0, crop, fit: 'cover' as FitMode };
}
