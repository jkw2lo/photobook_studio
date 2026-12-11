import { create } from 'zustand';
import { DEFAULT_PAGE_GUIDES, type PageGuides } from '../core';

// How the canvas is shown — rulers, guides, snapping. Yours rather than the book's, so it is kept
// in this browser and the same in every project.

export type RulerUnit = 'mm' | 'cm' | 'in';
export const UNIT_MM: Record<RulerUnit, number> = { mm: 1, cm: 10, in: 25.4 };

export interface ViewPrefs {
  rulers: boolean;
  unit: RulerUnit;
  snap: boolean;
  lockGuides: boolean;
  /** New guides go on every spread instead of the one in view. */
  everySpread: boolean;
  pageGuides: PageGuides;
}

const KEY = 'photobook:view';
const DEFAULTS: ViewPrefs = { rulers: true, unit: 'mm', snap: true, lockGuides: false, everySpread: false, pageGuides: DEFAULT_PAGE_GUIDES };

function load(): ViewPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<ViewPrefs>;
    return {
      ...DEFAULTS,
      ...raw,
      unit: raw.unit && raw.unit in UNIT_MM ? raw.unit : DEFAULTS.unit,
      pageGuides: { ...DEFAULT_PAGE_GUIDES, ...raw.pageGuides },
    };
  } catch {
    return DEFAULTS;
  }
}

export const useView = create<ViewPrefs & { set(patch: Partial<ViewPrefs>): void }>((set, get) => ({
  ...load(),
  set(patch) {
    set(patch);
    try {
      const { set: _set, ...prefs } = get();
      localStorage.setItem(KEY, JSON.stringify(prefs));
    } catch {
      // storage unavailable: the choice lasts until the page is closed
    }
  },
}));

/** A length in the ruler's unit, e.g. "8.5 in". */
export const inUnit = (mm: number, unit: RulerUnit) => `${(mm / UNIT_MM[unit]).toFixed(unit === 'mm' ? 1 : 2).replace(/\.?0+$/, '')} ${unit}`;
