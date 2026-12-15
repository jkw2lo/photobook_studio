import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { findSurface, useAsBackground } from '../../core';
import { copyLook, duplicate, flip, group, levelPhoto, pasteLook, photosIn, remove, reorder, togglePin, toggleKeepCrop, toggleKeepRotation, toggleLock, ungroup } from '../elementActions';
import { selectedIds, useEditor, type Selection } from '../store';
import { toTable } from '../sideTableActions';
import { Icon } from './Icon';
import { RADIAL_RADIUS, RadialMenu } from './RadialMenu';
import { photoRing, photosRing } from './photoMenu';

// Right-click menu for an element on the canvas: a row of quick action icons, then the same
// actions (and a few more) with labels and shortcuts. For photos a ring of edits (RadialMenu)
// opens around the pointer too, with the list beside it.

export interface MenuTarget {
  sel: Selection;
  x: number;
  y: number;
}

export function ContextMenu({ target, onClose, onEditText }: { target: MenuTarget; onClose: () => void; onEditText: (id: string) => void }) {
  const doc = useEditor((s) => s.doc)!;
  const el = useEditor((s) => (s.doc ? findSurface(s.doc, target.sel.spreadId)?.surface.elements.find((e) => e.id === target.sel.elementId) : undefined));
  const ref = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: target.x, top: target.y });
  const [ringAt, setRingAt] = useState({ x: target.x, y: target.y });
  const count = useEditor((s) => selectedIds(s).length);
  // The ring is for photos: one, or several with nothing else among them.
  const ring = useEditor((s) => {
    if (!s.doc) return false;
    const els = findSurface(s.doc, target.sel.spreadId)?.surface.elements ?? [];
    const ids = selectedIds(s);
    const chosen = ids.length > 1 ? els.filter((e) => ids.includes(e.id)) : els.filter((e) => e.id === target.sel.elementId);
    // A print's card and caption come along with its photo.
    const photos = chosen.filter((e) => e.type === 'image' && !!e.assetId);
    return photos.length > 0 && chosen.every((e) => photos.includes(e) || (!!e.groupId && photos.some((p) => p.groupId === e.groupId) && (e.decor || e.layoutPart || (e.type === 'text' && e.slot))));
  });

  // Keep it all on screen: the ring around the pointer (moved in from the edges), the list beside it.
  useLayoutEffect(() => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const [W, H] = [window.innerWidth, window.innerHeight];
    const within = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
    if (!ring) return setPos({ left: within(target.x, 8, W - r.width - 8), top: within(target.y, 8, H - r.height - 8) });
    const R = RADIAL_RADIUS;
    const x = within(target.x, R + 4, W - R - 4);
    const y = within(target.y, R + 4, H - R - 4);
    const toRight = x + R + 8 + r.width <= W - 8;
    setRingAt({ x, y });
    setPos({ left: toRight ? x + R + 8 : Math.max(8, x - R - 8 - r.width), top: within(y - r.height / 2, 8, H - r.height - 8) });
  }, [target.x, target.y, ring]);

  useEffect(() => {
    const close = (e: Event) => !root.current?.contains(e.target as Node) && onClose();
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('pointerdown', close, true);
    document.addEventListener('keydown', esc, true);
    window.addEventListener('blur', onClose);
    return () => {
      document.removeEventListener('pointerdown', close, true);
      document.removeEventListener('keydown', esc, true);
      window.removeEventListener('blur', onClose);
    };
  }, [onClose]);

  if (!el) return null;
  const { sel } = target;
  const ringPhotos = ring ? photosIn(sel) : [];
  const ringItems = ringPhotos.length > 1 ? photosRing(sel) : ringPhotos.length ? photoRing({ ...sel, elementId: ringPhotos[0].id }, ringPhotos[0]) : null;
  const radial = ringItems && <RadialMenu x={ringAt.x} y={ringAt.y} items={ringItems} onClose={onClose} />;
  if (count > 1) {
    const goMulti = (fn: () => void) => () => {
      fn();
      onClose();
    };
    return (
      <div ref={root}>
      {radial}
      <div className="ctx-menu" ref={ref} style={pos} role="menu" onContextMenu={(e) => e.preventDefault()}>
        <div className="ctx-title muted small">{count} items</div>
        {el.groupId ? <MenuItem icon="grid" label="Ungroup" hint="⇧⌘G" onClick={goMulti(() => ungroup(sel))} /> : <MenuItem icon="grid" label="Group" hint="⌘G" onClick={goMulti(() => group(sel))} />}
        <MenuItem icon="front" label="Bring to front" onClick={goMulti(() => reorder(sel, 'front'))} />
        <MenuItem icon="down" label="Send to back" onClick={goMulti(() => reorder(sel, 'back'))} />
        <div className="ctx-sep" />
        <MenuItem icon="copy" label="Duplicate" hint="⌘D" onClick={goMulti(() => duplicate(sel))} />
        <MenuItem icon="paste" label="Copy to side table" hint="⌘C" onClick={goMulti(() => toTable(sel, false))} />
        <MenuItem icon="right" label="Move to side table" hint="⌘X" onClick={goMulti(() => toTable(sel, true))} />
        <MenuItem icon="lock" label="Lock / unlock" hint="L" onClick={goMulti(() => toggleLock(sel, el))} />
        <MenuItem icon="trash" label="Delete" hint="⌫" danger onClick={goMulti(() => remove(sel, el))} />
      </div>
      </div>
    );
  }
  const poster = doc.settings.product === 'poster';
  const photo = el.type === 'image' && !!el.assetId;
  const { setCrop, setSwapSource } = useEditor.getState();
  const makeBackground = () => {
    const asset = el.type === 'image' && el.assetId ? useEditor.getState().assetMap.get(el.assetId) : undefined;
    if (!asset) return;
    if (useEditor.getState().run('Use as background', (d) => useAsBackground(d, sel.spreadId, el.id, asset))) useEditor.getState().select(null);
  };
  const go = (fn: () => void) => () => {
    fn();
    onClose();
  };

  const quick: { icon: string; label: string; on?: boolean; disabled?: boolean; run: () => void }[] = [];
  if (poster && el.type === 'image') quick.push({ icon: 'pin', label: el.pinned ? 'Unpin (P)' : 'Pin in place (P)', on: el.pinned, run: () => togglePin(sel, el) });
  if (photo) quick.push({ icon: 'crop', label: 'Adjust crop', disabled: el.locked, run: () => setCrop(el.id) });
  if (photo) quick.push({ icon: 'swap', label: 'Swap with…', disabled: el.locked, run: () => setSwapSource(sel) });
  if (el.type === 'text') quick.push({ icon: 'text', label: 'Edit text', disabled: el.locked, run: () => onEditText(el.id) });
  quick.push({ icon: 'front', label: 'Bring to front', run: () => reorder(sel, 'front') });
  quick.push({ icon: 'copy', label: 'Duplicate (⌘D)', run: () => duplicate(sel) });
  quick.push({ icon: 'trash', label: 'Delete (⌫)', disabled: el.locked, run: () => remove(sel, el) });

  return (
    <div ref={root}>
    {radial}
    <div className="ctx-menu" ref={ref} style={pos} role="menu" onContextMenu={(e) => e.preventDefault()}>
      <div className="ctx-quick">
        {quick.map((q) => (
          <button key={q.icon} className={`icon-btn ${q.on ? 'on' : ''} ${q.icon === 'trash' ? 'danger' : ''}`} title={q.label} aria-label={q.label} disabled={q.disabled} onClick={go(q.run)}>
            <Icon name={q.icon} />
          </button>
        ))}
      </div>
      {poster && el.type === 'image' && (
        <>
          <MenuItem icon="pin" label={el.pinned ? 'Unpin' : 'Pin in place'} hint="P" checked={!!el.pinned} onClick={go(() => togglePin(sel, el))} />
          <MenuItem icon="crop" label="Keep crop when arranging" checked={!!el.keepCrop && !el.pinned} disabled={el.pinned || !photo} onClick={go(() => toggleKeepCrop(sel, el))} />
          <MenuItem icon="rotate" label="Keep rotation when arranging" checked={!!el.keepRotation && !el.pinned} disabled={el.pinned || !photo} onClick={go(() => toggleKeepRotation(sel, el))} />
          {photo && <MenuItem icon="image" label="Use as sheet background" onClick={go(() => makeBackground())} />}
          <div className="ctx-sep" />
        </>
      )}
      {photo && <MenuItem icon="crop" label="Adjust crop" hint="dbl-click" disabled={el.locked} onClick={go(() => setCrop(el.id))} />}
      {photo && <MenuItem icon="swap" label="Swap with…" disabled={el.locked} onClick={go(() => setSwapSource(sel))} />}
      {photo && <MenuItem icon="flip-h" label="Mirror" disabled={el.locked} onClick={go(() => flip(sel, 'x'))} />}
      {photo && <MenuItem icon="horizon" label="Level the horizon" disabled={el.locked} onClick={go(() => levelPhoto(sel, el))} />}
      {photo && <MenuItem icon="copy" label="Copy look" hint="⌥⌘C" onClick={go(() => copyLook(sel))} />}
      {photo && <MenuItem icon="paste" label="Paste look" hint="⌥⌘V" disabled={el.locked || !useEditor.getState().copiedLook} onClick={go(() => pasteLook(sel))} />}
      {photo && <MenuItem icon="save" label="Save edited photo" onClick={go(() => void useEditor.getState().saveEdited(el))} />}
      {el.type === 'text' && <MenuItem icon="text" label="Edit text" hint="dbl-click" disabled={el.locked} onClick={go(() => onEditText(el.id))} />}
      <MenuItem icon="front" label="Bring to front" onClick={go(() => reorder(sel, 'front'))} />
      <MenuItem icon="down" label="Send to back" onClick={go(() => reorder(sel, 'back'))} />
      <div className="ctx-sep" />
      <MenuItem icon="copy" label="Duplicate" hint="⌘D" onClick={go(() => duplicate(sel))} />
      <MenuItem icon="paste" label="Copy to side table" hint="⌘C" onClick={go(() => toTable(sel, false))} />
      <MenuItem icon="right" label="Move to side table" hint="⌘X" disabled={el.locked} onClick={go(() => toTable(sel, true))} />
      <MenuItem icon={el.locked ? 'unlock' : 'lock'} label={el.locked ? 'Unlock' : 'Lock'} hint="L" onClick={go(() => toggleLock(sel, el))} />
      <MenuItem icon="trash" label="Delete" hint="⌫" danger disabled={el.locked} onClick={go(() => remove(sel, el))} />
    </div>
    </div>
  );
}

function MenuItem({ icon, label, hint, checked, disabled, danger, onClick }: { icon: string; label: string; hint?: string; checked?: boolean; disabled?: boolean; danger?: boolean; onClick: () => void }) {
  return (
    <button role={checked === undefined ? 'menuitem' : 'menuitemcheckbox'} aria-checked={checked} className={`ctx-item ${danger ? 'danger' : ''}`} disabled={disabled} onClick={onClick}>
      <Icon name={icon} size={14} />
      <span>{label}</span>
      {checked && <Icon name="check" size={13} />}
      {hint && <kbd>{hint}</kbd>}
    </button>
  );
}

