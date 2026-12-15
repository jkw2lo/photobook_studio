import { COVER_INDEX, placeFromTable, putOnTable, removeFromTable } from '../core';
import { selectedIds, useEditor, type Selection } from './store';

// The side table from the editor (core/sideTable): put things on it, put them back, clear it.

const st = () => useEditor.getState();

/** Drag type for an item dragged from the side table onto a page. */
export const TABLE_MIME = 'application/x-photobook-table';

/** Copy (⌘C) or move (⌘X) the selection, or `ids`, onto the side table. */
export function toTable(sel: Selection, move: boolean, ids?: string[]) {
  const chosen = ids ?? (selectedIds(st()).length ? selectedIds(st()) : [sel.elementId]);
  const ok = st().run(move ? 'Move to side table' : 'Copy to side table', (d) => putOnTable(d, sel.spreadId, chosen, { move }).doc);
  if (!ok) return;
  if (move) st().select(null);
  useEditor.setState({ sideTableOpen: true });
}

/** The surface in view: the cover, the spread, or the poster's sheet. */
function currentSurfaceId(): string | undefined {
  const { doc, currentSpread } = st();
  if (!doc) return undefined;
  if (doc.settings.product === 'poster') return doc.spreads[0]?.id;
  return currentSpread === COVER_INDEX ? doc.cover?.id : doc.spreads[currentSpread]?.id;
}

/**
 * Put an item on a page: the one in view unless `surfaceId` says otherwise, where it was on its own
 * page unless dropped at `at`. It leaves the table, unless `keep` (pasting a copy).
 */
export function placeItem(itemId: string, opts: { surfaceId?: string; at?: { x: number; y: number }; keep?: boolean } = {}) {
  const surfaceId = opts.surfaceId ?? currentSurfaceId();
  if (!surfaceId) return;
  let newIds: string[] = [];
  const ok = st().run(opts.keep ? 'Paste from side table' : 'Place from side table', (d) => {
    const r = placeFromTable(d, itemId, surfaceId, { at: opts.at, keep: opts.keep });
    newIds = r.newIds;
    return r.doc;
  });
  if (ok && newIds.length) st().selectMany(surfaceId, newIds, newIds[0]);
}

/** ⌘V: a copy of the newest thing on the side table, on the page in view. */
export function pasteNewest() {
  const item = st().doc?.sideTable?.[0];
  if (!item) return st().toast('info', 'The side table is empty. Select something and press ⌘C to copy it there, or ⌘X to move it.');
  placeItem(item.id, { keep: true });
}

export function clearItem(itemId: string) {
  st().run('Clear from side table', (d) => removeFromTable(d, itemId));
}

/** Is the pointer over the side table (to drop things from the page onto it)? */
export function overTable(x: number, y: number): boolean {
  return document.elementsFromPoint(x, y).some((n) => n.classList.contains('side-table'));
}
