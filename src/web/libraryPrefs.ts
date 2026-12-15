import { useSyncExternalStore } from 'react';

// How the library panel looks on this computer: its width and how big the photos are. Remembered in
// localStorage, never in a book (they are about the screen, not the project).

export type TileSize = 's' | 'm' | 'l';
export interface LibraryPrefs { width: number; tile: TileSize }

export const LIBRARY_WIDTH = { min: 200, max: 560, normal: 232 } as const;
const KEY = 'photobook.library';
/** Roughly how wide each photo should be, per size. */
const TILE_TARGET: Record<TileSize, number> = { s: 76, m: 104, l: 170 };

function read(): LibraryPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<LibraryPrefs>;
    const width = typeof raw.width === 'number' ? clampWidth(raw.width) : LIBRARY_WIDTH.normal;
    const tile = raw.tile === 's' || raw.tile === 'l' ? raw.tile : 'm';
    return { width, tile };
  } catch {
    return { width: LIBRARY_WIDTH.normal, tile: 'm' };
  }
}

export const clampWidth = (w: number) => Math.round(Math.max(LIBRARY_WIDTH.min, Math.min(LIBRARY_WIDTH.max, w)));

let prefs = read();
const listeners = new Set<() => void>();

export function setLibraryPrefs(patch: Partial<LibraryPrefs>) {
  prefs = { ...prefs, ...patch, ...(patch.width !== undefined ? { width: clampWidth(patch.width) } : {}) };
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // Private mode or full storage: the setting still applies for this session.
  }
  listeners.forEach((l) => l());
}

export function useLibraryPrefs(): LibraryPrefs {
  return useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, () => prefs);
}

/** Photos per row for a panel this wide: at least one, at most six. */
export function tileColumns(p: LibraryPrefs): number {
  const inner = p.width - 24; // the grid's side padding
  return Math.max(1, Math.min(6, Math.round(inner / TILE_TARGET[p.tile])));
}
