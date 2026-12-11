import { produce } from 'immer';
import type { BookDocument, Guide, Rect } from './model';
import { pageContentRect } from './book';
import { newId } from './random';
import { COVER_INDEX, findSurface, type SurfaceGeometry } from './surface';

// Guides: lines to line things up with. Some are the user's own (saved with the document, on one
// spread or all of them); others divide every page the same way (thirds, columns, a grid). None
// of them print.

export type PageGuideKind = 'none' | 'centre' | 'thirds' | 'golden' | 'columns' | 'grid';

/** How pages are divided. Columns and rows sit inside the page's margins. */
export interface PageGuides {
  kind: PageGuideKind;
  columns: number;
  rows: number;
  gutterMm: number;
  /** Size of a grid square. */
  stepMm: number;
}

export const PAGE_GUIDES: { id: PageGuideKind; name: string }[] = [
  { id: 'none', name: 'None' },
  { id: 'centre', name: 'Centre' },
  { id: 'thirds', name: 'Thirds' },
  { id: 'golden', name: 'Golden' },
  { id: 'columns', name: 'Columns' },
  { id: 'grid', name: 'Grid' },
];

export const DEFAULT_PAGE_GUIDES: PageGuides = { kind: 'none', columns: 3, rows: 1, gutterMm: 5, stepMm: 10 };

/** A line across one page: at x (or y) = `at`, running from `from` to `to` the other way. */
export interface PageLine {
  axis: 'x' | 'y';
  at: number;
  from: number;
  to: number;
}

/** Cells along a length: n of them with gaps between, as pairs of edges. */
function cells(start: number, length: number, n: number, gap: number): number[] {
  const size = (length - gap * (n - 1)) / n;
  if (size <= 0) return [start, start + length];
  return Array.from({ length: n }, (_, i) => [start + i * (size + gap), start + i * (size + gap) + size]).flat();
}

/** The lines dividing each page (or cover panel, or the poster's sheet). */
export function pageGuideLines(doc: Pick<BookDocument, 'settings' | 'style'>, g: SurfaceGeometry, spec: PageGuides): PageLine[] {
  if (spec.kind === 'none') return [];
  const out: PageLine[] = [];
  const pages = g.panels.filter((p) => p.printable && p.id !== 'spine');
  for (const p of pages) {
    const page: Rect = { x: p.x, y: 0, w: p.w, h: g.height };
    const x = (at: number, r: Rect = page) => out.push({ axis: 'x', at, from: r.y, to: r.y + r.h });
    const y = (at: number, r: Rect = page) => out.push({ axis: 'y', at, from: r.x, to: r.x + r.w });
    if (spec.kind === 'grid') {
      const step = Math.max(2, spec.stepMm);
      for (let d = step; d < page.w - 0.01; d += step) x(page.x + d);
      for (let d = step; d < page.h - 0.01; d += step) y(d);
      continue;
    }
    if (spec.kind === 'columns') {
      const box = p.id === 'left' || p.id === 'right' ? pageContentRect(p.id, doc.settings, doc.style) : g.safeRects.find((r) => r.x >= p.x - 0.01 && r.x < p.x + p.w) ?? page;
      for (const at of new Set(cells(box.x, box.w, Math.max(1, Math.round(spec.columns)), spec.gutterMm))) x(at, box);
      for (const at of new Set(cells(box.y, box.h, Math.max(1, Math.round(spec.rows)), spec.gutterMm))) y(at, box);
      continue;
    }
    const at = spec.kind === 'centre' ? [0.5] : spec.kind === 'thirds' ? [1 / 3, 2 / 3] : [0.382, 0.618];
    for (const f of at) {
      x(page.x + page.w * f);
      y(page.h * f);
    }
  }
  return out;
}

// ---- your own guides -----------------------------------------------------------------------------

/** Guides on one spread: its own, and those on every spread. The cover is a different shape, so it only has its own. */
export function guidesOn(doc: BookDocument, index: number): (Guide & { everywhere: boolean })[] {
  const surface = index === COVER_INDEX ? doc.cover : doc.spreads[index];
  const shared = index === COVER_INDEX ? [] : (doc.guides ?? []);
  return [...shared.map((g) => ({ ...g, everywhere: true })), ...(surface?.guides ?? []).map((g) => ({ ...g, everywhere: false }))];
}

/** Change a list of guides: one surface's, or (surfaceId null) the ones on every spread. */
function editGuides(doc: BookDocument, surfaceId: string | null, fn: (list: Guide[]) => Guide[]): BookDocument {
  return produce(doc, (d) => {
    const owner = surfaceId === null ? d : d.cover?.id === surfaceId ? d.cover : d.spreads.find((s) => s.id === surfaceId);
    if (!owner) return;
    const next = fn(owner.guides ?? []);
    if (next.length) owner.guides = next;
    else delete owner.guides;
  });
}

const tidy = (mm: number) => Math.round(mm * 100) / 100;

export function addGuide(doc: BookDocument, surfaceId: string | null, axis: 'x' | 'y', mm: number): { doc: BookDocument; newId: string } {
  const id = newId();
  return { doc: editGuides(doc, surfaceId, (l) => [...l, { id, axis, mm: tidy(mm) }]), newId: id };
}

export function moveGuide(doc: BookDocument, surfaceId: string | null, id: string, mm: number): BookDocument {
  return editGuides(doc, surfaceId, (l) => l.map((g) => (g.id === id ? { ...g, mm: tidy(mm) } : g)));
}

export function removeGuide(doc: BookDocument, surfaceId: string | null, id: string): BookDocument {
  return editGuides(doc, surfaceId, (l) => l.filter((g) => g.id !== id));
}

/** Remove every guide of one's own, on one spread (and those shown on it) or in the whole document. */
export function clearGuides(doc: BookDocument, surfaceId?: string): BookDocument {
  return produce(doc, (d) => {
    for (const s of d.cover ? [d.cover, ...d.spreads] : d.spreads) if (!surfaceId || s.id === surfaceId) delete s.guides;
    if (!surfaceId) delete d.guides;
  });
}

/** Move a guide between "this spread" and "every spread". */
export function shareGuide(doc: BookDocument, surfaceId: string, id: string, everywhere: boolean): BookDocument {
  const from = everywhere ? surfaceId : null;
  const list = everywhere ? findSurface(doc, surfaceId)?.surface.guides : doc.guides;
  const g = list?.find((x) => x.id === id);
  if (!g) return doc;
  return editGuides(removeGuide(doc, from, id), everywhere ? null : surfaceId, (l) => [...l, g]);
}
