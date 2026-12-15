import type { Arrangement } from './arrangements';
import type { BookTemplate } from './bookTemplates';
import type { TextRole, TextStyle } from './model';
import type { LayoutTemplate, SlotDef } from './templates';
import type { BookTheme } from './themes';
import type { TypePack } from './typography';

// Editions: the six book designs validated in the Design Lab (design-lab/, docs/DESIGN_LAB.md),
// expressed in the app's own parts: a type pack, a theme, layout templates, an arrangement and a book
// template each. Their reference renders, and the reasons behind every choice, live in the lab.
//
// How the lab maps onto the app:
//   identity tokens (paper, ink, accent, type roles, margins)  → theme + type pack + arrangement.style
//   identity behaviour (bleed / butt / step / colour / mat)     → which layout shapes `layoutsFor` makes
//   archetypes (opener, trio, hero, diptych, sequence, …)       → spread layouts, one set per edition
//   the sample book's rhythm                                    → the arrangement's spread order
//
// Lab devices the static slot model keeps: frames in the photo's own shape (fit: 'photo'), feet and
// tops shared across the gutter (frames anchored to a common line), bleeds and gutter-butted frames
// (`to` edges), colour and dark pages (panels), vertical labels. What it cannot do yet is resize
// frames from the photos (matched heights, balanced rows); the planner instead picks, from each
// edition's set, the layout whose frames suit the photos' shapes best.

// ---------- type: lab sizes are for a 240 mm page; the app's are for an 8 in page ----------

const K = 0.85;
const t = (family: string, weight: number, labPt: number, extra: Partial<TextStyle> = {}): TextStyle => ({
  family, weight, sizePt: +(labPt * K).toFixed(1), lineHeight: 1.3, letterSpacingEm: 0, uppercase: false, tone: 'text', ...extra,
});
const caps = (ls: number): Partial<TextStyle> => ({ uppercase: true, letterSpacingEm: ls });

export const EDITION_TYPE_PACKS: TypePack[] = [
  {
    id: 'ed-travel', name: 'Editorial Travel', description: 'Cormorant Garamond display with small tracked Inter labels: a contemporary travel magazine.',
    roles: {
      title: t('Cormorant Garamond', 300, 64, { lineHeight: 0.95, letterSpacingEm: -0.01 }),
      subtitle: t('Cormorant Garamond', 400, 15, { lineHeight: 1.22 }),
      heading: t('Cormorant Garamond', 400, 26, { lineHeight: 1.1 }),
      body: t('Cormorant Garamond', 500, 10.5, { lineHeight: 1.42 }),
      caption: t('Inter', 400, 6.6, { lineHeight: 1.5 }),
      quote: t('Cormorant Garamond', 400, 20, { lineHeight: 1.2 }),
      label: t('Inter', 500, 5.8, caps(0.16)),
    },
  },
  {
    id: 'ed-quiet', name: 'Japanese Quiet', description: 'Shippori Mincho, small and widely spaced, with fine IBM Plex labels.',
    roles: {
      title: t('Shippori Mincho', 400, 28, { lineHeight: 1.5, letterSpacingEm: 0.14 }),
      subtitle: t('Shippori Mincho', 400, 9, { lineHeight: 1.9, letterSpacingEm: 0.06 }),
      heading: t('Shippori Mincho', 400, 24, { lineHeight: 1.5, letterSpacingEm: 0.12 }),
      body: t('Shippori Mincho', 400, 8.4, { lineHeight: 2 }),
      caption: t('IBM Plex Sans', 300, 6, { lineHeight: 1.7, letterSpacingEm: 0.04, tone: 'muted' }),
      quote: t('Shippori Mincho', 400, 13, { lineHeight: 1.8 }),
      label: t('IBM Plex Sans', 400, 5.4, { ...caps(0.14), tone: 'muted' }),
    },
  },
  {
    id: 'ed-monograph', name: 'Fine Art Monograph', description: 'Spectral throughout: letterspaced small capitals and light italic captions.',
    roles: {
      title: t('Spectral', 300, 18, { lineHeight: 1.4, ...caps(0.22) }),
      subtitle: t('Spectral', 300, 9.5, { lineHeight: 1.5 }),
      heading: t('Spectral', 300, 13, { lineHeight: 1.4, ...caps(0.2) }),
      body: t('Spectral', 300, 8.8, { lineHeight: 1.6 }),
      caption: t('Spectral', 300, 7.2, { lineHeight: 1.45, tone: 'muted' }),
      quote: t('Spectral', 300, 15, { lineHeight: 1.4 }),
      label: t('Spectral', 400, 6.2, caps(0.16)),
    },
  },
  {
    id: 'ed-grandtour', name: 'Grand Tour', description: 'Bodoni Moda as large as a hand, with wide-tracked Montserrat labels.',
    roles: {
      title: t('Bodoni Moda', 400, 110, { lineHeight: 0.88, letterSpacingEm: -0.02 }),
      subtitle: t('Bodoni Moda', 400, 18, { lineHeight: 1.2 }),
      heading: t('Bodoni Moda', 400, 48, { lineHeight: 0.95, letterSpacingEm: -0.01 }),
      body: t('Bodoni Moda', 400, 10, { lineHeight: 1.5 }),
      caption: t('Montserrat', 400, 5.8, { lineHeight: 1.6 }),
      quote: t('Bodoni Moda', 400, 22, { lineHeight: 1.2 }),
      label: t('Montserrat', 500, 5.4, caps(0.26)),
    },
  },
  {
    id: 'ed-atelier', name: 'Atelier', description: 'Thin, wide-tracked Montserrat capitals and very large numerals.',
    roles: {
      title: t('Montserrat', 300, 44, { lineHeight: 1, ...caps(0.3) }),
      subtitle: t('Montserrat', 300, 8, { lineHeight: 1.6, ...caps(0.22) }),
      heading: t('Montserrat', 300, 26, { lineHeight: 1.05, ...caps(0.28) }),
      body: t('Montserrat', 300, 7.6, { lineHeight: 1.7 }),
      caption: t('Montserrat', 300, 5.8, { lineHeight: 1.6, letterSpacingEm: 0.06 }),
      quote: t('Montserrat', 300, 130, { lineHeight: 0.9 }), // the numerals
      label: t('Montserrat', 500, 5.2, caps(0.32)),
    },
  },
  {
    id: 'ed-heritage', name: 'Heritage Edition', description: 'EB Garamond: centred small capitals, italic captions, roman numerals.',
    roles: {
      title: t('EB Garamond', 400, 18, { lineHeight: 1.4, ...caps(0.2) }),
      subtitle: t('EB Garamond', 400, 11, { lineHeight: 1.4 }),
      heading: t('EB Garamond', 400, 15, { lineHeight: 1.4, ...caps(0.18) }),
      body: t('EB Garamond', 400, 9.5, { lineHeight: 1.55 }),
      caption: t('EB Garamond', 400, 7.8, { lineHeight: 1.4, tone: 'muted' }),
      quote: t('EB Garamond', 400, 22, { lineHeight: 1.3 }),
      label: t('EB Garamond', 500, 6.6, caps(0.16)),
    },
  },
];

export const EDITION_THEMES: BookTheme[] = [
  { id: 'ed-travel', name: 'Warm ivory', background: '#f6f3ed', textColor: '#252525', accent: '#7b5549', typePack: 'ed-travel' },
  { id: 'ed-quiet', name: 'Paper and stone', background: '#f8f7f3', textColor: '#2a2a28', accent: '#c9c5bc', typePack: 'ed-quiet' },
  { id: 'ed-monograph', name: 'Gallery white', background: '#ffffff', textColor: '#232323', accent: '#7a7875', typePack: 'ed-monograph' },
  { id: 'ed-grandtour', name: 'Lacquer', background: '#fbf8f3', textColor: '#1e1c1a', accent: '#8c2f25', typePack: 'ed-grandtour' },
  { id: 'ed-atelier', name: 'Atelier white', background: '#ffffff', textColor: '#111111', accent: '#111111', typePack: 'ed-atelier' },
  { id: 'ed-heritage', name: 'Linen stock', background: '#e9e5da', textColor: '#2b2924', accent: '#4b5549', typePack: 'ed-heritage' },
  // Three more palettes per edition, chosen to keep its character (offered in setup's colour question).
  { id: 'ed-travel-olive', name: 'Stone and olive', background: '#eeebe4', textColor: '#252525', accent: '#4b5549', typePack: 'ed-travel' },
  { id: 'ed-travel-ink', name: 'White and ink', background: '#ffffff', textColor: '#252525', accent: '#252525', typePack: 'ed-travel' },
  { id: 'ed-travel-sea', name: 'Sand and sea', background: '#f3eee4', textColor: '#252525', accent: '#2f5d73', typePack: 'ed-travel' },
  { id: 'ed-quiet-grey', name: 'Warm grey', background: '#eeece7', textColor: '#2a2a28', accent: '#bcb8af', typePack: 'ed-quiet' },
  { id: 'ed-quiet-white', name: 'White', background: '#ffffff', textColor: '#2a2a28', accent: '#d4d1ca', typePack: 'ed-quiet' },
  { id: 'ed-quiet-sumi', name: 'Sumi', background: '#262624', textColor: '#e9e6df', accent: '#55534e', typePack: 'ed-quiet' },
  { id: 'ed-monograph-warm', name: 'Warm neutral', background: '#f4f1ea', textColor: '#232323', accent: '#7a7875', typePack: 'ed-monograph' },
  { id: 'ed-monograph-bone', name: 'Bone', background: '#f1eee6', textColor: '#2b2925', accent: '#8a857b', typePack: 'ed-monograph' },
  { id: 'ed-monograph-charcoal', name: 'Charcoal', background: '#232322', textColor: '#e8e6e1', accent: '#9a978f', typePack: 'ed-monograph' },
  { id: 'ed-grandtour-ink', name: 'Ink blue', background: '#fbf8f3', textColor: '#1e1c1a', accent: '#22344f', typePack: 'ed-grandtour' },
  { id: 'ed-grandtour-jade', name: 'Jade', background: '#fbf8f3', textColor: '#1e1c1a', accent: '#2f5a4c', typePack: 'ed-grandtour' },
  { id: 'ed-grandtour-ochre', name: 'Ochre', background: '#fbf8f3', textColor: '#1e1c1a', accent: '#a7782c', typePack: 'ed-grandtour' },
  { id: 'ed-atelier-bone', name: 'Bone', background: '#f3f0ea', textColor: '#111111', accent: '#111111', typePack: 'ed-atelier' },
  { id: 'ed-atelier-concrete', name: 'Concrete', background: '#e4e2de', textColor: '#111111', accent: '#111111', typePack: 'ed-atelier' },
  { id: 'ed-atelier-black', name: 'Black', background: '#111111', textColor: '#f2f2f2', accent: '#f2f2f2', typePack: 'ed-atelier' },
  { id: 'ed-heritage-sage', name: 'Sage', background: '#dfe4d8', textColor: '#2b2924', accent: '#3f4d3c', typePack: 'ed-heritage' },
  { id: 'ed-heritage-slate', name: 'Slate', background: '#d9dde0', textColor: '#262a2e', accent: '#3b4752', typePack: 'ed-heritage' },
  { id: 'ed-heritage-blush', name: 'Blush', background: '#ecdfd8', textColor: '#2e2523', accent: '#6e3b34', typePack: 'ed-heritage' },
];

/** The colours setup offers for an edition: its own first, then the three made for it. Empty for other templates. */
export function editionPalettes(templateId: string): string[] {
  if (!EDITION_THEMES.some((t) => t.id === templateId)) return [];
  return EDITION_THEMES.filter((t) => t.id === templateId || t.id.startsWith(`${templateId}-`)).map((t) => t.id);
}

// ---------- slot helpers (fractions of a page's content box, as in templates.ts) ----------

type Edge = NonNullable<SlotDef['to']>[number];
type Page = 'left' | 'right';
const photo = (page: Page | undefined, x: number, y: number, w: number, h: number, extra: Partial<SlotDef> = {}): SlotDef =>
  ({ kind: 'image', box: 'content', x, y, w, h, flush: true, ...(page ? { page } : {}), ...extra });
/** A frame in the photo's own shape, as large as fits the box, pinned to `anchor` (so feet and tops line up). */
const own = (page: Page | undefined, x: number, y: number, w: number, h: number, anchor: [number, number], extra: Partial<SlotDef> = {}) =>
  photo(page, x, y, w, h, { fit: 'photo', anchor, ...extra });
const bleedTo = (page: Page | undefined, x: number, y: number, w: number, h: number, to: Edge[], extra: Partial<SlotDef> = {}) => photo(page, x, y, w, h, { to, ...extra });
const wholePage = (page: Page): SlotDef => bleedTo(page, 0, 0, 1, 1, ['top', 'bottom', 'outer', 'inner']);
const words = (page: Page | undefined, key: string, role: TextRole, x: number, y: number, w: number, h: number, prompt: string | string[], extra: Partial<SlotDef> = {}): SlotDef =>
  ({ kind: 'text', role, key, prompt, box: 'content', x, y, w, h, align: 'left', keepAlign: true, flush: true, ...(page ? { page } : {}), ...extra });
/** The book's own words (its title, subtitle): no key, so the app fills them in from the book. */
const own_words = (role: TextRole, x: number, y: number, w: number, h: number, _prompt: string, extra: Partial<SlotDef> = {}): SlotDef =>
  ({ kind: 'text', role, box: 'content', x, y, w, h, align: 'left', keepAlign: true, flush: true, ...extra });
const note = (page: Page | undefined, x: number, y: number, w: number, h = 0.08, extra: Partial<SlotDef> = {}) =>
  ({ kind: 'text', role: 'caption', box: 'content', x, y, w, h, align: 'left', keepAlign: true, flush: true, prompt: 'Add a caption', ...(page ? { page } : {}), ...extra }) as SlotDef;
const colourPage = (page: Page, fill: NonNullable<SlotDef['fill']>): SlotDef =>
  ({ kind: 'panel', box: 'content', fill, x: 0, y: 0, w: 1, h: 1, page, to: ['top', 'bottom', 'outer', 'inner'] });

const PLACES = ['The Wall', 'The City', 'The Coast', 'The Old Town', 'The Mountains', 'The Parks'];
const KICKERS = ['One · Place, date', 'Two · Place, date', 'Three · Place, date'];
const NUMERALS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const STANDFIRST = 'A line or two to set the scene: where you were, and what the day was like.';

// ---------- the editions' behaviour (see design-lab/data/identities.js) ----------

type Look = 'bleed' | 'quiet' | 'plate' | 'colour' | 'butt' | 'mat';

interface EditionDef {
  id: string;
  look: Look;
  name: string;
  description: string;
  cover: string;
  margins: { outer: number; inner: number; top: number; bottom: number; gap: number };
  /** Heritage: the white mat around photos (style.imageBorder). */
  mat?: { mm: number; color: string };
}

const DEFS: EditionDef[] = [
  { id: 'ed-travel', look: 'bleed', name: 'Editorial Travel', cover: 'cover-horizon', margins: { outer: 20, inner: 18, top: 20, bottom: 26, gap: 4 },
    description: 'A contemporary travel magazine: bled photos, confident serif titles, numbered captions, generous but purposeful space.' },
  { id: 'ed-quiet', look: 'quiet', name: 'Japanese Quiet', cover: 'ct-obi', margins: { outer: 28, inner: 24, top: 30, bottom: 36, gap: 6 },
    description: 'Precise and spacious: photos stepped about the gutter, stone pages, titles set vertically.' },
  { id: 'ed-monograph', look: 'plate', name: 'Fine Art Monograph', cover: 'cover-framed', margins: { outer: 32, inner: 28, top: 32, bottom: 46, gap: 8 },
    description: 'A museum photography book: plates on white, one idea per spread, everything standing on one line.' },
  { id: 'ed-grandtour', look: 'colour', name: 'Grand Tour', cover: 'ct-title', margins: { outer: 16, inner: 16, top: 16, bottom: 22, gap: 3 },
    description: 'The luxury travel coffee-table book: photos edge to edge, a Didone title as big as a hand, one book colour.' },
  { id: 'ed-atelier', look: 'butt', name: 'Atelier', cover: 'ct-monogram', margins: { outer: 18, inner: 14, top: 18, bottom: 24, gap: 0 },
    description: 'A fashion-house monograph: photos butted to the gutter and the head of the page, thin capitals, huge numerals.' },
  { id: 'ed-heritage', look: 'mat', name: 'Heritage Edition', cover: 'ct-quarter', margins: { outer: 30, inner: 26, top: 30, bottom: 42, gap: 12 },
    description: 'A collector’s edition on linen stock: every photo tipped in on a white mat, centred classical type.', mat: { mm: 4.5, color: '#fbfaf6' } },
];

/** Every layout one edition uses. Ids are `<edition>-<archetype>`. */
function layoutsFor(e: EditionDef): LayoutTemplate[] {
  const id = (s: string) => `${e.id}-${s}`;
  const L: Page = 'left', R: Page = 'right';
  const { look } = e;
  const bleedy = look === 'bleed' || look === 'colour';
  const spread = (key: string, name: string, imageCount: number, slots: SlotDef[]): LayoutTemplate => ({ id: id(key), name, scope: 'spread', imageCount, slots });
  const page = (key: string, name: string, imageCount: number, slots: SlotDef[], mirror = true): LayoutTemplate => ({ id: id(key), name, scope: 'page', imageCount, slots, mirrorOnLeft: mirror });
  const out: LayoutTemplate[] = [];

  // ---- title page (page 1, a right page)
  out.push({
    id: id('title'), name: 'Title page', scope: 'page', imageCount: 1, special: 'title',
    slots: look === 'colour' ? [colourPage(R, 'accent'), own_words('title', 0, 0.62, 1, 0.26, 'Title', { tone: 'onAccent', foot: true }), own_words('subtitle', 0, 0.9, 0.8, 0.06, 'Photographs, month year', { tone: 'onAccent', italic: true }), own(undefined, 0.3, 0, 0.7, 0.5, [1, 0])]
      : look === 'quiet' ? [own(undefined, 0, 0.1, 0.8, 0.9, [0, 1]), own_words('title', 0.86, 0, 0.14, 0.7, 'Title', { turn: 90 }), own_words('subtitle', 0.78, 0, 0.06, 0.6, 'Month year', { turn: 90 })]
      : look === 'butt' ? [bleedTo(undefined, 0, 0, 1, 0.62, ['top', 'outer', 'inner']), own_words('title', 0, 0.68, 1, 0.12, 'Title'), own_words('subtitle', 0, 0.82, 1, 0.05, 'Photographs, month year')]
      : look === 'bleed' ? [bleedTo(undefined, 0, 0, 1, 0.56, ['top', 'outer', 'inner']), words(undefined, 'kicker', 'label', 0, 0.61, 0.7, 0.03, 'Dates'), own_words('title', 0, 0.65, 1, 0.2, 'Title', { size: 1.3 }), own_words('subtitle', 0, 0.87, 0.8, 0.06, 'Photographs, month year', { italic: true })]
      : [own(undefined, 0.14, 0.06, 0.72, 0.58, [0.5, 1]), own_words('title', 0, 0.72, 1, 0.07, 'Title', { align: 'center' }), own_words('subtitle', 0, 0.8, 1, 0.05, 'Photographs, month year', { align: 'center', italic: true })],
  });

  // ---- opening on a spread (Arrangement.opening): page 1 is a half-title, pages 2–3 the title spread.
  // Page 1 is always a right-hand page facing the unprinted inside cover, so the two-page title
  // designs from the lab live on pages 2–3, the first real spread a reader sees.
  out.push({
    id: id('halftitle'), name: 'Half-title', scope: 'page', imageCount: 0, special: 'title',
    slots: look === 'quiet' ? [own_words('title', 0.86, 0, 0.1, 0.5, '', { turn: 90, size: 0.6 })]
      : look === 'colour' ? [own_words('title', 0, 0.3, 1, 0.08, '', { align: 'center', size: 0.28, tone: 'accent' })]
      : look === 'bleed' ? [own_words('title', 0, 0.3, 1, 0.08, '', { align: 'center', size: 0.4 })]
      : look === 'butt' ? [own_words('title', 0, 0, 1, 0.06, '', { size: 0.45 })]
      : [own_words('title', 0, 0.3, 1, 0.05, '', { align: 'center', size: 0.8 })],
  });
  out.push(spread('titlespread', 'Title spread', 1,
    look === 'bleed' ? [wholePage(L), words(R, 'kicker', 'label', 0, 0, 0.7, 0.03, 'Dates', { tone: 'accent' }), own_words('title', 0, 0.5, 1, 0.26, '', { page: R, foot: true, size: 1.5 }), own_words('subtitle', 0, 0.8, 0.8, 0.08, '', { page: R, italic: true })]
    : look === 'colour' ? [colourPage(L, 'accent'), words(L, 'kicker', 'label', 0, 0, 0.8, 0.03, 'Dates', { tone: 'onAccent' }), own_words('title', 0, 0.5, 1, 0.36, '', { page: L, foot: true, tone: 'onAccent', size: 1.15 }), own_words('subtitle', 0, 0.9, 0.9, 0.06, '', { page: L, tone: 'onAccent', italic: true }), wholePage(R)]
    : look === 'butt' ? [wholePage(L), own_words('title', 0, 0, 1, 0.12, '', { page: R, size: 1.2 }), own_words('subtitle', 0, 0.13, 1, 0.05, '', { page: R }), words(R, 'kicker', 'label', 0, 0.96, 1, 0.04, 'Dates')]
    : look === 'quiet' ? [colourPage(L, 'soft'), own(L, 0.2, 0, 0.8, 1, [1, 1]), own_words('title', 0.86, 0, 0.12, 0.7, '', { turn: 90, page: R, size: 1.1 }), own_words('subtitle', 0.74, 0, 0.08, 0.6, '', { turn: 90, page: R, tone: 'muted' })]
    : [own(L, 0.08, 0.06, 0.84, 0.78, [0.5, 0.5]), own_words('title', 0, 0.4, 1, 0.07, '', { align: 'center', page: R, size: 1.2 }), own_words('subtitle', 0, 0.48, 1, 0.05, '', { align: 'center', page: R, italic: true })]));

  // ---- chapter opener: one strong photo and a title
  out.push(spread('opener', 'Chapter opener', 1,
    look === 'bleed' ? [wholePage(R), words(L, 'kicker', 'label', 0, 0, 0.6, 0.03, KICKERS), words(L, 'headline', 'title', 0, 0.52, 1, 0.22, PLACES, { foot: true }), words(L, 'intro', 'subtitle', 0, 0.77, 0.66, 0.12, STANDFIRST, { italic: true })]
    : look === 'colour' ? [wholePage(L), colourPage(R, 'accent'), words(R, 'kicker', 'label', 0, 0, 0.7, 0.03, KICKERS, { tone: 'onAccent' }), words(R, 'headline', 'title', 0, 0.42, 1, 0.28, PLACES, { tone: 'onAccent', foot: true, size: 0.85 }), words(R, 'intro', 'subtitle', 0, 0.74, 0.7, 0.12, STANDFIRST, { tone: 'onAccent', italic: true })]
    : look === 'plate' ? [colourPage(L, 'ink'), wholePage(R), words(L, 'headline', 'heading', 0, 0.44, 1, 0.05, PLACES, { align: 'center', tone: 'paper' }), words(L, 'date', 'subtitle', 0, 0.5, 1, 0.04, 'Date', { align: 'center', tone: 'paper', italic: true })]
    : look === 'butt' ? [wholePage(L), words(R, 'number', 'quote', 0, 0, 0.8, 0.3, NUMERALS), words(R, 'headline', 'heading', 0, 0.78, 1, 0.08, PLACES), words(R, 'intro', 'body', 0, 0.88, 0.6, 0.1, STANDFIRST)]
    : look === 'mat' ? [own(R, 0.06, 0.04, 0.88, 0.84, [0.5, 0.5]), words(L, 'number', 'subtitle', 0, 0.38, 1, 0.05, ROMAN, { align: 'center', italic: true, size: 2 }), words(L, 'headline', 'heading', 0, 0.45, 1, 0.05, PLACES, { align: 'center' }), words(L, 'date', 'caption', 0, 0.51, 1, 0.04, 'Date', { align: 'center', italic: true })]
    : [own(R, 0.08, 0, 0.92, 1, [1, 1]), words(L, 'headline', 'heading', 0.9, 0, 0.1, 0.6, PLACES, { turn: 90 }), words(L, 'kicker', 'label', 0.82, 0, 0.06, 0.5, 'Date', { turn: 90 }), words(L, 'intro', 'body', 0, 0.84, 0.55, 0.16, STANDFIRST, { foot: true, tone: 'muted' })]));

  // ---- panorama: one wide photo carries the spread (the planner checks the fold)
  out.push(spread('panorama', 'Panorama', 1,
    look === 'bleed' ? [bleedTo(undefined, 0, 0, 1, 0.85, ['top', 'left', 'right']), note(L, 0, 0.89, 0.5)]
    : look === 'butt' ? [bleedTo(undefined, 0, 0.1, 1, 0.68, ['left', 'right']), note(L, 0, 0.82, 0.5)]
    : look === 'quiet' || look === 'mat' ? [photo(undefined, 0, 0.16, 1, 0.5, { fit: look === 'quiet' ? 2.3 : 2.5, anchor: [0.5, 0] }), note(L, 0, 0.72, 0.5)]
    : [bleedTo(undefined, 0, 0, 1, 1, ['top', 'bottom', 'left', 'right'])]));

  // ---- asymmetric trio: the view, the walk, the detail
  out.push(spread('trio', 'Asymmetric trio', 3,
    look === 'bleed' ? [wholePage(L), own(R, 0, 0, 1, 0.6, [0, 0]), own(R, 0, 0.66, 0.34, 0.34, [0, 1]), note(R, 0.66, 0.86, 0.34, 0.14, { foot: true })]
    : look === 'colour' ? [wholePage(L), bleedTo(R, 0, 0, 1, 0.6, ['top', 'outer', 'inner']), bleedTo(R, 0, 0.62, 1, 0.38, ['bottom', 'outer', 'inner'])]
    : look === 'butt' ? [bleedTo(L, 0, 0, 0.5, 0.74, ['top', 'outer']), bleedTo(L, 0.5, 0, 0.5, 0.74, ['top', 'inner']), bleedTo(R, 0, 0, 0.88, 0.74, ['top', 'inner']), words(R, 'number', 'quote', 0, 0.8, 0.4, 0.2, NUMERALS, { size: 0.4 }), note(R, 0.56, 0.8, 0.44, 0.12, { align: 'right' })]
    : look === 'quiet' ? [own(L, 0, 0.16, 1, 0.66, [1, 0]), own(R, 0, 0.16, 0.62, 0.72, [0, 0]), own(R, 0.66, 0.16, 0.34, 0.4, [0, 0]), note(R, 0.66, 0.6, 0.34), words(R, 'place', 'label', 0.96, 0.62, 0.04, 0.3, 'Place', { turn: 90 })]
    : [own(R, 0, 0.12, 1, 0.62, [0.5, 1]), own(L, 0, 0.26, 0.48, 0.48, [1, 1]), own(L, 0.52, 0.26, 0.48, 0.48, [0, 1]), note(L, 0, 0.78, 1), note(R, 0, 0.78, 1)]));

  // ---- hero + supporting: the place, then two details that step closer
  out.push(spread('hero', 'Hero and details', 3,
    look === 'bleed' ? [bleedTo(L, 0, 0, 1, 0.68, ['top', 'outer']), own(R, 0, 0.18, 0.44, 0.5, [1, 1]), own(R, 0.47, 0.18, 0.53, 0.5, [0, 1]), words(L, 'headline', 'heading', 0, 0.74, 1, 0.08, PLACES), note(L, 0, 0.84, 0.6), note(R, 0, 0.72, 1)]
    : look === 'colour' ? [bleedTo(L, 0, 0, 1, 0.72, ['top', 'outer', 'inner']), words(L, 'headline', 'heading', 0, 0.8, 1, 0.12, PLACES, { foot: true }), words(L, 'kicker', 'label', 0, 0.94, 0.8, 0.03, 'Place · date', { tone: 'accent' }), bleedTo(R, 0, 0, 1, 0.5, ['top', 'outer', 'inner']), bleedTo(R, 0, 0.52, 1, 0.48, ['bottom', 'outer', 'inner'])]
    : look === 'butt' ? [bleedTo(L, 0, 0, 1, 0.68, ['top', 'outer', 'inner']), bleedTo(R, 0, 0.3, 0.45, 0.38, ['inner']), photo(R, 0.45, 0.3, 0.45, 0.38), words(L, 'headline', 'heading', 0, 0.74, 1, 0.06, PLACES), note(R, 0, 0.72, 0.9)]
    : look === 'quiet' ? [own(R, 0, 0.1, 1, 0.68, [0.5, 1]), own(L, 0.08, 0.3, 0.44, 0.48, [1, 1]), own(L, 0.55, 0.3, 0.45, 0.48, [1, 1]), note(R, 0, 0.8, 0.6), words(L, 'place', 'label', 0, 0.3, 0.05, 0.4, 'Place', { turn: 90 })]
    : [own(R, 0, 0.12, 1, 0.62, [0.5, 1]), own(L, 0.5, 0.12, 0.5, 0.3, [1, 0]), own(L, 0.5, 0.45, 0.5, 0.29, [1, 1]), note(L, 0, 0.12, 0.44, 0.1, { align: 'right' }), note(R, 0, 0.78, 1)]));

  // ---- diptych: a considered pair
  out.push(spread('diptych', 'Diptych', 2,
    look === 'bleed' ? [own(L, 0.2, 0.06, 0.8, 0.82, [1, 0.4]), own(R, 0, 0.06, 0.8, 0.82, [0, 0.4]), note(L, 0.2, 0.9, 0.6), note(R, 0, 0.9, 0.6)]
    : look === 'colour' ? [colourPage(L, 'accent'), colourPage(R, 'accent'), own(L, 0.1, 0.06, 0.8, 0.84, [0.5, 0.5]), own(R, 0.1, 0.06, 0.8, 0.84, [0.5, 0.5]), note(L, 0.1, 0.92, 0.8, 0.05, { tone: 'onAccent' })]
    : look === 'butt' ? [bleedTo(L, 0.22, 0, 0.78, 0.82, ['top', 'inner']), bleedTo(R, 0, 0, 0.78, 0.82, ['top', 'inner']), note(L, 0, 0.88, 0.5), note(R, 0.5, 0.88, 0.5, 0.08, { align: 'right' })]
    : look === 'quiet' ? [own(L, 0.1, 0, 0.9, 0.76, [1, 0]), own(R, 0, 0.24, 0.9, 0.76, [0, 1]), note(L, 0.1, 0.8, 0.6), words(L, 'place', 'label', 0, 0, 0.05, 0.5, 'Place', { turn: 90 })]
    : [own(L, 0.13, 0.08, 0.74, 0.72, [0.5, 1]), own(R, 0.13, 0.08, 0.74, 0.72, [0.5, 1]), note(L, 0.13, 0.84, 0.74), note(R, 0.13, 0.84, 0.74)]));

  // ---- numbered sequence: six moments, three a page (frames suit a mix of shapes)
  const three = (p: Page): SlotDef[] => look === 'colour' ? [bleedTo(p, 0, 0, 0.42, 0.55, ['top', p === L ? 'outer' : 'inner']), bleedTo(p, 0.44, 0, 0.56, 0.55, ['top', p === L ? 'inner' : 'outer']), bleedTo(p, 0, 0.57, 1, 0.43, ['bottom', 'outer', 'inner'])]
    : look === 'butt' ? [bleedTo(p, 0, 0, 0.42, 0.42, ['top', p === L ? 'outer' : 'inner']), bleedTo(p, 0.42, 0, 0.58, 0.42, ['top', p === L ? 'inner' : 'outer']), bleedTo(p, 0, 0.42, 1, 0.42, ['outer', 'inner'])]
    : (() => { const s = look === 'quiet' ? 0.92 : 1, x0 = look === 'quiet' && p === L ? 1 - s : 0, y0 = look === 'quiet' ? 0.06 : 0.04, g = 0.03;
      return [own(p, x0, y0, s * 0.4, 0.42, [1, 1]), own(p, x0 + s * 0.4 + g, y0, s * 0.6 - g, 0.42, [0, 1]), own(p, x0, y0 + 0.42 + g, s, 0.44, [0.5, 0])]; })();
  out.push(spread('sequence', 'Numbered sequence', 6, [...three(L), ...three(R), ...(bleedy && look === 'colour' ? [] : [note(L, 0, 0.93, 1, 0.07, { prompt: '1–6: what happened, in order' })])]));

  // ---- feature + four
  const four = (p: Page): SlotDef[] => look === 'colour' ? [bleedTo(p, 0, 0, 0.5, 0.5, ['top', 'inner']), bleedTo(p, 0.51, 0, 0.49, 0.5, ['top', 'outer']), bleedTo(p, 0, 0.51, 0.5, 0.49, ['bottom', 'inner']), bleedTo(p, 0.51, 0.51, 0.49, 0.49, ['bottom', 'outer'])]
    : look === 'butt' ? [bleedTo(p, 0, 0, 0.5, 0.4, ['top', 'inner']), photo(p, 0.5, 0, 0.5, 0.4, { to: ['top'] }), bleedTo(p, 0, 0.4, 0.5, 0.4, ['inner']), photo(p, 0.5, 0.4, 0.5, 0.4)]
    : [own(p, 0, 0.1, 0.48, 0.36, [1, 1]), own(p, 0.52, 0.1, 0.48, 0.36, [0, 1]), own(p, 0, 0.5, 0.48, 0.36, [1, 0]), own(p, 0.52, 0.5, 0.48, 0.36, [0, 0])];
  out.push(spread('mosaic', 'Feature and four', 5,
    bleedy ? [wholePage(L), ...four(R), ...(look === 'bleed' ? [note(R, 0, 0.9, 1)] : [])]
    : look === 'butt' ? [bleedTo(L, 0, 0, 1, 0.8, ['top', 'outer', 'inner']), ...four(R)]
    : look === 'quiet' ? [own(L, 0, 0.06, 1, 0.86, [1, 0]), ...four(R)]
    : [own(R, 0, 0.12, 1, 0.62, [0.5, 1]), own(L, 0, 0.22, 0.48, 0.25, [1, 1]), own(L, 0.52, 0.22, 0.48, 0.25, [0, 1]), own(L, 0, 0.49, 0.48, 0.25, [1, 1]), own(L, 0.52, 0.49, 0.48, 0.25, [0, 1]), note(L, 0, 0.78, 1), note(R, 0, 0.78, 1)]));

  // ---- two full pages: two strong photos, a page each
  out.push(spread('fullpair', 'Two full pages', 2,
    bleedy || look === 'butt' ? [wholePage(L), wholePage(R)]
    : look === 'quiet' ? [own(L, 0, 0, 1, 1, [1, 1]), own(R, 0.12, 0.2, 0.62, 0.8, [0, 1]), note(R, 0.76, 0.9, 0.24, 0.1, { foot: true })]
    : [own(L, 0.04, 0.02, 0.92, 0.86, [0.5, 0.5]), own(R, 0.04, 0.02, 0.92, 0.86, [0.5, 0.5]), note(L, 0.04, 0.92, 0.92), note(R, 0.04, 0.92, 0.92)]));

  // ---- location story: a place name and a small group
  out.push(spread('story', 'Location story', 4,
    look === 'colour' ? [colourPage(L, 'accent'), words(L, 'headline', 'title', 0, 0, 1, 0.3, PLACES, { tone: 'onAccent', size: 0.75 }), words(L, 'kicker', 'label', 0, 0.94, 0.8, 0.03, 'Dates', { tone: 'onAccent' }), ...four(R)]
    : look === 'butt' ? [words(L, 'headline', 'title', 0, 0, 1, 0.1, PLACES), words(L, 'kicker', 'label', 0, 0.12, 0.8, 0.03, 'Dates'), ...four(R)]
    : look === 'quiet' ? [words(L, 'headline', 'heading', 0.9, 0, 0.1, 0.5, PLACES, { turn: 90 }), own(L, 0, 0.22, 0.8, 0.78, [0, 1]), own(R, 0, 0.3, 1, 0.38, [0, 1]), own(R, 0, 0.72, 0.48, 0.28, [0, 1]), own(R, 0.52, 0.72, 0.48, 0.28, [1, 1])]
    : [words(L, 'kicker', 'label', 0, 0, 0.8, 0.03, 'Dates'), words(L, 'headline', look === 'bleed' ? 'title' : 'heading', 0, 0.04, 1, 0.18, PLACES), own(L, 0, 0.26, 1, 0.74, [0, 1]), own(R, 0, 0.3, 0.49, 0.32, [1, 1]), own(R, 0.51, 0.3, 0.49, 0.32, [0, 1]), own(R, 0, 0.65, 1, 0.35, [0.5, 1])]));

  // ---- quiet frame: a pause
  out.push(spread('quiet', 'Quiet frame', 1,
    look === 'bleed' || look === 'colour' ? [own(R, 0.23, 0.2, 0.54, 0.52, [0.5, 0]), words(L, 'headline', look === 'colour' ? 'heading' : 'quote', 0, 0.19, 0.8, 0.08, ['Evening', 'Morning', 'Later'], { italic: true }), note(R, 0.23, 0.76, 0.54)]
    : look === 'butt' ? [bleedTo(R, 0, 0, 0.46, 0.5, ['top', 'inner']), note(R, 0, 0.54, 0.6), words(R, 'number', 'quote', 0.6, 0.78, 0.4, 0.22, NUMERALS, { size: 0.35, align: 'right' })]
    : look === 'quiet' ? [own(R, 0.3, 0, 0.7, 0.68, [1, 0]), note(R, 0.3, 0.71, 0.7), words(R, 'place', 'label', 0.2, 0, 0.05, 0.5, 'Place', { turn: 90 })]
    : [own(R, 0.18, 0.1, 0.64, 0.62, [0.5, 1]), note(L, 0, 0.66, 0.5, 0.06, { foot: true })]));

  // ---- single pages: for the last page and pages beside text
  out.push(page('one', 'One photo', 1, bleedy ? [wholePage(R)] : look === 'quiet' ? [own(undefined, 0.2, 0, 0.8, 0.8, [1, 0]), note(undefined, 0.2, 0.84, 0.8)] : [own(undefined, 0.06, 0.06, 0.88, 0.76, [0.5, 1]), note(undefined, 0.06, 0.86, 0.88)], false));
  out.push(page('two', 'Two photos', 2, look === 'colour' ? [bleedTo(undefined, 0, 0, 1, 0.5, ['top', 'outer', 'inner']), bleedTo(undefined, 0, 0.51, 1, 0.49, ['bottom', 'outer', 'inner'])]
    : [own(undefined, 0, 0.04, 1, 0.44, [0.5, 1]), own(undefined, 0, 0.5, 1, 0.42, [0.5, 0]), note(undefined, 0, 0.94, 1, 0.06)]));
  out.push(page('four', 'Four photos', 4, four(R).map((s) => ({ ...s, page: undefined }))));
  return out;
}

/** The rhythm of each edition's book, from the lab's sample sequence: full, framed and quiet spreads in turn. */
const RHYTHM = (id: string): Arrangement['spreads'] => [
  [`${id}-opener`], [`${id}-panorama`], [`${id}-sequence`], [`${id}-trio`], [`${id}-hero`], [`${id}-diptych`], [`${id}-mosaic`], [`${id}-fullpair`], [`${id}-quiet`], [`${id}-story`],
];

export const EDITION_LAYOUTS: LayoutTemplate[] = DEFS.flatMap(layoutsFor);

export const EDITION_ARRANGEMENTS: Record<string, Arrangement & { base: string }> = Object.fromEntries(DEFS.map((e) => [e.id, {
  base: 'editorial', title: `${e.id}-title`, panoramas: 0,
  opening: { halfTitle: `${e.id}-halftitle`, titleSpread: `${e.id}-titlespread` },
  spreads: RHYTHM(e.id),
  // Pauses and openers lose their point if repeated; in Grand Tour so do colour pages.
  rare: [`${e.id}-quiet`, `${e.id}-opener`, ...(e.look === 'colour' ? [`${e.id}-diptych`, `${e.id}-story`] : [])],
  pages: [`${e.id}-one`, `${e.id}-two`, `${e.id}-four`],
  style: {
    marginOuterMm: e.margins.outer, marginInnerMm: e.margins.inner, marginTopMm: e.margins.top, marginBottomMm: e.margins.bottom, gapMm: e.margins.gap,
    imageBorderMm: e.mat?.mm ?? 0, ...(e.mat ? { imageBorderColor: e.mat.color } : {}),
  },
}]));

/** Covers setup offers for an edition: its own, a photo to the edge, a framed photo, and the title on colour. */
export function editionCovers(templateId: string): string[] {
  const own = DEFS.find((e) => e.id === templateId)?.cover;
  return own ? [...new Set([own, 'cover-feature', 'cover-framed', 'ct-title'])].slice(0, 3) : [];
}

/** How each edition feels, in a few words: what setup shows beside its preview. */
export const EDITION_FEELS: Record<string, { words: string[]; line: string }> = {
  'ed-travel': { words: ['Warm', 'Magazine', 'Confident'], line: 'Like a travel magazine: big photos, a serif headline, room to breathe.' },
  'ed-quiet': { words: ['Quiet', 'Spacious', 'Precise'], line: 'Calm and spare, after Japanese books: photos placed with care, titles on their side.' },
  'ed-monograph': { words: ['Gallery', 'Timeless', 'Restrained'], line: 'A photography book from a museum shop: one photo at a time, on white.' },
  'ed-grandtour': { words: ['Lavish', 'Colourful', 'Coffee-table'], line: 'A luxury coffee-table book: photos edge to edge, one bold colour, a grand title.' },
  'ed-atelier': { words: ['Fashion', 'Stark', 'Graphic'], line: 'A fashion-house book: hard edges, thin capitals, huge numbers.' },
  'ed-heritage': { words: ['Collector’s', 'Classic', 'Tactile'], line: 'A collector’s edition: photos mounted on white, on linen-coloured pages.' },
};

/** What a book is for: setup's first question. It only orders the suggestions. */
export const BOOK_KINDS: { id: string; name: string; hint: string; suggest: string[] }[] = [
  { id: 'trip', name: 'A trip', hint: 'Places, days, a journey', suggest: ['ed-grandtour', 'ed-travel', 'ed-quiet'] },
  { id: 'family', name: 'Family & everyday', hint: 'People, seasons, a year at home', suggest: ['ed-travel', 'ed-heritage', 'ed-monograph'] },
  { id: 'occasion', name: 'An occasion', hint: 'A wedding, a birthday, a celebration', suggest: ['ed-heritage', 'ed-atelier', 'ed-monograph'] },
  { id: 'portfolio', name: 'My photography', hint: 'Your best photos, shown as work', suggest: ['ed-monograph', 'ed-atelier', 'ed-quiet'] },
];

export const EDITION_TEMPLATES: BookTemplate[] = DEFS.map((e) => ({
  id: e.id, name: e.name, category: 'Editions', description: e.description,
  stylePresetId: 'editorial', themeId: e.id, cover: e.cover, decor: [], front: ['dedication'], back: ['colophon'], opener: 'opener',
}));
