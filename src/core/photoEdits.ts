import { current, isDraft, produce } from 'immer';
import type { BookDocument, ColorGrade, Crop, Element, ImageElement, PhotoShadow, Rect } from './model';

// Edits that belong to a photo rather than to its frame: mirroring, turning, levelling, and its own
// colour adjustments.
//
// A photo is drawn mirrored, then turned (quarter turns), then levelled. Its crop is kept in the
// mirrored and turned picture's coordinates, so everything that places a photo (imagePlacement and
// friends) works unchanged, and only the drawing code needs to know: the page view transforms the
// <img>, the PDF takes the matching part of the original.

type Flips = Pick<ImageElement, 'flipX' | 'flipY' | 'turn'>;

const quarters = (turn: number | undefined) => (((turn ?? 0) % 4) + 4) % 4;

/** A crop chosen for the photo as shot, for the photo as mirrored and turned by `f`. */
export function mirrorCrop(crop: Crop, f: Flips): Crop {
  let c = { ...crop, cx: f.flipX ? 1 - crop.cx : crop.cx, cy: f.flipY ? 1 - crop.cy : crop.cy };
  for (let i = quarters(f.turn); i > 0; i--) c = { ...c, cx: 1 - c.cy, cy: c.cx };
  return c;
}

/** A part of the photo as shown (0–1), in the original file's coordinates. */
export function sourceRegion(src: Rect, f: Flips): Rect {
  let r = src;
  for (let i = quarters(f.turn); i > 0; i--) r = { x: r.y, y: 1 - r.x - r.w, w: r.h, h: r.w };
  return { ...r, x: f.flipX ? 1 - r.x - r.w : r.x, y: f.flipY ? 1 - r.y - r.h : r.y };
}

/** Turn a photo a quarter inside its frame (which stays as it is): 1 clockwise, −1 the other way. */
export function turnImage(el: ImageElement, by: 1 | -1): ImageElement {
  const turn = quarters((el.turn ?? 0) + by);
  return { ...el, turn: turn || undefined, crop: mirrorCrop(el.crop, { turn: by }) };
}

/** Furthest a photo can be levelled either way (degrees). */
export const MAX_TILT = 45;

/** Level a photo: turn it inside its frame by `deg` (0 = as shot). */
export function tiltImage(el: ImageElement, deg: number): ImageElement {
  const tilt = Math.round(Math.max(-MAX_TILT, Math.min(MAX_TILT, deg)) * 10) / 10;
  return { ...el, tiltDeg: tilt || undefined };
}

/**
 * The tilt that makes a line drawn on the photo level — or upright, if it runs more up than
 * across. (dx, dy) is the line in the frame's own axes, with the photo at its current tilt.
 */
export function tiltForLine(el: Pick<ImageElement, 'tiltDeg'>, dx: number, dy: number): number {
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const off = angle - Math.round(angle / 90) * 90;
  return Math.max(-MAX_TILT, Math.min(MAX_TILT, (el.tiltDeg ?? 0) - off));
}

/**
 * Mirror a photo left to right ('x') or top to bottom ('y') inside its frame: exactly what was
 * showing, mirrored. A cut made by hand follows the photo; shapes and text cut-outs stay readable.
 */
export function flipImage(el: ImageElement, axis: 'x' | 'y'): ImageElement {
  // What shows is mirrored, so a photo lying on its side mirrors along its other axis, and one
  // levelled to the left is now levelled to the right.
  const key = (axis === 'x') !== (quarters(el.turn) % 2 === 1) ? 'flipX' : 'flipY';
  const next: ImageElement = { ...el, crop: mirrorCrop(el.crop, { [axis === 'x' ? 'flipX' : 'flipY']: true }), [key]: !el[key] || undefined };
  if (el.tiltDeg) next.tiltDeg = -el.tiltDeg;
  if (el.mask?.kind === 'cut') {
    const m = (pts: { x: number; y: number }[]) => pts.map((p) => (axis === 'x' ? { x: 1 - p.x, y: p.y } : { x: p.x, y: 1 - p.y }));
    next.mask = { ...el.mask, ...(el.mask.keep ? { keep: m(el.mask.keep) } : {}), erase: el.mask.erase.map(m) };
  }
  return next;
}

/** Change photos on a surface one by one (locked ones are left alone). */
export function editPhotos(doc: BookDocument, spreadId: string, ids: string[], edit: (el: ImageElement) => ImageElement): BookDocument {
  return produce(doc, (d) => {
    const s = d.cover?.id === spreadId ? d.cover : d.spreads.find((x) => x.id === spreadId);
    if (!s) return;
    s.elements = s.elements.map((e) => (e.type === 'image' && ids.includes(e.id) && !e.locked ? edit((isDraft(e) ? current(e) : e) as ImageElement) : e)) as typeof s.elements;
  });
}

/** Mirror photos on a surface. */
export const flipPhotos = (doc: BookDocument, spreadId: string, ids: string[], axis: 'x' | 'y') => editPhotos(doc, spreadId, ids, (e) => flipImage(e, axis));

/** Turn photos a quarter inside their frames. */
export const turnPhotos = (doc: BookDocument, spreadId: string, ids: string[], by: 1 | -1) => editPhotos(doc, spreadId, ids, (e) => turnImage(e, by));

/** Everything done to how a photo looks, to put on another: colour, gradients, soft edges and shadow — not its crop. */
export interface PhotoEdits {
  adjust?: ColorGrade;
  softEdge?: number;
  photoShadow?: PhotoShadow;
  borderMm: number;
  borderColor: string;
}

export const copyPhotoEdits = (el: ImageElement): PhotoEdits => ({ adjust: el.adjust, softEdge: el.softEdge, photoShadow: el.photoShadow, borderMm: el.borderMm, borderColor: el.borderColor });

export const pastePhotoEdits = (doc: BookDocument, spreadId: string, ids: string[], edits: PhotoEdits) => editPhotos(doc, spreadId, ids, (e) => ({ ...e, ...edits }));

/** Has the photo been changed from how it was shot (beyond cropping it)? */
export const photoEdited = (el: ImageElement) => !!(el.adjust || el.flipX || el.flipY || el.turn || el.tiltDeg || el.softEdge || el.photoShadow);

/** The photo as it was shot: colour, gradients, flips, turns, levelling and effects undone. */
export function plainPhoto(el: ImageElement): ImageElement {
  const { adjust: _a, flipX: _x, flipY: _y, turn: _t, tiltDeg: _d, softEdge: _e, photoShadow: _s, ...rest } = el;
  // Its crop, back in the coordinates of the photo as shot.
  let c = { ...el.crop };
  for (let i = quarters(el.turn); i > 0; i--) c = { ...c, cx: c.cy, cy: 1 - c.cx };
  return { ...rest, crop: mirrorCrop(c, { flipX: el.flipX, flipY: el.flipY }) };
}

/** Set (or clear) photos' own colour adjustments. */
export function adjustPhotos(doc: BookDocument, spreadId: string, ids: string[], adjust: ColorGrade | undefined | ((el: ImageElement) => ColorGrade | undefined)): BookDocument {
  return produce(doc, (d) => {
    const s = d.cover?.id === spreadId ? d.cover : d.spreads.find((x) => x.id === spreadId);
    for (const e of s?.elements ?? []) {
      if (e.type !== 'image' || !ids.includes(e.id)) continue;
      const a = typeof adjust === 'function' ? adjust(e as ImageElement) : adjust;
      if (a) e.adjust = a;
      else delete e.adjust;
      delete e.designed;
    }
  });
}

/**
 * Newly laid-out frames take over what was done to their photos in the old ones: colour
 * adjustments, mirroring, turning and levelling, soft edges and shadows. Frames that already have
 * their own are left as they are.
 */
export function keepPhotoEdits(before: Element[], after: Element[]): Element[] {
  const edits = new Map<string, ImageElement>();
  for (const was of before) {
    if (was.type !== 'image' || !was.assetId || edits.has(was.assetId)) continue;
    const e = was.designed ? { ...was, adjust: undefined, photoShadow: undefined } : was;
    if (photoEdited(e)) edits.set(was.assetId, e);
  }
  if (!edits.size) return after;
  const same = new Set(before.map((e) => e.id));
  return after.map((e) => {
    const from = e.type === 'image' && e.assetId && !same.has(e.id) ? edits.get(e.assetId) : undefined;
    if (!from || e.type !== 'image') return e;
    const next: ImageElement = { ...e };
    if (from.adjust && !e.adjust) next.adjust = from.adjust;
    // Your colours, under the shading a cover design needs for its words.
    else if (from.adjust && e.designed) next.adjust = { ...from.adjust, wash: from.adjust.wash ?? e.adjust?.wash, art: from.adjust.art ?? e.adjust?.art };
    if (from.softEdge && !e.softEdge) next.softEdge = from.softEdge;
    if (from.photoShadow && !e.photoShadow) next.photoShadow = from.photoShadow;
    if (from.tiltDeg && !e.tiltDeg) next.tiltDeg = from.tiltDeg;
    if (!e.flipX && !e.flipY && !e.turn && (from.flipX || from.flipY || from.turn)) {
      next.crop = mirrorCrop(e.crop, from);
      if (from.flipX) next.flipX = true;
      if (from.flipY) next.flipY = true;
      if (from.turn) next.turn = from.turn;
    }
    return next;
  });
}

/** The same for a whole book drafted again: each photo keeps what was done to it, wherever it lands. */
export function keepBookPhotoEdits(before: BookDocument, after: BookDocument): BookDocument {
  const all = [...before.spreads, ...(before.cover ? [before.cover] : [])].flatMap((s) => s.elements);
  return {
    ...after,
    spreads: after.spreads.map((s) => ({ ...s, elements: keepPhotoEdits(all, s.elements) })),
    ...(after.cover ? { cover: { ...after.cover, elements: keepPhotoEdits(all, after.cover.elements) } } : {}),
  };
}
