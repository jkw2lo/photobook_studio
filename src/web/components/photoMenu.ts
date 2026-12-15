import { GRADE_PRESETS, fillAreas, findSurface, gradeColor, setFramePhoto, updateElement, useAsBackground, type AreaId, type ImageElement } from '../../core';
import { colourPhotos, copyLook, duplicate, fillTo, fitFrame, flip, group, levelPhoto, pasteLook, photosIn, remove, reorder, resetCrop, snapToFit, toggleLock, togglePin, turnPhoto, ungroup } from '../elementActions';
import { useEditor, type Selection } from '../store';
import { toTable } from '../sideTableActions';
import type { RadialItem } from './RadialMenu';

// What the right-click ring offers for a photo, or for several at once.

const SWATCH: [number, number, number][] = [[214, 98, 82], [236, 196, 112], [96, 160, 120], [84, 132, 196]];
const SHORT_AREA: Partial<Record<AreaId, string>> = { front: 'Front', back: 'Back', spine: 'Spine', 'front-spine': 'Front+spine', wrap: 'Whole cover', sheet: 'Sheet' };
const AREA_ICON: Partial<Record<AreaId, string>> = { left: 'page', right: 'page', spread: 'spread', wrap: 'book', 'front-spine': 'book' };

function colourItems(sel: Selection, current: string | undefined): RadialItem[] {
  const look = (id: string, label: string): RadialItem => {
    const g = GRADE_PRESETS.find((p) => p.id === id)!;
    return { id: `colour-${id}`, label, icon: 'palette', on: current === id, swatch: SWATCH.map((c) => `rgb(${gradeColor({ preset: id, ...g.grade }, c).join(',')})`), run: () => colourPhotos(sel, id) };
  };
  return [
    { id: 'colour-auto', label: 'Auto fix', icon: 'sparkle', on: current === 'auto', run: () => colourPhotos(sel, 'auto') },
    look('warm', 'Warm'), look('vivid', 'Vivid'), look('film', 'Film'), look('bw', 'B & W'), look('none', 'Original'),
    { id: 'colour-more', label: 'More…', icon: 'sliders', run: () => useEditor.getState().focusPhoto('colour') },
  ];
}

/** Ring for one photo. */
export function photoRing(sel: Selection, el: ImageElement): RadialItem[] {
  const st = useEditor.getState();
  const doc = st.doc!;
  const asset = el.assetId ? st.assetMap.get(el.assetId) : undefined;
  const poster = doc.settings.product === 'poster';
  const off = el.locked;
  const upd = (label: string, patch: Partial<ImageElement>) => st.run(label, (d) => updateElement(d, sel.spreadId, el.id, patch));
  const cut = (mode: 'keep' | 'erase' | 'circle') => st.setCanvasTool({ kind: 'cut', surfaceId: sel.spreadId, elementId: el.id, mode });
  // On posters a hand-picked cut-out is kept through Arrange, as in the side panel.
  const shape = (id: string, label: string) => upd(label, { mask: { kind: 'shape', shape: id }, ...(poster ? { keepCrop: true } : {}) });
  const areas = fillAreas(doc, findSurface(doc, sel.spreadId)?.index ?? 0);
  const isShape = (id: string) => el.mask?.kind === 'shape' && el.mask.shape === id;
  return [
    {
      id: 'crop', label: 'Crop', icon: 'crop', items: [
        { id: 'crop-reset', label: 'Reset', icon: 'undo', disabled: off, run: () => resetCrop(sel, el) },
        { id: 'crop-fill', label: 'Fill frame', icon: 'fit', on: el.fit === 'cover', disabled: off, run: () => upd('Fill frame', { fit: 'cover' }) },
        { id: 'crop-adjust', label: 'Adjust', icon: 'crop', disabled: off, run: () => st.setCrop(el.id) },
        { id: 'crop-fit', label: 'Show all', icon: 'image', on: el.fit === 'contain', disabled: off, run: () => upd('Fit whole photo', { fit: 'contain' }) },
        { id: 'crop-frame', label: 'Fit frame', icon: 'select', disabled: off, run: () => fitFrame(sel, el) },
      ],
    },
    {
      id: 'flip', label: 'Rotate', icon: 'rotate', items: [
        { id: 'turn-left', label: 'Turn left', icon: 'rotate-left', disabled: off, run: () => turnPhoto(sel, -1) },
        { id: 'flip-x', label: 'Mirror', icon: 'flip-h', on: !!el.flipX, disabled: off, run: () => flip(sel, 'x') },
        { id: 'flip-y', label: 'Upside down', icon: 'flip-v', on: !!el.flipY, disabled: off, run: () => flip(sel, 'y') },
        { id: 'turn-right', label: 'Turn right', icon: 'rotate', disabled: off, run: () => turnPhoto(sel, 1) },
        { id: 'straighten', label: 'Level', icon: 'horizon', on: !!el.tiltDeg, disabled: off, run: () => levelPhoto(sel, el) },
      ],
    },
    { id: 'colour', label: 'Colour', icon: 'palette', items: colourItems(sel, el.adjust?.preset ?? 'none') },
    {
      id: 'cut', label: 'Cut out', icon: 'scissors', items: [
        { id: 'cut-round', label: 'Oval', icon: 'circle', on: isShape('circle'), disabled: off, run: () => shape('circle', 'Cut to an oval') },
        { id: 'cut-keep', label: 'Keep part', icon: 'scissors', disabled: off, run: () => cut('keep') },
        { id: 'cut-erase', label: 'Erase', icon: 'eraser', disabled: off, run: () => cut('erase') },
        { id: 'cut-heart', label: 'Heart', icon: 'heart', on: isShape('heart'), disabled: off, run: () => shape('heart', 'Cut to a heart') },
        { id: 'cut-clear', label: 'Uncut', icon: 'undo', disabled: off || !el.mask, run: () => upd('Undo cut-out', { mask: undefined }) },
        { id: 'cut-more', label: 'More…', icon: 'sliders', run: () => st.focusPhoto('cutout') },
      ],
    },
    {
      id: 'reuse', label: 'Reuse', icon: 'copy', items: [
        { id: 'duplicate', label: 'Duplicate', icon: 'copy', run: () => duplicate(sel) },
        { id: 'to-table', label: 'Side table', icon: 'right', disabled: off, run: () => toTable(sel, true) },
        { id: 'copy-look', label: 'Copy look', icon: 'sparkle', run: () => copyLook(sel) },
        { id: 'paste-look', label: 'Paste look', icon: 'paste', disabled: off || !st.copiedLook, run: () => pasteLook(sel) },
        { id: 'save', label: 'Save edit', icon: 'save', disabled: !asset || asset.missing, run: () => void st.saveEdited(el) },
        { id: 'swap', label: 'Swap with…', icon: 'swap', disabled: off, run: () => st.setSwapSource(sel) },
        ...(poster ? [{
          id: 'background', label: 'Background', icon: 'image', disabled: off || !asset, run: () => {
            if (asset && st.run('Use as background', (d) => useAsBackground(d, sel.spreadId, el.id, asset))) st.select(null);
          },
        }] : []),
      ],
    },
    {
      id: 'fill', label: 'Fill', icon: 'fit', items: [
        { id: 'fill-snap', label: 'Snap to fit', icon: 'magnet', disabled: off, run: () => snapToFit(sel, el) },
        ...areas.map((a): RadialItem => ({ id: `fill-${a.id}`, label: SHORT_AREA[a.id] ?? a.label, icon: AREA_ICON[a.id] ?? 'fit', disabled: off, run: () => fillTo(sel, a.id, a.label) })),
      ],
    },
    {
      id: 'arrange', label: 'Arrange', icon: 'front', items: [
        { id: 'to-back', label: 'To back', icon: 'down', run: () => reorder(sel, 'back') },
        { id: 'backward', label: 'Backward', icon: 'down', run: () => reorder(sel, 'backward') },
        { id: 'forward', label: 'Forward', icon: 'up', run: () => reorder(sel, 'forward') },
        { id: 'to-front', label: 'To front', icon: 'front', run: () => reorder(sel, 'front') },
        { id: 'lock', label: el.locked ? 'Unlock' : 'Lock', icon: el.locked ? 'unlock' : 'lock', on: el.locked, run: () => toggleLock(sel, el) },
        ...(poster ? [{ id: 'pin', label: el.pinned ? 'Unpin' : 'Pin', icon: 'pin', on: !!el.pinned, run: () => togglePin(sel, el) }] : []),
      ],
    },
    {
      id: 'remove', label: 'Remove', icon: 'trash', danger: true, items: [
        { id: 'empty', label: 'Empty frame', icon: 'image', disabled: off, run: () => st.run('Remove photo', (d) => setFramePhoto(d, sel.spreadId, el.id, null)) },
        { id: 'delete', label: 'Delete', icon: 'trash', danger: true, disabled: off, run: () => remove(sel, el) },
      ],
    },
  ];
}

/** Ring for several photos: what can be done to all of them at once. */
export function photosRing(sel: Selection): RadialItem[] {
  const photos = photosIn(sel);
  const first = photos[0];
  const looks = new Set(photos.map((e) => e.adjust?.preset ?? 'none'));
  const grouped = !!first.groupId && photos.every((e) => e.groupId === first.groupId);
  return [
    { id: 'colour', label: 'Colour', icon: 'palette', items: colourItems(sel, looks.size === 1 ? [...looks][0] : undefined) },
    {
      id: 'flip', label: 'Rotate', icon: 'rotate', items: [
        { id: 'turn-left', label: 'Turn left', icon: 'rotate-left', run: () => turnPhoto(sel, -1) },
        { id: 'flip-x', label: 'Mirror', icon: 'flip-h', run: () => flip(sel, 'x') },
        { id: 'flip-y', label: 'Upside down', icon: 'flip-v', run: () => flip(sel, 'y') },
        { id: 'turn-right', label: 'Turn right', icon: 'rotate', run: () => turnPhoto(sel, 1) },
      ],
    },
    { id: 'paste-look', label: 'Paste look', icon: 'paste', disabled: !useEditor.getState().copiedLook, run: () => pasteLook(sel) },
    { id: 'duplicate', label: 'Duplicate', icon: 'copy', run: () => duplicate(sel) },
    {
      id: 'arrange', label: 'Arrange', icon: 'front', items: [
        { id: 'to-front', label: 'To front', icon: 'front', run: () => reorder(sel, 'front') },
        { id: 'to-back', label: 'To back', icon: 'down', run: () => reorder(sel, 'back') },
        { id: 'lock', label: 'Lock', icon: 'lock', run: () => toggleLock(sel, first) },
        { id: 'align', label: 'Line up…', icon: 'sliders', run: () => useEditor.getState().focusPhoto('position') },
      ],
    },
    { id: 'group', label: grouped ? 'Ungroup' : 'Group', icon: 'grid', run: () => (grouped ? ungroup(sel) : group(sel)) },
    { id: 'delete', label: 'Delete', icon: 'trash', danger: true, run: () => remove(sel, first) },
  ];
}
