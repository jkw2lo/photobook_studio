import type { BookDocument, BookStyle, Element } from './model';
import { updateStyle } from './commands';
import { gradeFromPreset } from './grade';
import { DEFAULT_ACCENT } from './styles';
import { EDITION_THEMES } from './editions';
import { accentColor, applyTypePack, mixColor } from './typography';

// Themes: a book's colours, type and photo tint, independent of how its pages are arranged. A theme
// goes on (or comes off) in place: every page keeps its photos, layout and words.

export interface BookTheme {
  id: string;
  name: string;
  background: string;
  textColor: string;
  accent: string;
  /** More accents, for designs that use several. */
  accents?: string[];
  typePack: string;
  /** Colour grade for the photos (a grade preset id). */
  grade?: string;
}

export const BOOK_THEMES: BookTheme[] = [
  { id: 'white', name: 'Paper white', background: '#ffffff', textColor: '#2b2b2b', accent: DEFAULT_ACCENT, typePack: 'modern' },
  { id: 'gallery', name: 'Gallery', background: '#ffffff', textColor: '#222222', accent: '#8a8a8a', typePack: 'gallery' },
  { id: 'bookish', name: 'Bookish', background: '#fbfaf7', textColor: '#1d1d1b', accent: '#8c6d46', typePack: 'classic' },
  { id: 'ivory', name: 'Ivory', background: '#fbf8f3', textColor: '#4a3f35', accent: '#b08968', typePack: 'romantic', grade: 'bright' },
  { id: 'blush', name: 'Blush', background: '#fbeeee', textColor: '#5b3a42', accent: '#c97b84', typePack: 'romantic', grade: 'bright' },
  { id: 'linen', name: 'Linen journal', background: '#f6efe2', textColor: '#3b3024', accent: '#c0574f', typePack: 'journal', grade: 'warm' },
  { id: 'parchment', name: 'Parchment', background: '#f2efe8', textColor: '#2e2a24', accent: '#6b705c', typePack: 'documentary', grade: 'vintage' },
  { id: 'kraft', name: 'Kraft paper', background: '#dcc8a8', textColor: '#3a2c1c', accent: '#a63d2f', typePack: 'scrapbook' },
  { id: 'terracotta', name: 'Terracotta', background: '#f3e1d3', textColor: '#5a2e1f', accent: '#c4633f', typePack: 'retro', grade: 'warm' },
  { id: 'sunny', name: 'Sunny', background: '#fff4d6', textColor: '#40310f', accent: '#e08e2b', typePack: 'retro' },
  { id: 'sage', name: 'Sage', background: '#e9eee4', textColor: '#2f3d32', accent: '#6f8f72', typePack: 'classic' },
  { id: 'sky', name: 'Nursery blue', background: '#f3f6f9', textColor: '#34495e', accent: '#7fa7c9', typePack: 'retro' },
  { id: 'coastal', name: 'Coastal', background: '#e6f0f4', textColor: '#1f3b4d', accent: '#3d87a8', typePack: 'gallery' },
  { id: 'shore', name: 'Shore', background: '#f8f6f1', textColor: '#16323f', accent: '#1c6e8c', typePack: 'voyage' },
  { id: 'plaster', name: 'Plaster & clay', background: '#f8f3ec', textColor: '#3b241a', accent: '#b5573a', typePack: 'atelier' },
  { id: 'herbarium', name: 'Herbarium', background: '#f4f3ec', textColor: '#26332a', accent: '#6f8a62', typePack: 'classic' },
  { id: 'nursery', name: 'Keepsake', background: '#fdfbf7', textColor: '#35454f', accent: '#a9c3cf', typePack: 'nursery' },
  { id: 'studio', name: 'Studio', background: '#eeebe6', textColor: '#1f1f1f', accent: '#e0532f', typePack: 'archive' },
  { id: 'noir', name: 'Noir', background: '#101114', textColor: '#f2eadb', accent: '#c6a15b', typePack: 'couture' },
  { id: 'swiss', name: 'Swiss red', background: '#ffffff', textColor: '#0d0d0d', accent: '#e5231b', accents: ['#0d0d0e', '#e9e9e6'], typePack: 'swiss' },
  { id: 'tabloid', name: 'Tabloid', background: '#ffe100', textColor: '#0a0a0a', accent: '#ff3d2e', accents: ['#0a0a0b', '#ffffff'], typePack: 'tabloid' },
  { id: 'riviera', name: 'Riviera', background: '#fff3df', textColor: '#3a1230', accent: '#f2542d', accents: ['#0e6ba8', '#f4a6b7'], typePack: 'riviera' },
  { id: 'cinema', name: 'Cinema', background: '#0b0b0c', textColor: '#f3f0e8', accent: '#f6c945', accents: ['#1c1c20', '#b3372a'], typePack: 'cinema' },
  { id: 'tokyo', name: 'Washi', background: '#f3f0e8', textColor: '#1c1b19', accent: '#c53d2c', accents: ['#24375a', '#e4ded0'], typePack: 'tokyo' },
  { id: 'xxl', name: 'Volt', background: '#101011', textColor: '#f6f6f1', accent: '#d7ff3e', accents: ['#f6f6f2', '#5b5bff'], typePack: 'xxl' },
  { id: 'modular', name: 'Bauhaus', background: '#f3ead9', textColor: '#1a1a1a', accent: '#e2402a', accents: ['#1f4ea1', '#f3b61f'], typePack: 'modular' },
  { id: 'catalogue', name: 'Museum', background: '#f6f4ee', textColor: '#232220', accent: '#c8442b', accents: ['#e3dfd3', '#8f8a7d'], typePack: 'catalogue' },
  { id: 'oxblood', name: 'Oxblood cloth', background: '#fbf9f5', textColor: '#1c1715', accent: '#6e2a2a', typePack: 'atelier' },
  { id: 'riso', name: 'Riso print', background: '#f6efe1', textColor: '#1b2a6b', accent: '#ff5a4a', typePack: 'archive' },
  { id: 'pigment', name: 'Pigment', background: '#f7f5f0', textColor: '#20252c', accent: '#31506e', typePack: 'gallery' },
  { id: 'cobalt', name: 'Cobalt', background: '#fbfaf5', textColor: '#14213d', accent: '#2f5bea', typePack: 'magazine' },
  { id: 'mono', name: 'Black & white', background: '#ffffff', textColor: '#111111', accent: '#111111', typePack: 'editorial', grade: 'bw' },
  { id: 'midnight', name: 'Midnight', background: '#151515', textColor: '#f2f2f2', accent: '#e9c46a', typePack: 'magazine', grade: 'film' },
  { id: 'navy', name: 'Navy & gold', background: '#16233d', textColor: '#f4ecd8', accent: '#d4a94e', typePack: 'editorial' },
  { id: 'forest', name: 'Forest', background: '#1f2e26', textColor: '#efeadb', accent: '#c8a564', typePack: 'classic' },
  { id: 'plum', name: 'Plum', background: '#2e1f2e', textColor: '#f3e6ea', accent: '#d98fa6', typePack: 'romantic' },
  // Editions (validated in the Design Lab; see src/core/editions.ts)
  ...EDITION_THEMES,
];

export function bookTheme(id: string | undefined): BookTheme | undefined {
  return BOOK_THEMES.find((t) => t.id === id);
}

/** The colours pages and covers draw their shapes in. */
const palette = (s: BookStyle) => [s.background, s.textColor, s.accentColor ?? DEFAULT_ACCENT, mixColor(s.textColor, s.background, 0.55), accentColor(s, 2), accentColor(s, 3)];

/**
 * Put a theme on: type, paper, ink and accent colours, and (with `tint`) its colour grade. Shapes
 * and calendars drawn in the old colours follow; anything coloured by hand stays. A grade that did
 * not come from a theme stays too.
 */
export function applyTheme(doc: BookDocument, themeId: string, tint = true): BookDocument {
  const t = bookTheme(themeId);
  if (!t) throw new Error(`Unknown theme “${themeId}”`);
  const before = palette(doc.style);
  const oldGrade = bookTheme(doc.style.themeId)?.grade;
  let next = applyTypePack(doc, t.typePack);
  next = updateStyle(next, { background: t.background, textColor: t.textColor, accentColor: t.accent, accents: t.accents, themeId: t.id });
  const after = palette(next.style);
  const swap = (c: string) => {
    const i = before.indexOf(c);
    return i < 0 ? c : after[i];
  };
  const recolor = (e: Element): Element =>
    e.type === 'shape' ? { ...e, fill: swap(e.fill), ...(e.strokeColor ? { strokeColor: swap(e.strokeColor) } : {}) }
      : e.type === 'calendar' ? { ...e, color: swap(e.color), accent: swap(e.accent) } : e;
  // Page and cover backgrounds in the old theme's colours follow too (a colour cover, a colour page).
  const ground = <T extends { background?: string }>(x: T): T => (x.background ? { ...x, background: swap(x.background) } : x);
  next = {
    ...next,
    spreads: next.spreads.map((s) => ground({ ...s, elements: s.elements.map(recolor) })),
    ...(next.cover ? { cover: ground({ ...next.cover, elements: next.cover.elements.map(recolor) }) } : {}),
  };
  if (tint && t.grade) return { ...next, grade: gradeFromPreset(t.grade) };
  return oldGrade && doc.grade?.preset === oldGrade ? { ...next, grade: undefined } : next;
}
