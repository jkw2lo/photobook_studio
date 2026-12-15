import { produce, type Draft } from 'immer';
import { CommandError } from './commands';
import type { BookDocument, Element } from './model';
import { newId } from './random';
import { expandGroups, unionBounds } from './selection';
import { COVER_INDEX, findSurface, surfaceGeometry } from './surface';

// The side table: a place beside the book to put things while you rearrange it. Anything on a page
// (photos, words, shapes, several at once) can be put on it, by copy or by moving it off the page,
// and put back on any page later. It is part of the document, so it is saved with the book and
// every step can be undone. It never prints.

/** Where an item was taken from, so it can go back to the same spot on another page. */
export type TableOrigin =
  | { kind: 'page'; side: 'left' | 'right'; x: number; y: number }
  | { kind: 'spread' | 'cover' | 'sheet'; x: number; y: number };

export interface SideTableItem {
  id: string;
  /** What it is ("2 photos and text") and where it came from ("Page 5"). */
  label: string;
  from: string;
  /** The elements, positioned relative to the top-left of their bounding box. */
  elements: Element[];
  w: number;
  h: number;
  origin: TableOrigin;
  addedAt: string;
}

const NAMES: Record<Element['type'], [string, string]> = { image: ['photo', 'photos'], text: ['text', 'texts'], shape: ['shape', 'shapes'], calendar: ['calendar', 'calendars'] };

/** "Photo", "3 photos", "2 photos and text". */
export function describeElements(els: Element[]): string {
  const counts = new Map<Element['type'], number>();
  for (const e of els) counts.set(e.type, (counts.get(e.type) ?? 0) + 1);
  const parts = [...counts].map(([t, n]) => (n === 1 ? NAMES[t][0] : `${n} ${NAMES[t][1]}`));
  const s = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0] ?? 'Nothing';
  return s[0].toUpperCase() + s.slice(1);
}

/**
 * Put elements on the side table, newest first. `move` takes them off the page (locked ones stay
 * where they are); otherwise they are copied. Grouped elements go together.
 */
export function putOnTable(doc: BookDocument, surfaceId: string, ids: string[], opts: { move: boolean }): { doc: BookDocument; itemId: string } {
  const found = findSurface(doc, surfaceId);
  if (!found) throw new CommandError('Page not found');
  const { surface, index } = found;
  const all = expandGroups(surface.elements, ids);
  const chosen = surface.elements.filter((e) => all.includes(e.id) && (!opts.move || !e.locked));
  if (!chosen.length) throw new CommandError(opts.move ? 'Locked items stay where they are. Unlock them to move them.' : 'Nothing to put on the side table');
  const box = unionBounds(chosen);
  const g = surfaceGeometry(doc, index);
  let origin: TableOrigin;
  let from: string;
  if (g.kind === 'spread') {
    // On one page unless it crosses the fold (running into the bleed on the outer edges is fine).
    const fold = doc.settings.trimWidthMm;
    const page = box.x + box.w <= fold + 1 ? g.panels[0] : box.x >= fold - 1 ? g.panels[1] : undefined;
    if (page && (page.id === 'left' || page.id === 'right')) {
      origin = { kind: 'page', side: page.id, x: box.x - page.x, y: box.y };
      from = page.label;
    } else {
      origin = { kind: 'spread', x: box.x, y: box.y };
      const [l, r] = g.panels.map((p) => p.label.match(/^Page (\d+)$/)?.[1]);
      from = l && r ? `Pages ${l}–${r}` : 'Across a spread';
    }
  } else {
    origin = { kind: g.kind === 'cover' ? 'cover' : 'sheet', x: box.x, y: box.y };
    from = g.kind === 'cover' ? 'Cover' : 'Poster';
  }
  const item: SideTableItem = {
    id: newId(),
    label: describeElements(chosen),
    from,
    // A plain copy (not a draft), placed relative to its box; locks and pins don't travel.
    elements: chosen.map((e) => {
      const c = JSON.parse(JSON.stringify(e)) as Element;
      c.xMm -= box.x;
      c.yMm -= box.y;
      c.locked = false;
      if (c.type === 'image') delete c.pinned;
      return c;
    }),
    w: box.w,
    h: box.h,
    origin,
    addedAt: new Date().toISOString(),
  };
  const taken = new Set(chosen.map((e) => e.id));
  const next = produce(doc, (d) => {
    d.sideTable = [item as Draft<SideTableItem>, ...(d.sideTable ?? [])];
    if (opts.move) {
      const s = index === COVER_INDEX ? d.cover! : d.spreads[index];
      s.elements = s.elements.filter((e) => !taken.has(e.id));
    }
  });
  return { doc: next, itemId: item.id };
}

/**
 * Put an item on a page. With `at` (a point on the surface, mm) it is centred there; otherwise it
 * goes where it was on its own page: the same spot on the same side of this spread. It stays on
 * the page's surface. `keep` leaves it on the table too (for pasting copies).
 */
export function placeFromTable(doc: BookDocument, itemId: string, surfaceId: string, opts: { at?: { x: number; y: number }; side?: 'left' | 'right'; keep?: boolean } = {}): { doc: BookDocument; newIds: string[] } {
  const item = doc.sideTable?.find((x) => x.id === itemId);
  if (!item) throw new CommandError('That is no longer on the side table');
  const found = findSurface(doc, surfaceId);
  if (!found) throw new CommandError('Page not found');
  const { surface, index } = found;
  if (surface.locked) throw new CommandError(`This ${index === COVER_INDEX ? 'cover' : 'spread'} is locked. Unlock it to add to it.`);
  const g = surfaceGeometry(doc, index);
  const o = item.origin;
  let x: number;
  let y: number;
  if (opts.at) {
    x = opts.at.x - item.w / 2;
    y = opts.at.y - item.h / 2;
  } else if (g.kind === 'spread' && o.kind === 'page') {
    const page = g.panels.find((p) => p.id === (opts.side ?? o.side))!;
    x = page.x + o.x;
    y = o.y;
  } else if (g.kind === 'spread' && o.kind === 'spread') {
    x = o.x;
    y = o.y;
  } else if ((g.kind === 'cover' && o.kind === 'cover') || (g.kind === 'poster' && o.kind === 'sheet')) {
    x = o.x;
    y = o.y;
  } else {
    // From a page to the cover or the other way: the middle of the right-hand (front) part.
    const panel = g.kind === 'spread' ? g.panels.find((p) => p.id === (opts.side ?? 'right'))! : g.panels.find((p) => p.id === 'front') ?? g.panels[0];
    x = panel.x + (panel.w - item.w) / 2;
    y = (g.height - item.h) / 2;
  }
  // Keep it on the surface (as far as it fits).
  x = Math.min(Math.max(x, -g.bleed), Math.max(-g.bleed, g.width + g.bleed - item.w));
  y = Math.min(Math.max(y, -g.bleed), Math.max(-g.bleed, g.height + g.bleed - item.h));
  const groups = new Map<string, string>();
  const newIds: string[] = [];
  const copies = item.elements.map((e) => {
    const c = JSON.parse(JSON.stringify(e)) as Element;
    c.id = newId();
    c.xMm += x;
    c.yMm += y;
    if (c.groupId) {
      if (!groups.has(c.groupId)) groups.set(c.groupId, newId());
      c.groupId = groups.get(c.groupId);
    }
    newIds.push(c.id);
    return c;
  });
  const next = produce(doc, (d) => {
    const s = index === COVER_INDEX ? d.cover! : d.spreads[index];
    s.elements.push(...(copies as Draft<Element>[]));
    if (!opts.keep) d.sideTable = (d.sideTable ?? []).filter((x) => x.id !== itemId);
  });
  return { doc: next, newIds };
}

/** Take an item off the side table for good (it is gone unless undone). */
export function removeFromTable(doc: BookDocument, itemId: string): BookDocument {
  return produce(doc, (d) => {
    d.sideTable = (d.sideTable ?? []).filter((x) => x.id !== itemId);
  });
}

/** Photos waiting on the side table: kept in the library like photos on pages. */
export function photosOnTable(doc: BookDocument): string[] {
  return (doc.sideTable ?? []).flatMap((it) => it.elements.flatMap((e) => (e.type === 'image' && e.assetId ? [e.assetId] : [])));
}
