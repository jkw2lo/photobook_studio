import { DEFAULT_COLLAGE, adjustPhotos, autoAdjust, defaultCrop, fillArea, fillAreas, findSurface, fitFrameToPhoto, flipPhotos, turnPhotos, gradeFromPreset, mirrorCrop, nearestArea, duplicateElement, duplicateElements, groupElements, relayoutPoster, removeElements, reorderElement, reorderElements, setLockedMany, ungroupElements, updateElement, type AreaId, type CollageSettings, type Element, type ImageElement, type Rect } from '../core';
import { selectedIds, useEditor, type CanvasTool, type Selection } from './store';

// Element actions shared by the inspector, the right-click menu and keyboard shortcuts.

const st = () => useEditor.getState();
/** Everything selected (one or many). */
const ids = () => selectedIds(st());
const many = () => ids().length > 1;

export function togglePin(sel: Selection, el: Element) {
  if (el.type !== 'image') return;
  st().run(el.pinned ? 'Unpin photo' : 'Pin photo', (d) => updateElement(d, sel.spreadId, el.id, { pinned: !el.pinned }));
}

export function toggleKeepCrop(sel: Selection, el: Element) {
  if (el.type !== 'image') return;
  st().run(el.keepCrop ? 'Stop keeping crop' : 'Keep crop', (d) => updateElement(d, sel.spreadId, el.id, { keepCrop: !el.keepCrop }));
}

export function toggleKeepRotation(sel: Selection, el: Element) {
  if (el.type !== 'image') return;
  st().run(el.keepRotation ? 'Stop keeping rotation' : 'Keep rotation', (d) => updateElement(d, sel.spreadId, el.id, { keepRotation: !el.keepRotation }));
}

export function toggleLock(sel: Selection, el: Element) {
  if (many()) {
    const doc = st().doc;
    const els = doc ? (doc.cover?.id === sel.spreadId ? doc.cover : doc.spreads.find((s) => s.id === sel.spreadId))?.elements ?? [] : [];
    const lock = els.some((e) => ids().includes(e.id) && !e.locked);
    return void st().run(lock ? 'Lock items' : 'Unlock items', (d) => setLockedMany(d, sel.spreadId, ids(), lock));
  }
  st().run(el.locked ? 'Unlock' : 'Lock', (d) => updateElement(d, sel.spreadId, el.id, { locked: !el.locked }));
}

export function duplicate(sel: Selection) {
  if (many()) {
    let newIds: string[] = [];
    st().run(`Duplicate ${ids().length} items`, (d) => {
      const r = duplicateElements(d, sel.spreadId, ids());
      newIds = r.newIds;
      return r.doc;
    });
    if (newIds.length) st().selectMany(sel.spreadId, newIds);
    return;
  }
  let id = '';
  st().run('Duplicate', (d) => {
    const r = duplicateElement(d, sel.spreadId, sel.elementId);
    id = r.newId;
    return r.doc;
  });
  if (id) st().select({ spreadId: sel.spreadId, elementId: id });
}

export function remove(sel: Selection, el: Element) {
  if (many()) {
    const doc = st().doc;
    const els = doc ? (doc.cover?.id === sel.spreadId ? doc.cover : doc.spreads.find((s) => s.id === sel.spreadId))?.elements ?? [] : [];
    const unlocked = els.filter((e) => ids().includes(e.id) && !e.locked).map((e) => e.id);
    if (!unlocked.length) return st().toast('info', 'Unlock the items to delete them.');
    st().run(`Delete ${unlocked.length} items`, (d) => removeElements(d, sel.spreadId, unlocked));
    return st().select(null);
  }
  if (el.locked) return st().toast('info', 'Unlock the element to delete it.');
  st().run('Delete', (d) => removeElements(d, sel.spreadId, [el.id]));
  st().select(null);
}

export function reorder(sel: Selection, where: 'front' | 'back' | 'forward' | 'backward') {
  const label = { front: 'Bring to front', back: 'Send to back', forward: 'Bring forward', backward: 'Send backward' }[where];
  if (many() && (where === 'front' || where === 'back')) return void st().run(label, (d) => reorderElements(d, sel.spreadId, ids(), where));
  st().run(label, (d) => reorderElement(d, sel.spreadId, sel.elementId, where));
}

export function group(sel: Selection) {
  if (!many()) return st().toast('info', 'Select two or more items (Shift-click or drag a box) to group them.');
  const chosen = ids();
  if (st().run('Group', (d) => groupElements(d, sel.spreadId, chosen))) st().selectMany(sel.spreadId, chosen, sel.elementId);
}

export function ungroup(sel: Selection) {
  const chosen = ids();
  if (st().run('Ungroup', (d) => ungroupElements(d, sel.spreadId, chosen))) st().selectMany(sel.spreadId, chosen, sel.elementId);
}

/**
 * Where a poster's photos go (fractions of the sheet; undefined = the whole sheet), optionally a
 * freeform outline inside that box, then re-flow the photos on it into that area.
 */
export function setPhotoArea(area: Rect | undefined, shape?: { x: number; y: number }[]) {
  const s = st();
  if (!s.doc) return;
  const next: CollageSettings = { ...(s.doc.collage ?? DEFAULT_COLLAGE), area, areaShape: area ? shape : undefined };
  if (!area) delete next.area;
  if (!next.areaShape) delete next.areaShape;
  const hasPhotos = s.doc.spreads[0]?.elements.some((e) => e.type === 'image' && e.assetId);
  s.run(area ? 'Set photo area' : 'Use the whole sheet for photos', (d) => (hasPhotos ? relayoutPoster(d, s.assetMap, next) : { ...d, collage: next }));
  s.setCanvasTool(null);
}

/** Apply what the photo-area tool has marked (a box, or a freeform outline and its bounds). */
export function applyAreaTool(tool: CanvasTool) {
  if (tool.kind !== 'area') return;
  if (tool.mode === 'free' && tool.shape && tool.shape.length >= 3) {
    const xs = tool.shape.map((p) => p.x);
    const ys = tool.shape.map((p) => p.y);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return setPhotoArea({ x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }, tool.shape);
  }
  if (tool.mode === 'box' && tool.rect) setPhotoArea(tool.rect);
}

// ---- photo edits (side panel, right-click menu) ------------------------------------------------------

/** The selected photos on a surface (just the clicked one, when only it is selected). */
export function photosIn(sel: Selection): ImageElement[] {
  const s = st();
  const chosen = s.selection?.spreadId === sel.spreadId && ids().includes(sel.elementId) ? ids() : [sel.elementId];
  const els = s.doc ? (findSurface(s.doc, sel.spreadId)?.surface.elements ?? []) : [];
  return els.filter((e): e is ImageElement => e.type === 'image' && chosen.includes(e.id));
}

/** Mirror the selected photo(s): 'x' left to right, 'y' top to bottom. */
export function flip(sel: Selection, axis: 'x' | 'y') {
  const photos = photosIn(sel).filter((e) => !e.locked);
  if (!photos.length) return st().toast('info', 'Unlock the photo to flip it.');
  st().run(axis === 'x' ? 'Mirror photo' : 'Flip photo upside down', (d) => flipPhotos(d, sel.spreadId, photos.map((e) => e.id), axis));
}

/** Turn the selected photo(s) a quarter inside their frames: 1 clockwise, −1 the other way. */
export function turnPhoto(sel: Selection, by: 1 | -1) {
  const photos = photosIn(sel).filter((e) => !e.locked);
  if (!photos.length) return st().toast('info', 'Unlock the photo to turn it.');
  st().run(by > 0 ? 'Turn photo right' : 'Turn photo left', (d) => turnPhotos(d, sel.spreadId, photos.map((e) => e.id), by));
}

/** Level the photo: crop mode, ready to draw along its horizon. */
export function levelPhoto(sel: Selection, el: Element) {
  if (el.locked) return st().toast('info', 'Unlock the photo to level it.');
  st().select(sel, { only: true });
  st().levelPhoto(el.id);
}

/** Copy the look of the clicked photo, to paste on others. */
export function copyLook(sel: Selection) {
  const el = photosIn(sel).find((e) => e.id === sel.elementId) ?? photosIn(sel)[0];
  if (el) st().copyLook(el);
}

export function pasteLook(sel: Selection) {
  const photos = photosIn(sel).filter((e) => !e.locked);
  if (!photos.length) return st().toast('info', 'Unlock the photo to change it.');
  st().pasteLook(sel.spreadId, photos.map((e) => e.id));
}

/** Put a colour look on the selected photo(s), and only those: 'auto', 'none', or a preset. */
export function colourPhotos(sel: Selection, look: string) {
  const s = st();
  const photos = photosIn(sel);
  const label = look === 'auto' ? 'Auto-enhance photo' : look === 'none' ? 'Original colours' : 'Colour photo';
  s.run(label, (d) => adjustPhotos(d, sel.spreadId, photos.map((e) => e.id), (e) => (
    look === 'auto' ? autoAdjust((e.assetId ? s.assetMap.get(e.assetId)?.analysis : null) ?? null) : look === 'none' ? undefined : gradeFromPreset(look)
  )));
}

/** Make a photo fill part of its page or cover, edge to edge. */
export function fillTo(sel: Selection, area: AreaId, label: string) {
  st().run(`Fill: ${label.toLowerCase()}`, (d) => fillArea(d, sel.spreadId, sel.elementId, area));
}

/** Snap a photo to whichever page, spread or part of the cover it is closest to filling. */
export function snapToFit(sel: Selection, el: Element) {
  const { doc } = st();
  const found = doc && findSurface(doc, sel.spreadId);
  const area = found && nearestArea(fillAreas(doc, found.index), el);
  if (!area) return st().toast('info', 'Move the photo onto the page first.');
  fillTo(sel, area.id, area.label);
}

export function fitFrame(sel: Selection, el: ImageElement) {
  const asset = el.assetId ? st().assetMap.get(el.assetId) : undefined;
  if (asset) st().run('Fit frame to photo', (d) => fitFrameToPhoto(d, sel.spreadId, el.id, asset));
}

export function resetCrop(sel: Selection, el: ImageElement) {
  const asset = el.assetId ? st().assetMap.get(el.assetId) : undefined;
  st().run('Reset crop', (d) => updateElement(d, sel.spreadId, el.id, { crop: mirrorCrop(defaultCrop(asset), el), tiltDeg: undefined }));
}
