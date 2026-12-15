import { produce, type Draft } from 'immer';
import { NO_GRADE } from './grade';
import type { BookDocument, Element, ImageElement, PhotoAsset, PhotoWash, TextElement } from './model';
import { areaFilledBy, coverFrame, fillAreas, type AreaId, type FillArea } from './areas';
import { CommandError, removeElements, setFramePhoto, updateElement } from './commands';
import { spineTextAllowed, spineTextElement } from './cover';
import { containsRect } from './geometry';
import { makeImageElement, makeShapeElement } from './layout';
import { COVER_INDEX, coverDims, findSurface } from './surface';
import { MM_PER_PT } from './units';

// Filling areas: one photo (or a colour) edge to edge over a page, a spread, or part of the cover.

function areaOrThrow(areas: FillArea[], id: AreaId): FillArea {
  const a = areas.find((x) => x.id === id);
  if (!a) throw new CommandError(id === 'spine' ? 'This book has no spine to fill' : 'That area isn’t on this page');
  return a;
}

/** Put an element behind the page's type and photos, but in front of fills that cover all of its area. */
function tuckIn(elements: Element[], el: Element, areas: FillArea[], area: FillArea): Element[] {
  const rest = elements.filter((e) => e.id !== el.id);
  let at = 0;
  rest.forEach((e, i) => {
    const a = e.type === 'image' || e.type === 'shape' ? areaFilledBy(areas, e) : undefined;
    if (a && containsRect(a.rect, area.rect)) at = i + 1;
  });
  return [...rest.slice(0, at), el, ...rest.slice(at)];
}

const withElements = (doc: BookDocument, spreadId: string, fn: (els: Element[]) => Element[]): BookDocument =>
  produce(doc, (d) => {
    const s = d.cover?.id === spreadId ? d.cover : d.spreads.find((x) => x.id === spreadId);
    if (!s) return;
    s.elements = fn(s.elements as Element[]) as Draft<Element>[];
    // Remember the board size these fills were made for, so they can follow it.
    if (d.cover && s === d.cover) {
      const { panelW, panelH, wrap } = coverFrame(doc);
      d.cover.frame = { panelW, panelH, wrap };
    }
  });

/** Make a photo (or shape) fill an area of its page, spread or cover, edge to edge. */
export function fillArea(doc: BookDocument, spreadId: string, elementId: string, areaId: AreaId): BookDocument {
  const found = findSurface(doc, spreadId);
  const el = found?.surface.elements.find((e) => e.id === elementId);
  if (!found || !el) throw new CommandError('Element not found');
  if (el.locked) throw new CommandError('Unlock it first');
  const areas = fillAreas(doc, found.index);
  const area = areaOrThrow(areas, areaId);
  const r = area.rect;
  const placed: Element = { ...el, xMm: r.x, yMm: r.y, widthMm: r.w, heightMm: r.h, rotationDeg: 0 };
  if (placed.type === 'image') {
    placed.fit = 'cover';
    placed.borderMm = 0;
    // A shape a template cut it to would stop it filling anything.
    if (placed.decor) {
      delete placed.mask;
      delete placed.decor;
    }
    // Arrange and Shuffle would otherwise lay a poster's photo out again.
    if (area.id === 'sheet') placed.pinned = true;
  }
  return withElements(doc, spreadId, (els) => tuckIn(els, placed, areas, area));
}

export type CoverFill = { kind: 'none' } | { kind: 'color'; color: string } | { kind: 'photo'; asset?: PhotoAsset };

/** What fills an area of the cover now. */
export function coverFill(doc: BookDocument, areaId: AreaId): { kind: 'none' | 'color' | 'photo'; element?: Element } {
  if (!doc.cover) return { kind: 'none' };
  const areas = fillAreas(doc, COVER_INDEX);
  const on = doc.cover.elements.filter((e) => areaFilledBy(areas, e)?.id === areaId);
  const photo = on.find((e) => e.type === 'image');
  if (photo) return { kind: 'photo', element: photo };
  const color = on.find((e) => e.type === 'shape');
  return color ? { kind: 'color', element: color } : { kind: 'none' };
}

/** The photo sitting on one panel of the cover (not filling some other area). */
function photoOn(doc: BookDocument, areas: FillArea[], area: FillArea): ImageElement | undefined {
  const { rect } = area;
  return doc.cover?.elements.find((e): e is ImageElement => {
    if (e.type !== 'image' || e.locked) return false;
    const fills = areaFilledBy(areas, e);
    if (fills) return fills.id === area.id;
    const cx = e.xMm + e.widthMm / 2;
    return cx >= rect.x && cx <= rect.x + rect.w;
  });
}

/**
 * Fill part of the cover with a photo or a colour, or clear it. A photo already on that part grows
 * to fill it (and takes the new photo, if one is given); otherwise a new frame is added.
 */
export function setCoverFill(doc: BookDocument, areaId: AreaId, fill: CoverFill): BookDocument {
  const cover = doc.cover;
  if (!cover) return doc;
  if (cover.locked) throw new CommandError('The cover is locked — unlock it to change it');
  const areas = fillAreas(doc, COVER_INDEX);
  const area = areaOrThrow(areas, areaId);
  const here = cover.elements.filter((e) => areaFilledBy(areas, e)?.id === areaId);
  const drop = (type: 'image' | 'shape') => removeElements(doc, cover.id, here.filter((e) => e.type === type).map((e) => e.id));
  if (fill.kind === 'none') return removeElements(doc, cover.id, here.filter((e) => e.type === 'image' || e.type === 'shape').map((e) => e.id));
  if (fill.kind === 'color') {
    const next = drop('image');
    const old = here.find((e) => e.type === 'shape');
    if (old) return updateElement(next, cover.id, old.id, { fill: fill.color, gradient: undefined });
    const el = makeShapeElement(area.rect, fill.color);
    return withElements(next, cover.id, (els) => tuckIn(els, el, areas, area));
  }
  let next = drop('shape');
  const existing = photoOn(next, areas, area);
  if (existing) {
    if (fill.asset && fill.asset.id !== existing.assetId) next = setFramePhoto(next, cover.id, existing.id, fill.asset);
    return fillArea(next, cover.id, existing.id, areaId);
  }
  const el = makeImageElement(doc, fill.asset ?? null, area.rect, 0, true);
  return withElements(next, cover.id, (els) => tuckIn(els, { ...el, fit: 'cover' }, areas, area));
}

/** The words lying on a photo that fills part of the cover (the spine's own text aside). */
export function coverWords(doc: BookDocument, areaId: AreaId): TextElement[] {
  const area = fillAreas(doc, COVER_INDEX).find((a) => a.id === areaId);
  if (!doc.cover || !area || coverFill(doc, areaId).kind !== 'photo') return [];
  const spine = spineTextElement(doc)?.id;
  const r = area.rect;
  return doc.cover.elements.filter((e): e is TextElement => {
    const cx = e.xMm + e.widthMm / 2;
    const cy = e.yMm + e.heightMm / 2;
    return e.type === 'text' && e.id !== spine && cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h;
  });
}

/** Make a cover's words readable over its photo: shade the photo toward where they are, and turn them white. */
export function liftCoverWords(doc: BookDocument, areaId: AreaId): BookDocument {
  const words = coverWords(doc, areaId);
  const photo = coverFill(doc, areaId).element;
  const area = fillAreas(doc, COVER_INDEX).find((a) => a.id === areaId);
  if (!doc.cover || !area || photo?.type !== 'image' || !words.length) return doc;
  const coverId = doc.cover.id;
  const at = words.reduce((n, e) => n + e.yMm + e.heightMm / 2, 0) / words.length;
  const t = (at - area.rect.y) / area.rect.h;
  // From the end the words are at, fading to nothing; all over when they're in the middle.
  const middle = t > 0.4 && t < 0.6;
  const wash: PhotoWash = {
    gradient: { from: '#000000', to: '#000000', angleDeg: t <= 0.5 ? 180 : 0 }, blend: 'normal', opacity: middle ? 0.4 : 0.7, ...(middle ? {} : { clear: true }),
  };
  const shaded = updateElement(doc, coverId, photo.id, { adjust: { ...(photo.adjust ?? NO_GRADE), wash, duotone: undefined, preset: 'custom' } });
  return words.reduce((d, e) => updateElement(d, coverId, e.id, { color: '#ffffff', gradient: undefined, styleLinked: false }), shaded);
}

// ---- spine text ----------------------------------------------------------------------------------

export interface SpineText {
  elementId: string;
  /** 'down' reads top to bottom (usual in English), 'up' bottom to top. */
  direction: 'down' | 'up';
  place: 'top' | 'middle' | 'bottom';
  sizePt: number;
}

/** Text taller than the spine spills onto the covers: the largest size that stays on it. */
export function maxSpineSizePt(doc: BookDocument): number {
  return Math.max(5, Math.floor(((coverDims(doc).spine.mm * 0.75) / 1.1 / MM_PER_PT) * 2) / 2);
}

export function spineText(doc: BookDocument): SpineText | undefined {
  const el = spineTextElement(doc);
  if (el?.type !== 'text') return undefined;
  const direction = el.rotationDeg < 0 ? 'up' : 'down';
  const place = el.align === 'center' ? 'middle' : (el.align === 'left') === (direction === 'down') ? 'top' : 'bottom';
  return { elementId: el.id, direction, place, sizePt: el.fontSizePt };
}

/** Change how the spine's text runs: direction, where along the spine, and size. It stays centred across the spine. */
export function styleSpineText(doc: BookDocument, patch: Partial<Omit<SpineText, 'elementId'>>): BookDocument {
  const now = spineText(doc);
  if (!now || !doc.cover || !spineTextAllowed(doc)) return doc;
  const { panelW, panelH, safe, spine } = coverDims(doc);
  const direction = patch.direction ?? now.direction;
  const place = patch.place ?? now.place;
  const sizePt = Math.max(5, Math.min(maxSpineSizePt(doc), patch.sizePt ?? now.sizePt));
  const len = panelH - 2 * safe;
  const thick = Math.max(2, sizePt * MM_PER_PT * 1.12);
  return updateElement(doc, doc.cover.id, now.elementId, {
    rotationDeg: direction === 'down' ? 90 : -90,
    align: place === 'middle' ? 'center' : (place === 'top') === (direction === 'down') ? 'left' : 'right',
    fontSizePt: sizePt,
    lineHeight: 1.1,
    ...(patch.sizePt !== undefined ? { styleLinked: false } : {}),
    widthMm: len,
    heightMm: thick,
    xMm: panelW + spine.mm / 2 - len / 2,
    yMm: panelH / 2 - thick / 2,
  });
}
