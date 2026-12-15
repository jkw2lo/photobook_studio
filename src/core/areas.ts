import type { BookDocument, Element, Rect } from './model';
import { COVER_INDEX, coverDims, surfaceGeometry } from './surface';

// The areas of a surface a photo can fill edge to edge: a page or the whole spread, a poster's
// sheet, and the parts of a cover. Each runs out to the bleed (or the cover's wrap) on its outer
// edges and stops exactly at the folds, so filled areas meet without a gap.

export type AreaId = 'front' | 'back' | 'spine' | 'front-spine' | 'wrap' | 'left' | 'right' | 'spread' | 'sheet';

export interface FillArea {
  id: AreaId;
  label: string;
  rect: Rect;
}

export interface CoverFrame {
  panelW: number;
  panelH: number;
  wrap: number;
  spineMm: number;
}

export function coverAreas({ panelW: W, panelH, wrap, spineMm: S }: CoverFrame): FillArea[] {
  const y = -wrap;
  const h = panelH + 2 * wrap;
  return [
    { id: 'front', label: 'Front cover', rect: { x: W + S, y, w: W + wrap, h } },
    { id: 'back', label: 'Back cover', rect: { x: -wrap, y, w: W + wrap, h } },
    ...(S > 0.5
      ? [
          { id: 'spine' as const, label: 'Spine', rect: { x: W, y, w: S, h } },
          { id: 'front-spine' as const, label: 'Front and spine', rect: { x: W, y, w: S + W + wrap, h } },
        ]
      : []),
    { id: 'wrap', label: 'Whole cover', rect: { x: -wrap, y, w: 2 * W + S + 2 * wrap, h } },
  ];
}

export function coverFrame(doc: BookDocument): CoverFrame {
  const d = coverDims(doc);
  return { panelW: d.panelW, panelH: d.panelH, wrap: d.wrap, spineMm: d.spine.mm };
}

/** What a photo on this surface can fill. */
export function fillAreas(doc: BookDocument, index: number): FillArea[] {
  if (index === COVER_INDEX) return coverAreas(coverFrame(doc));
  const g = surfaceGeometry(doc, index);
  const b = g.bleed;
  const whole: Rect = { x: -b, y: -b, w: g.width + 2 * b, h: g.height + 2 * b };
  if (g.kind === 'poster') return [{ id: 'sheet', label: 'Whole sheet', rect: whole }];
  const pages = g.panels.filter((p) => p.printable);
  const areas = pages.map((p): FillArea => ({
    id: p.id as 'left' | 'right',
    label: p.id === 'left' ? 'Left page' : 'Right page',
    rect: { x: p.id === 'left' ? -b : p.x, y: -b, w: p.w + b, h: whole.h },
  }));
  return pages.length > 1 ? [...areas, { id: 'spread', label: 'Both pages', rect: whole }] : areas;
}

type Box = Pick<Element, 'xMm' | 'yMm' | 'widthMm' | 'heightMm' | 'rotationDeg'>;

export function sameRect(a: Rect, b: Rect, eps = 0.6): boolean {
  return Math.abs(a.x - b.x) < eps && Math.abs(a.y - b.y) < eps && Math.abs(a.x + a.w - b.x - b.w) < eps && Math.abs(a.y + a.h - b.y - b.h) < eps;
}

/** The area this element fills exactly, if any. */
export function areaFilledBy(areas: FillArea[], el: Box): FillArea | undefined {
  if (Math.abs(el.rotationDeg) > 0.01) return undefined;
  const r = { x: el.xMm, y: el.yMm, w: el.widthMm, h: el.heightMm };
  return areas.find((a) => sameRect(a.rect, r));
}

/** The area this element comes closest to filling (largest overlap for its size). */
export function nearestArea(areas: FillArea[], el: Box): FillArea | undefined {
  let best: FillArea | undefined;
  let score = 0;
  for (const a of areas) {
    const w = Math.min(a.rect.x + a.rect.w, el.xMm + el.widthMm) - Math.max(a.rect.x, el.xMm);
    const h = Math.min(a.rect.y + a.rect.h, el.yMm + el.heightMm) - Math.max(a.rect.y, el.yMm);
    if (w <= 0 || h <= 0) continue;
    const shared = w * h;
    const iou = shared / (a.rect.w * a.rect.h + el.widthMm * el.heightMm - shared);
    if (iou > score) {
      score = iou;
      best = a;
    }
  }
  return best;
}
