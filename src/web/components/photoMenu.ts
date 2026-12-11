import { GRADE_PRESETS, gradeColor, setFramePhoto, updateElement, useAsBackground, type ImageElement } from '../../core';
import { colourPhotos, duplicate, fitFrame, group, photosIn, remove, reorder, resetCrop, rotatePhoto, toggleLock, togglePin, ungroup } from '../elementActions';
import { useEditor, type Selection } from '../store';
import type { RadialItem } from './RadialMenu';

// What the right-click ring offers for a photo, or for several at once.

const SWATCH: [number, number, number][] = [[214, 98, 82], [236, 196, 112], [96, 160, 120], [84, 132, 196]];

function colourItems(sel: Selection, current: string | undefined): RadialItem[] {
  const look = (id: string, label: string): RadialItem => {
    const g = GRADE_PRESETS.find((p) => p.id === id)!;
    return { id: `colour-${id}`, label, icon: 'palette', on: current === id, swatch: SWATCH.map((c) => `rgb(${gradeColor({ preset: id, ...g.grade }, c).join(',')})`), run: () => colourPhotos(sel, id) };
  };
  return [
    { id: 'colour-auto', label: 'Auto fix', icon: 'sparkle', on: current === 'auto', run: () => colourPhotos(sel, 'auto') },
    look('warm', 'Warm'), look('vivid', 'Vivid'), look('film', 'Film'), look('bw', 'B & W'), look('none', 'Original'),
  ];
}

/** Ring for one photo. */
export function photoRing(sel: Selection, el: ImageElement): RadialItem[] {
  const st = useEditor.getState();
  const asset = el.assetId ? st.assetMap.get(el.assetId) : undefined;
  const poster = st.doc!.settings.product === 'poster';
  const off = el.locked;
  const upd = (label: string, patch: Partial<ImageElement>) => st.run(label, (d) => updateElement(d, sel.spreadId, el.id, patch));
  // On posters a hand-picked cut-out is kept through Arrange, as in the side panel.
  const shape = (id: string, label: string, icon: string): RadialItem => ({
    id: `cut-${id}`, label, icon, on: el.mask?.kind === 'shape' && el.mask.shape === id, disabled: off,
    run: () => upd('Cut to a shape', { mask: { kind: 'shape', shape: id }, ...(poster ? { keepCrop: true } : {}) }),
  });
  return [
    {
      id: 'crop', label: 'Crop', icon: 'crop', items: [
        { id: 'crop-reset', label: 'Reset', icon: 'undo', disabled: off, run: () => resetCrop(sel, el) },
        { id: 'crop-fill', label: 'Fill frame', icon: 'fit', on: el.fit === 'cover', disabled: off, run: () => upd('Fill frame', { fit: 'cover' }) },
        { id: 'crop-adjust', label: 'Adjust', icon: 'crop', disabled: off, run: () => st.setCrop(el.id) },
        { id: 'crop-fit', label: 'Show all', icon: 'image', on: el.fit === 'contain', disabled: off, run: () => upd('Fit whole photo', { fit: 'contain' }) },
        { id: 'crop-frame', label: 'Fit frame', icon: 'grid', disabled: off, run: () => fitFrame(sel, el) },
      ],
    },
    {
      id: 'rotate', label: 'Rotate', icon: 'rotate', items: [
        { id: 'turn-left', label: 'Turn left', icon: 'rotate-left', disabled: off, run: () => rotatePhoto(sel, el, -90) },
        { id: 'tilt-left', label: 'Tilt left', icon: 'rotate-left', disabled: off, run: () => rotatePhoto(sel, el, -3) },
        { id: 'straight', label: 'Straighten', icon: 'check', disabled: off || !el.rotationDeg, run: () => rotatePhoto(sel, el, null) },
        { id: 'tilt-right', label: 'Tilt right', icon: 'rotate', disabled: off, run: () => rotatePhoto(sel, el, 3) },
        { id: 'turn-right', label: 'Turn right', icon: 'rotate', disabled: off, run: () => rotatePhoto(sel, el, 90) },
      ],
    },
    { id: 'colour', label: 'Colour', icon: 'palette', items: [...colourItems(sel, el.adjust?.preset ?? 'none'), { id: 'colour-more', label: 'More…', icon: 'sliders', run: () => st.focusPhoto('adjust') }] },
    {
      id: 'cut', label: 'Cut out', icon: 'scissors', items: [
        shape('circle', 'Oval', 'circle'), shape('rounded', 'Rounded', 'image'), shape('heart', 'Heart', 'heart'), shape('star', 'Star', 'star'),
        { id: 'cut-clear', label: 'Uncut', icon: 'undo', disabled: off || !el.mask, run: () => upd('Undo cut-out', { mask: undefined }) },
        { id: 'cut-more', label: 'More…', icon: 'sliders', run: () => st.focusPhoto('cutout') },
      ],
    },
    {
      id: 'reuse', label: 'Reuse', icon: 'copy', items: [
        { id: 'duplicate', label: 'Duplicate', icon: 'copy', run: () => duplicate(sel) },
        { id: 'swap', label: 'Swap with…', icon: 'swap', disabled: off, run: () => st.setSwapSource(sel) },
        ...(poster ? [{
          id: 'background', label: 'Background', icon: 'image', disabled: off || !asset, run: () => {
            if (asset && st.run('Use as background', (d) => useAsBackground(d, sel.spreadId, el.id, asset))) st.select(null);
          },
        }] : []),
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
    { id: 'duplicate', label: 'Duplicate', icon: 'copy', run: () => duplicate(sel) },
    {
      id: 'arrange', label: 'Arrange', icon: 'front', items: [
        { id: 'to-front', label: 'To front', icon: 'front', run: () => reorder(sel, 'front') },
        { id: 'to-back', label: 'To back', icon: 'down', run: () => reorder(sel, 'back') },
        { id: 'lock', label: 'Lock', icon: 'lock', run: () => toggleLock(sel, first) },
      ],
    },
    { id: 'group', label: grouped ? 'Ungroup' : 'Group', icon: 'grid', run: () => (grouped ? ungroup(sel) : group(sel)) },
    { id: 'delete', label: 'Delete', icon: 'trash', danger: true, run: () => remove(sel, first) },
  ];
}
