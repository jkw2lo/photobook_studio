import type { BookSettings, BookStyle, Rect, TextRole, TextTone } from './model';
import { pageBleedRect, pageContentRect, spreadBleedRect, type PageSide } from './book';
import { EDITION_LAYOUTS } from './editions';

// Layout templates are data. Slot rectangles are fractions (0..1) of either the page's content box
// (inside the style margins) or its bleed box. The style's gap is applied between neighbouring slots.

export interface SlotDef {
  /** 'panel': a colour panel or a line the layout draws behind its photos. */
  kind: 'image' | 'text' | 'panel';
  role?: TextRole;
  box: 'content' | 'bleed';
  x: number;
  y: number;
  w: number;
  h: number;
  rotationDeg?: number;
  align?: 'left' | 'center' | 'right';
  /** Keep `align` when the layout is mirrored (paragraphs read badly right-aligned). */
  keepAlign?: boolean;
  /** The frame's shape inside the slot: a width ÷ height, or 'photo' for the photo's own (nothing cropped). */
  fit?: number | 'photo';
  /** Where a frame smaller than its slot sits: 0–1 across and down. Centred unless given. */
  anchor?: [number, number];
  /** Panels: filled with the accent colour, a pale version of it, or just outlined in it. */
  fill?: 'accent' | 'accent2' | 'accent3' | 'ink' | 'paper' | 'soft' | 'outline';
  /** Panels: a shape from the library instead of a plain rectangle. */
  shape?: string;
  /** Edges that run off the page (or, for 'inner', up to the fold) from wherever the box puts them. */
  to?: ('top' | 'bottom' | 'outer' | 'inner' | 'left' | 'right')[];
  /** Spread layouts: the page whose box this is measured in. Missing = both pages as one. */
  page?: PageSide;
  /** Placed exactly: no share of the style's gap taken off its edges. */
  flush?: boolean;
  /** Photos: an instant print, with a white card around it and a caption on its foot. */
  card?: boolean;
  /** Words: what they are (the same key keeps its words from layout to layout)… */
  key?: string;
  /** Stays on the left when the layout is mirrored, in line with a headline across the page. */
  stay?: boolean;
  /** …and what to suggest there. */
  prompt?: string | string[];
  /** Type size, as a multiple of the role's. The words shrink to fit their box. */
  size?: number;
  tone?: TextTone;
  italic?: boolean;
  /** Words: letters stacked top to bottom. */
  vertical?: boolean;
  /** Words: sitting on the bottom of their box rather than hanging from its top. */
  foot?: boolean;
  /** Photos: darkened at one end for white words over them; bordered in ink this thick. */
  shade?: 'top' | 'bottom';
  inkMm?: number;
  /** Words turned on their side, reading down (90) or up (-90). The box is where they end up, so they fill a column. */
  turn?: 90 | -90;
  /** Words that are always these (a number on a photo, say), or filled in from the book. */
  fixed?: string;
  auto?: 'running' | 'initials';
  /** Photos: cut to a shape; or shown in black and white, hard. */
  mask?: string;
  look?: 'bw';
}

export interface LayoutTemplate {
  id: string;
  name: string;
  scope: 'page' | 'spread';
  /** Number of image slots. */
  imageCount: number;
  /** Purpose-built pages the generator places explicitly rather than by photo count. */
  special?: 'title' | 'divider';
  /** Asymmetric templates are authored for a right page and mirrored on a left page. */
  mirrorOnLeft?: boolean;
  slots: SlotDef[];
}

const img = (x: number, y: number, w: number, h: number, extra: Partial<SlotDef> = {}): SlotDef => ({
  kind: 'image', box: 'content', x, y, w, h, ...extra,
});
const txt = (role: TextRole, x: number, y: number, w: number, h: number, extra: Partial<SlotDef> = {}): SlotDef => ({
  kind: 'text', role, box: 'content', x, y, w, h, align: 'center', ...extra,
});

const panel = (fill: NonNullable<SlotDef['fill']>, x: number, y: number, w: number, h: number, extra: Partial<SlotDef> = {}): SlotDef => ({
  kind: 'panel', box: 'content', fill, x, y, w, h, ...extra,
});
const bleed = (x: number, y: number, w: number, h: number): SlotDef => img(x, y, w, h, { box: 'bleed' });
/** A caption line under a centred photo. */
const under = (y: number, x = 0.1): SlotDef => txt('caption', x, y, 1 - 2 * x, 0.06, { prompt: 'Add a caption' });

// Magazine pages: photos on a shared grid, often running off the page, with words to set them off.
type Edges = NonNullable<SlotDef['to']>;
const ph = (x: number, y: number, w: number, h: number, to?: Edges, extra: Partial<SlotDef> = {}): SlotDef => img(x, y, w, h, { flush: true, ...(to ? { to } : {}), ...extra });
const tx = (key: string, role: TextRole, x: number, y: number, w: number, h: number, prompt: string | string[], extra: Partial<SlotDef> = {}): SlotDef => ({
  kind: 'text', role, key, prompt, box: 'content', x, y, w, h, align: 'left', keepAlign: true, flush: true, ...extra,
});
const HEADLINES = ['The long way round', 'Somewhere new', 'Slow mornings', 'What we remember', 'Golden hour', 'Days like these', 'A good long lunch'];
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const PLATES = ROMAN.map((n) => `Plate ${n}`);
/** Places that count up through the book. */
export const COUNTED = ['number', 'plate', 'take', 'figure'];
const QUOTES = ['“The best days had no plan at all.”', '“Let’s come back.”', '“I’d do it all again.”'];
const INTRO = 'Set the scene in a sentence or two: where you were, who was there, what made it good.';
const CAPTION = 'Add a caption: who, where, when';
const headline = (x: number, y: number, w: number, h: number, size = 1.2, extra: Partial<SlotDef> = {}) => tx('headline', 'title', x, y, w, h, HEADLINES, { size, ...extra });
const kicker = (x: number, y: number, w: number, extra: Partial<SlotDef> = {}) => tx('kicker', 'label', x, y, w, 0.04, 'Place · Month', extra);
const intro = (x: number, y: number, w: number, h: number, extra: Partial<SlotDef> = {}) => tx('intro', 'body', x, y, w, h, INTRO, extra);
const note = (x: number, y: number, w: number, h: number, extra: Partial<SlotDef> = {}) => txt('caption', x, y, w, h, { align: 'left', keepAlign: true, flush: true, prompt: CAPTION, ...extra });
const card = (x: number, y: number, w: number, h: number, anchor: [number, number] = [0.5, 0.5]): SlotDef => ph(x, y, w, h, undefined, { fit: 0.83, anchor, card: true });

const MAGAZINE: LayoutTemplate[] = [
  // ---- one photo
  { id: 'hero-note', name: 'Top photo and a note', scope: 'page', imageCount: 1, slots: [ph(0, 0, 1, 0.86, ['top', 'outer', 'inner']), kicker(0, 0.91, 0.3), note(0.36, 0.905, 0.6, 0.095)] },
  { id: 'corner-photo', name: 'Off the top corner', scope: 'page', imageCount: 1, mirrorOnLeft: true, slots: [ph(0.14, 0, 0.86, 0.86, ['top', 'outer']), note(0.14, 0.905, 0.86, 0.095)] },
  { id: 'column-note', name: 'Tall photo and a column', scope: 'page', imageCount: 1, mirrorOnLeft: true, slots: [ph(0.37, 0, 0.63, 1, ['top', 'outer', 'bottom']), kicker(0, 0, 0.32), tx('headline', 'heading', 0, 0.06, 0.32, 0.4, HEADLINES, { size: 1.3 }), intro(0, 0.66, 0.32, 0.34)] },
  { id: 'quote-photo', name: 'Quote and a corner photo', scope: 'page', imageCount: 1, mirrorOnLeft: true, slots: [tx('quote', 'quote', 0, 0, 1, 0.4, QUOTES, { size: 1.8 }), ph(0.4, 0.46, 0.6, 0.54, ['outer', 'bottom']), note(0, 0.9, 0.34, 0.1)] },
  { id: 'headline-low', name: 'Headline at the foot', scope: 'page', imageCount: 1, mirrorOnLeft: true, slots: [ph(0.3, 0, 0.7, 0.62, ['top', 'outer']), kicker(0, 0, 0.26), headline(0, 0.67, 1, 0.33, 1.8)] },
  { id: 'hairline', name: 'Inside a hairline', scope: 'page', imageCount: 1, slots: [panel('outline', 0, 0, 1, 1), ph(0.035, 0.035, 0.93, 0.93)] },
  { id: 'plate', name: 'Numbered plate', scope: 'page', imageCount: 1, slots: [tx('plate', 'body', 0, 0, 1, 0.05, PLATES, { align: 'center', italic: true, size: 1.2 }), panel('accent', 0, 0.075, 1, 0.0018), ph(0.14, 0.13, 0.72, 0.7, undefined, { fit: 0.82 }), tx('caption', 'caption', 0.15, 0.875, 0.7, 0.07, 'Add a caption', { align: 'center', italic: true, size: 1.2 }), panel('accent', 0, 0.9975, 1, 0.0018)] },
  { id: 'wide-plate', name: 'Wide plate', scope: 'page', imageCount: 1, slots: [tx('plate', 'body', 0, 0, 1, 0.05, PLATES, { italic: true, size: 1.2 }), panel('accent', 0, 0.075, 1, 0.0018), ph(0, 0.13, 1, 0.68, ['outer']), tx('caption', 'caption', 0, 0.85, 0.6, 0.08, 'Add a caption', { italic: true, size: 1.2 }), panel('accent', 0, 0.9975, 1, 0.0018)] },
  { id: 'panel-word', name: 'Headline and an edge photo', scope: 'page', imageCount: 1, mirrorOnLeft: true, slots: [ph(0.36, 0, 0.64, 0.5, ['top', 'outer']), kicker(0, 0, 0.3), headline(0, 0.55, 1, 0.3, 1.75), intro(0, 0.87, 0.6, 0.13, { stay: true })] },
  { id: 'offset-panel', name: 'Over a colour panel', scope: 'page', imageCount: 1, mirrorOnLeft: true, slots: [panel('accent', 0.4, 0, 0.6, 1, { to: ['top', 'outer', 'bottom'] }), ph(0, 0.1, 0.82, 0.8), note(0, 0.93, 0.36, 0.07)] },
  { id: 'milestone', name: 'Milestone', scope: 'page', imageCount: 1, slots: [panel('soft', 0, 0, 1, 1, { to: ['top', 'outer', 'bottom', 'inner'] }), tx('number', 'title', 0, 0, 0.6, 0.48, ROMAN.map((_, i) => String(i + 1)), { size: 5 }), tx('month', 'label', 0, 0.48, 0.4, 0.05, 'Month'), tx('list', 'body', 0, 0.56, 0.4, 0.44, 'First smile\nLoves\nSleeps\nSays'), ph(0.46, 0.44, 0.54, 0.56)] },
  { id: 'poster-page', name: 'Colour page with a headline', scope: 'page', imageCount: 1, slots: [panel('accent', 0, 0, 1, 1, { to: ['top', 'outer', 'bottom', 'inner'] }), headline(0, 0, 1, 0.26, 1.7, { tone: 'onAccent' }), ph(0, 0.3, 1, 0.7)] },
  { id: 'journal-page', name: 'Journal page', scope: 'page', imageCount: 1, slots: [headline(0, 0, 1, 0.14, 1.3), kicker(0, 0.145, 0.7), ph(0.04, 0.23, 0.92, 0.54, undefined, { rotationDeg: -1.2 }), tx('intro', 'body', 0, 0.83, 1, 0.17, 'What happened today? Where you went, what you ate, who made you laugh.')] },
  // ---- two
  { id: 'stack-note', name: 'Feature page', scope: 'page', imageCount: 2, mirrorOnLeft: true, slots: [ph(0, 0, 1, 0.54, ['top', 'outer', 'inner']), ph(0, 0.58, 0.42, 0.42), headline(0.48, 0.58, 0.52, 0.22, 1), intro(0.48, 0.82, 0.52, 0.18)] },
  { id: 'stair', name: 'Stepped pair', scope: 'page', imageCount: 2, mirrorOnLeft: true, slots: [ph(0, 0, 0.48, 0.63, ['top']), ph(0.28, 0.66, 0.72, 0.34, ['outer', 'bottom']), headline(0.54, 0.28, 0.46, 0.34, 1.1), note(0, 0.68, 0.24, 0.2)] },
  { id: 'twin-tall', name: 'Two halves, edge to edge', scope: 'page', imageCount: 2, slots: [ph(0, 0, 0.4925, 1, ['top', 'bottom', 'inner']), ph(0.5075, 0, 0.4925, 1, ['top', 'bottom', 'outer'])] , mirrorOnLeft: true },
  { id: 'band-head', name: 'Band of two, headline above', scope: 'page', imageCount: 2, mirrorOnLeft: true, slots: [headline(0, 0, 1, 0.27, 1.6), ph(0, 0.32, 0.47, 0.5), ph(0.5, 0.32, 0.5, 0.5, ['outer']), kicker(0, 0.86, 0.5, { stay: true })] },
  { id: 'band-note', name: 'Band of two, note below', scope: 'page', imageCount: 2, mirrorOnLeft: true, slots: [ph(0, 0.32, 0.47, 0.5), ph(0.5, 0.32, 0.5, 0.5, ['outer']), note(0, 0.86, 0.6, 0.12)] },
  // ---- three
  { id: 'hero-two-note', name: 'Top photo, two below', scope: 'page', imageCount: 3, slots: [ph(0, 0, 1, 0.58, ['top', 'outer', 'inner']), ph(0, 0.61, 0.37, 0.39), ph(0.4, 0.61, 0.37, 0.39), note(0.8, 0.615, 0.2, 0.38)] },
  { id: 'strips-note', name: 'Three strips and a line', scope: 'page', imageCount: 3, slots: [ph(0, 0, 0.32, 0.76, ['top']), ph(0.34, 0, 0.32, 0.76, ['top']), ph(0.68, 0, 0.32, 0.76, ['top']), headline(0, 0.81, 1, 0.19, 1)] },
  { id: 'three-portraits', name: 'Three portraits', scope: 'page', imageCount: 3, slots: [kicker(0, 0, 0.6), ...[0, 1, 2].map((i) => ph(i * 0.345, 0.14, 0.31, 0.6)), note(0, 0.78, 0.5, 0.1)] },
  { id: 'tiles-word', name: 'Tiles with a headline', scope: 'page', imageCount: 3, mirrorOnLeft: true, slots: [panel('accent', 0.55, 0.4, 0.45, 0.6, { to: ['outer', 'bottom'] }), ph(0, 0, 0.55, 0.62, ['top', 'inner']), ph(0.55, 0, 0.45, 0.4, ['top', 'outer']), ph(0, 0.62, 0.55, 0.38, ['bottom', 'inner']), headline(0.61, 0.46, 0.39, 0.48, 1.1, { tone: 'onAccent' })] },
  // ---- four and six
  { id: 'grid-note', name: 'Four and a note', scope: 'page', imageCount: 4, slots: [...[[0, 0], [0.515, 0], [0, 0.45], [0.515, 0.45]].map(([x, y]) => ph(x, y, 0.485, 0.42)), note(0, 0.91, 0.7, 0.09, { prompt: 'Clockwise from top left: who, where, when' })] },
  { id: 'specimens', name: 'Table of six', scope: 'page', imageCount: 6, slots: [tx('table', 'body', 0, 0, 0.7, 0.05, 'Collected along the way', { italic: true, size: 1.2 }), panel('accent', 0, 0.075, 1, 0.0018), ...Array.from({ length: 6 }, (_, i) => ph((i % 3) * 0.345, 0.12 + Math.floor(i / 3) * 0.43, 0.31, 0.4)), panel('accent', 0, 0.9975, 1, 0.0018)] },
  // ---- instant prints, hung straight
  { id: 'card-giant', name: 'One large instant print', scope: 'page', imageCount: 1, slots: [card(0.02, 0.01, 0.96, 0.98)] },
  { id: 'card-note', name: 'Instant print and a headline', scope: 'page', imageCount: 1, mirrorOnLeft: true, slots: [headline(0, 0, 1, 0.24, 1.5), intro(0, 0.3, 0.29, 0.4), card(0.34, 0.27, 0.66, 0.73, [1, 1])] },
  { id: 'card-pair', name: 'Two instant prints and a headline', scope: 'page', imageCount: 2, slots: [headline(0, 0, 1, 0.26, 1.5), card(0, 0.34, 0.485, 0.6, [0, 0]), card(0.515, 0.34, 0.485, 0.6, [1, 0])] },
  { id: 'card-stack', name: 'Cascade of instant prints', scope: 'page', imageCount: 3, mirrorOnLeft: true, slots: [card(0, 0, 0.5, 0.58, [0, 0]), card(0.24, 0.2, 0.5, 0.58, [0, 0]), card(0.48, 0.4, 0.52, 0.6, [0, 0])] },
  { id: 'card-wall', name: 'Wall of six instant prints', scope: 'page', imageCount: 6, slots: Array.from({ length: 6 }, (_, i) => card((i % 3) * 0.345, 0.08 + Math.floor(i / 3) * 0.44, 0.31, 0.4)) },
  // ---- title page
  { id: 'title-head', name: 'Title above a photo', scope: 'page', imageCount: 1, special: 'title', slots: [txt('title', 0, 0, 1, 0.22, { align: 'left', size: 1.6 }), txt('subtitle', 0, 0.25, 0.8, 0.05, { align: 'left' }), ph(0, 0.34, 1, 0.66, ['outer', 'inner', 'bottom'])] },
];

/** Both pages as one composition: a photo may run across the fold. */
const MAGAZINE_SPREADS: LayoutTemplate[] = [
  { id: 'feature', name: 'Feature opener', scope: 'spread', imageCount: 2, slots: [
    ph(0, 0, 0.63, 1, ['left', 'top', 'bottom']), ph(0.27, 0.66, 0.73, 0.34, undefined, { page: 'right' }),
    kicker(0.27, 0, 0.7, { page: 'right' }), headline(0.27, 0.05, 0.73, 0.36, 1.5, { page: 'right' }), intro(0.27, 0.44, 0.6, 0.18, { page: 'right' }),
  ] },
  { id: 'wide-story', name: 'Wide photo and a column', scope: 'spread', imageCount: 2, slots: [
    ph(0.3, 0, 0.7, 0.82, ['top', 'right']), ph(0, 0.5, 0.54, 0.32, undefined, { page: 'left' }),
    kicker(0, 0, 0.5, { page: 'left' }), headline(0, 0.06, 0.54, 0.36, 1.5, { page: 'left' }), note(0, 0.87, 0.6, 0.1, { page: 'right' }),
  ] },
  { id: 'cinema', name: 'Centre photo, dark sides', scope: 'spread', imageCount: 1, slots: [
    ph(0.15, 0, 0.7, 1, ['top', 'bottom']), kicker(0, 0.95, 0.24, { page: 'left' }), note(0.77, 0.86, 0.23, 0.14, { page: 'right' }),
  ] },
];

/** A spread layout the other way round. */
const turned = (t: LayoutTemplate): LayoutTemplate => ({
  ...t, id: `${t.id}-turned`, name: `${t.name}, turned`,
  slots: t.slots.map((s) => ({
    ...s, x: 1 - s.x - s.w, ...(s.page ? { page: s.page === 'left' ? 'right' : 'left' } : {}),
    ...(s.to ? { to: s.to.map((e) => (e === 'left' ? 'right' : e === 'right' ? 'left' : e)) } : {}), ...(s.anchor ? { anchor: [1 - s.anchor[0], s.anchor[1]] } : {}),
  })),
});

// Pages designed to face each other: the book templates pair these up (see core/arrangements).
// Frames keep to a few shapes and share edges, centre lines and baselines, so two of them side by
// side read as one spread. Asymmetric ones are drawn for a right page.
const DESIGNED: LayoutTemplate[] = [
  // ---- gallery: whole photos, hung on one centre line
  { id: 'matted', name: 'Matted photo', scope: 'page', imageCount: 1, slots: [img(0.04, 0.06, 0.92, 0.8, { fit: 'photo' }), under(0.9)] },
  { id: 'matted-low', name: 'Small, low corner', scope: 'page', imageCount: 1, mirrorOnLeft: true, slots: [img(0.46, 0.5, 0.54, 0.5, { fit: 'photo', anchor: [1, 1] })] },
  { id: 'trio-line', name: 'Three in a line', scope: 'page', imageCount: 3, slots: [0, 1, 2].map((i) => img(i * 0.345, 0.3, 0.31, 0.36, { fit: 1 })).concat(under(0.72)) },
  // ---- plates: portraits, squares and stacks with air around them
  { id: 'portrait-plate', name: 'Portrait plate', scope: 'page', imageCount: 1, slots: [img(0.1, 0.06, 0.8, 0.8, { fit: 0.78 }), under(0.9)] },
  { id: 'landscape-stack', name: 'Two landscapes, stacked', scope: 'page', imageCount: 2, slots: [img(0.1, 0.06, 0.8, 0.39, { fit: 1.5, anchor: [0.5, 1] }), img(0.1, 0.47, 0.8, 0.39, { fit: 1.5, anchor: [0.5, 0] }), under(0.9)] },
  { id: 'quad-plate', name: 'Four squares', scope: 'page', imageCount: 4, slots: [img(0.1, 0.06, 0.39, 0.39, { fit: 1, anchor: [1, 1] }), img(0.51, 0.06, 0.39, 0.39, { fit: 1, anchor: [0, 1] }), img(0.1, 0.47, 0.39, 0.39, { fit: 1, anchor: [1, 0] }), img(0.51, 0.47, 0.39, 0.39, { fit: 1, anchor: [0, 0] }), under(0.9)] },
  { id: 'keepsake', name: 'Keepsake', scope: 'page', imageCount: 1, slots: [img(0.24, 0.14, 0.52, 0.58, { fit: 0.8 }), under(0.82)] },
  { id: 'duo-tall', name: 'Two tall portraits', scope: 'page', imageCount: 2, slots: [img(0, 0.08, 0.485, 0.78, { fit: 0.64, anchor: [1, 0.5] }), img(0.515, 0.08, 0.485, 0.78, { fit: 0.64, anchor: [0, 0.5] }), under(0.9)] },
  // ---- field notebook: a specimen, its details, and room to write
  { id: 'specimen', name: 'Photo over notes', scope: 'page', imageCount: 1, slots: [ph(0, 0, 1, 0.7), txt('caption', 0, 0.76, 1, 0.1, { align: 'left', keepAlign: true, prompt: CAPTION })] },
  { id: 'notes-column', name: 'Column and notes', scope: 'page', imageCount: 3, mirrorOnLeft: true, slots: [0, 1, 2].map((i) => img(0.56, i * 0.345, 0.44, 0.31, { fit: 1.25, anchor: [1, 0.5] })).concat(txt('caption', 0, 0, 0.5, 0.1, { align: 'left', keepAlign: true })) },
  { id: 'hero-strip', name: 'Hero and three details', scope: 'page', imageCount: 4, slots: [img(0, 0, 1, 0.64), ...[0, 1, 2].map((i) => img(i / 3, 0.64, 1 / 3, 0.36))] },
  { id: 'hero-column', name: 'Hero and column of three', scope: 'page', imageCount: 4, mirrorOnLeft: true, slots: [img(0, 0, 0.68, 1), ...[0, 1, 2].map((i) => img(0.68, i / 3, 0.32, 1 / 3))] },
  { id: 'nine-grid', name: 'Grid of nine', scope: 'page', imageCount: 9, slots: Array.from({ length: 9 }, (_, i) => img((i % 3) / 3, Math.floor(i / 3) / 3, 1 / 3, 1 / 3)) },
  // ---- horizon: everything in one band across the spread
  { id: 'horizon-one', name: 'Horizon', scope: 'page', imageCount: 1, slots: [img(0, 0.2, 1, 0.54), under(0.8, 0)] },
  { id: 'horizon-two', name: 'Horizon, two', scope: 'page', imageCount: 2, slots: [img(0, 0.2, 0.5, 0.54), img(0.5, 0.2, 0.5, 0.54), under(0.8, 0)] },
  { id: 'horizon-three', name: 'Horizon, three', scope: 'page', imageCount: 3, slots: [0, 1, 2].map((i) => img(i / 3, 0.2, 1 / 3, 0.54)).concat(under(0.8, 0)) },
  // ---- scrapbook: one large print with smaller ones tucked over its corner
  { id: 'snap-hero', name: 'One big snapshot', scope: 'page', imageCount: 1, slots: [img(0.03, 0.06, 0.94, 0.76, { fit: 'photo', rotationDeg: -2 }), txt('caption', 0.1, 0.88, 0.8, 0.08, { rotationDeg: -1 })] },
  { id: 'snap-duo', name: 'Snapshot and a small one', scope: 'page', imageCount: 2, mirrorOnLeft: true, slots: [img(0, 0.05, 0.88, 0.6, { rotationDeg: 1.5 }), img(0.5, 0.54, 0.5, 0.44, { fit: 1.15, rotationDeg: -4, anchor: [1, 1] }), txt('caption', 0, 0.8, 0.42, 0.1, { align: 'left', rotationDeg: 1 })] },
  { id: 'snap-trio', name: 'Snapshot cluster', scope: 'page', imageCount: 3, mirrorOnLeft: true, slots: [img(0.06, 0.02, 0.88, 0.58, { rotationDeg: -1.5 }), img(0, 0.55, 0.48, 0.42, { fit: 1.1, rotationDeg: 3, anchor: [0.2, 0.5] }), img(0.48, 0.5, 0.52, 0.5, { fit: 0.86, rotationDeg: -3, anchor: [0.8, 0.5] })] },
  { id: 'snap-booth', name: 'Photo booth', scope: 'page', imageCount: 3, slots: [img(0.16, 0, 0.68, 0.325, { fit: 1.4, rotationDeg: 1 }), img(0.16, 0.3375, 0.68, 0.325, { fit: 1.4, rotationDeg: -1 }), img(0.16, 0.675, 0.68, 0.325, { fit: 1.4, rotationDeg: 0.5 })] },
  // ---- instant prints: near-square cards
  { id: 'prints-one', name: 'One instant print', scope: 'page', imageCount: 1, slots: [img(0.1, 0.06, 0.8, 0.86, { fit: 0.86, rotationDeg: 2 })] },
  { id: 'prints-two', name: 'Two instant prints', scope: 'page', imageCount: 2, slots: [img(0, 0.02, 0.6, 0.64, { fit: 0.86, rotationDeg: -4, anchor: [0.3, 0.2] }), img(0.4, 0.34, 0.6, 0.64, { fit: 0.86, rotationDeg: 3, anchor: [0.7, 0.8] })] },
  { id: 'prints-fan', name: 'Fan of three prints', scope: 'page', imageCount: 3, slots: [img(0.01, 0.24, 0.46, 0.54, { fit: 0.86, rotationDeg: -9 }), img(0.53, 0.24, 0.46, 0.54, { fit: 0.86, rotationDeg: 9 }), img(0.25, 0.15, 0.5, 0.58, { fit: 0.86 })] },
  { id: 'prints-four', name: 'Four instant prints', scope: 'page', imageCount: 4, slots: [[0, 0, -1.5], [0.5, 0, 1], [0, 0.5, 1.5], [0.5, 0.5, -1]].map(([x, y, r]) => img(x, y, 0.5, 0.5, { fit: 0.86, rotationDeg: r, anchor: [x ? 0.2 : 0.8, y ? 0.2 : 0.8] })) },
  // ---- circles and bubbles
  { id: 'circle-one', name: 'One large square', scope: 'page', imageCount: 1, slots: [img(0.06, 0.04, 0.88, 0.82, { fit: 1 }), under(0.9)] },
  { id: 'bubbles', name: 'Three sizes', scope: 'page', imageCount: 3, mirrorOnLeft: true, slots: [img(0, 0.04, 0.62, 0.58, { fit: 1, anchor: [0, 0] }), img(0.52, 0.42, 0.48, 0.48, { fit: 1, anchor: [1, 0.5] }), img(0.08, 0.66, 0.34, 0.32, { fit: 1, anchor: [0.5, 0.5] })] },
  // ---- playful
  { id: 'pinwheel', name: 'Pinwheel', scope: 'page', imageCount: 5, slots: [img(0, 0, 0.64, 0.36), img(0.64, 0, 0.36, 0.64), img(0.36, 0.64, 0.64, 0.36), img(0, 0.36, 0.36, 0.64), img(0.36, 0.36, 0.28, 0.28)] },
  { id: 'checker', name: 'Checkerboard', scope: 'page', imageCount: 2, mirrorOnLeft: true, slots: [panel('accent', 0.5, 0, 0.5, 0.5, { shape: 'rounded' }), panel('soft', 0, 0.5, 0.5, 0.5, { shape: 'rounded' }), img(0, 0, 0.5, 0.5), img(0.5, 0.5, 0.5, 0.5)] },
  // ---- arches: standing on one floor line
  { id: 'arch-one', name: 'One arch', scope: 'page', imageCount: 1, slots: [img(0.14, 0.02, 0.72, 0.84, { fit: 0.72, anchor: [0.5, 1] }), under(0.9)] },
  { id: 'arch-two', name: 'Two arches', scope: 'page', imageCount: 2, slots: [img(0, 0.16, 0.48, 0.7, { fit: 0.66, anchor: [1, 1] }), img(0.52, 0.16, 0.48, 0.7, { fit: 0.66, anchor: [0, 1] }), under(0.9)] },
  { id: 'arch-three', name: 'Three arches', scope: 'page', imageCount: 3, slots: [img(0, 0.3, 0.31, 0.56, { fit: 0.56, anchor: [1, 1] }), img(0.345, 0.16, 0.31, 0.7, { fit: 0.48, anchor: [0.5, 1] }), img(0.69, 0.3, 0.31, 0.56, { fit: 0.56, anchor: [0, 1] }), under(0.9)] },
  // ---- garden: a tall photo running off the edge, and a cameo beside it
  { id: 'border-cameo', name: 'Edge photo and cameo', scope: 'page', imageCount: 2, mirrorOnLeft: true, slots: [bleed(0.54, 0, 0.46, 1), img(0, 0.2, 0.46, 0.56, { fit: 0.76 })] },
  // ---- deco: strips, and a double gold frame
  { id: 'triptych', name: 'Triptych', scope: 'page', imageCount: 3, slots: [panel('accent', 0.3195, 0, 0.003, 1), panel('accent', 0.6775, 0, 0.003, 1), img(0, 0, 0.285, 1), img(0.3575, 0, 0.285, 1), img(0.715, 0, 0.285, 1)] },
  { id: 'deco-frame', name: 'Framed plate', scope: 'page', imageCount: 1, slots: [panel('outline', 0, 0, 1, 1), panel('outline', 0.02, 0.02, 0.96, 0.96), img(0.06, 0.06, 0.88, 0.88)] },
  // ---- edge-to-edge tiles
  { id: 'tiles-four', name: 'Four tiles, edge to edge', scope: 'page', imageCount: 4, mirrorOnLeft: true, slots: [bleed(0, 0, 0.56, 0.6), bleed(0.56, 0, 0.44, 0.38), bleed(0.56, 0.38, 0.44, 0.62), bleed(0, 0.6, 0.56, 0.4)] },
  { id: 'tiles-five', name: 'Five tiles, edge to edge', scope: 'page', imageCount: 5, mirrorOnLeft: true, slots: [bleed(0, 0, 0.62, 0.62), bleed(0.62, 0, 0.38, 0.31), bleed(0.62, 0.31, 0.38, 0.31), bleed(0, 0.62, 0.38, 0.38), bleed(0.38, 0.62, 0.62, 0.38)] },
  { id: 'tiles-two', name: 'Two tiles, edge to edge', scope: 'page', imageCount: 2, slots: [bleed(0, 0, 1, 0.5), bleed(0, 0.5, 1, 0.5)] },
  // ---- colour panels, with photos set into them or straddling an edge
  { id: 'block-full', name: 'Photo on a colour page', scope: 'page', imageCount: 1, slots: [panel('accent', 0, 0, 1, 1, { box: 'bleed' }), img(0.1, 0.1, 0.8, 0.8, { fit: 1 })] },
  { id: 'block-side', name: 'Two over a colour edge', scope: 'page', imageCount: 2, mirrorOnLeft: true, slots: [panel('soft', 0.5, 0, 0.5, 1, { box: 'bleed' }), img(0.12, 0.02, 0.76, 0.47, { fit: 1.45, anchor: [0.5, 1] }), img(0.12, 0.51, 0.76, 0.47, { fit: 1.45, anchor: [0.5, 0] })] },
  { id: 'block-foot', name: 'Photo over a colour foot', scope: 'page', imageCount: 1, slots: [panel('accent', 0, 0.6, 1, 0.4, { box: 'bleed' }), img(0, 0.04, 1, 0.72), headline(0, 0.82, 1, 0.18, 0.95, { tone: 'onAccent' })] },
  // ---- film
  { id: 'film-strips', name: 'Two film strips', scope: 'page', imageCount: 6, slots: [0.07, 0.53].flatMap((y) => [panel('soft', 0, y, 1, 0.035, { box: 'bleed', shape: 'film' }), panel('soft', 0, y + 0.365, 1, 0.035, { box: 'bleed', shape: 'film' }), ...[0, 1, 2].map((i) => bleed(i / 3, y + 0.047, 1 / 3, 0.306))]) },
  { id: 'film-frame', name: 'One film frame', scope: 'page', imageCount: 1, slots: [panel('soft', 0, 0.07, 1, 0.035, { box: 'bleed', shape: 'film' }), panel('soft', 0, 0.895, 1, 0.035, { box: 'bleed', shape: 'film' }), bleed(0, 0.117, 1, 0.766)] },
  // ---- stark: half the page, half the paper
  { id: 'half-low', name: 'Lower half, to the edge', scope: 'page', imageCount: 1, slots: [bleed(0, 0.44, 1, 0.56), headline(0, 0, 0.95, 0.28, 1.6), txt('caption', 0, 0.32, 1, 0.06, { align: 'left', keepAlign: true, prompt: CAPTION })] },
  { id: 'half-outer', name: 'Outer half, to the edge', scope: 'page', imageCount: 1, mirrorOnLeft: true, slots: [bleed(0.46, 0, 0.54, 1), kicker(0, 0, 0.36), txt('caption', 0, 0.86, 0.38, 0.12, { align: 'left', keepAlign: true, prompt: CAPTION })] },
  // ---- title pages
  { id: 'title-small', name: 'Title with a small photo', scope: 'page', imageCount: 1, special: 'title', slots: [img(0.1, 0.06, 0.8, 0.48, { fit: 'photo', anchor: [0.5, 1] }), txt('title', 0, 0.6, 1, 0.14), txt('subtitle', 0, 0.76, 1, 0.06)] },
  { id: 'title-edge', name: 'Title under an edge photo', scope: 'page', imageCount: 1, special: 'title', slots: [bleed(0, 0, 1, 0.66), txt('title', 0, 0.76, 1, 0.14), txt('subtitle', 0, 0.91, 1, 0.06)] },
];

// Editions: the pages of the coffee-table books. Each book's share one idea, and nobody else's.
const FULL: Edges = ['top', 'outer', 'bottom', 'inner'];
/** A colour filling the page. */
const flood = (fill: NonNullable<SlotDef['fill']>): SlotDef => panel(fill, 0, 0, 1, 1, { to: FULL });
const cover = (extra: Partial<SlotDef> = {}): SlotDef => ph(0, 0, 1, 1, FULL, extra);
const rule = (y: number, h = 0.008, x = 0, w = 1): SlotDef => panel('ink', x, y, w, h);
/** Vertical stripes across the top of the page, like an awning. */
const awning = (h: number): SlotDef[] => Array.from({ length: 5 }, (_, i) => panel('accent', i * 0.2, 0, 0.1, h, { box: 'bleed' }));
const numbers = Array.from({ length: 20 }, (_, i) => String(i + 1).padStart(2, '0'));
const figures = Array.from({ length: 40 }, (_, i) => `Fig. ${i + 1}`);

/** A vermilion seal with the book's initials. */
const seal = (x: number, y: number, size: number): SlotDef[] => [
  panel('accent', x, y, size, size, { fit: 1, shape: 'rounded' }),
  txt('label', x, y + size * 0.3, size, size * 0.5, { auto: 'initials', tone: 'onAccent', flush: true, size: 1.3, fit: 2 }),
];
/** Words turned on their side, in a column. */
const side = (key: string, x: number, y: number, w: number, h: number, prompt: string | string[], extra: Partial<SlotDef> = {}): SlotDef => tx(key, 'caption', x, y, w, h, prompt, { turn: 90, ...extra });

// Shared quiet pages: what any book needs between its loud ones, in its own type and colours.
const PACING: LayoutTemplate[] = [
  { id: 'ed-breath', name: 'One photo and air', scope: 'page', imageCount: 1, slots: [ph(0.18, 0.16, 0.64, 0.56, undefined, { fit: 'photo', anchor: [0.5, 1] }), note(0.18, 0.76, 0.64, 0.1)] },
  { id: 'ed-row', name: 'Row of four', scope: 'page', imageCount: 4, slots: [...[0, 1, 2, 3].map((i) => ph(i * 0.2575, 0.42, 0.2275, 0.3)), note(0, 0.76, 0.6, 0.12)] },
  { id: 'ed-detail', name: 'Two details', scope: 'page', imageCount: 2, slots: [ph(0, 0.22, 0.485, 0.485), ph(0.515, 0.22, 0.485, 0.485), note(0, 0.74, 0.6, 0.12)] },
  { id: 'ed-essay', name: 'Essay', scope: 'page', imageCount: 1, slots: [kicker(0, 0, 0.6), headline(0, 0.06, 1, 0.22, 1.3), tx('intro', 'body', 0, 0.32, 0.485, 0.36, 'Start with where you were, and why. What did it smell like, sound like? Who was there, and who would have loved it? Write it the way you would tell it at dinner.'), tx('more', 'body', 0.515, 0.32, 0.485, 0.36, 'Then the part you will want to remember in twenty years: the wrong turn, the long lunch, the thing someone said that everyone still repeats.'), ph(0, 0.72, 1, 0.28, ['outer', 'inner', 'bottom'])] },
  { id: 'ed-corner', name: 'Small, high corner', scope: 'page', imageCount: 1, mirrorOnLeft: true, slots: [ph(0.5, 0, 0.5, 0.42, undefined, { fit: 'photo', anchor: [1, 0] }), note(0.5, 0.45, 0.5, 0.1)] },
];

const EDITIONS: LayoutTemplate[] = [
  // ---- Swiss: a hard grid hung from thick rules, with numerals as big as the photos
  { id: 'sw-number', name: 'Swiss numeral', scope: 'page', imageCount: 1, slots: [tx('number', 'title', 0, 0.03, 1, 0.5, numbers, { size: 6, tone: 'accent' }), rule(0.55), tx('headline', 'heading', 0, 0.585, 0.47, 0.2, HEADLINES, { size: 1.1 }), note(0, 0.86, 0.42, 0.12), ph(0.5, 0.585, 0.5, 0.415)] },
  { id: 'sw-hang', name: 'Swiss hanging columns', scope: 'page', imageCount: 3, slots: [rule(0.05), ph(0, 0.085, 0.32, 0.68), ph(0.34, 0.085, 0.32, 0.4), ph(0.68, 0.085, 0.32, 0.54), note(0.34, 0.51, 0.3, 0.12), headline(0, 0.8, 1, 0.2, 1.3, { foot: true })] },
  { id: 'sw-red', name: 'Swiss colour page', scope: 'page', imageCount: 1, mirrorOnLeft: true, slots: [flood('accent'), ph(0.5, 0, 0.5, 0.46, ['top', 'outer']), headline(0, 0.5, 1, 0.5, 2.4, { tone: 'onAccent', foot: true })] },
  { id: 'sw-split', name: 'Swiss split', scope: 'page', imageCount: 2, mirrorOnLeft: true, slots: [ph(0.34, 0, 0.66, 0.655, ['top', 'outer']), ph(0.34, 0.67, 0.32, 0.33, ['bottom']), panel('accent', 0.68, 0.67, 0.32, 0.33, { to: ['outer', 'bottom'] }), rule(0.05, 0.008, 0, 0.31), tx('headline', 'heading', 0, 0.085, 0.31, 0.4, HEADLINES, { size: 1 }), note(0, 0.67, 0.3, 0.2)] },
  // ---- Tabloid: heavy black frames, and headlines that shout
  { id: 'tb-front', name: 'Front page', scope: 'page', imageCount: 1, slots: [panel('ink', 0, 0, 1, 0.075, { to: ['top', 'outer', 'inner'] }), kicker(0, 0.015, 0.8, { tone: 'paper' }), headline(0, 0.11, 1, 0.42, 3, { foot: true }), ph(0, 0.56, 1, 0.44, undefined, { inkMm: 1.8 })] },
  { id: 'tb-grid', name: 'Four and a shout', scope: 'page', imageCount: 4, slots: [ph(0, 0, 0.49, 0.49, undefined, { inkMm: 1.8 }), ph(0.51, 0, 0.49, 0.49, undefined, { inkMm: 1.8 }), ph(0, 0.51, 0.49, 0.49, undefined, { inkMm: 1.8 }), ph(0.51, 0.51, 0.49, 0.49, undefined, { inkMm: 1.8 }), panel('accent', 0.16, 0.41, 0.68, 0.18), headline(0.2, 0.43, 0.6, 0.14, 1.2, { tone: 'onAccent', align: 'center' })] },
  { id: 'tb-bleed', name: 'Photo with a label', scope: 'page', imageCount: 1, slots: [cover(), panel('ink', 0, 0.68, 0.86, 0.32, { to: ['outer', 'bottom'] }), headline(0.03, 0.71, 0.78, 0.27, 1.7, { tone: 'paper' })], mirrorOnLeft: true },
  { id: 'tb-side', name: 'Headline up the side', scope: 'page', imageCount: 2, mirrorOnLeft: true, slots: [panel('accent', 0.72, 0, 0.28, 1, { to: ['top', 'outer', 'bottom'] }), headline(0.39, 0.41, 0.94, 0.18, 1.9, { rotationDeg: 90, tone: 'onAccent' }), ph(0, 0, 0.68, 0.49, undefined, { inkMm: 1.8 }), ph(0, 0.51, 0.68, 0.49, undefined, { inkMm: 1.8 })] },
  // ---- Riviera: pages flooded with hot colour, awnings and a low sun
  { id: 'rv-mat', name: 'Colour mat', scope: 'page', imageCount: 1, slots: [flood('accent'), ph(0, 0, 1, 1)] },
  { id: 'rv-postcard', name: 'Colour mat and a headline', scope: 'page', imageCount: 1, slots: [flood('accent2'), ph(0, 0, 1, 0.66), headline(0, 0.7, 1, 0.3, 1.7, { tone: 'onAccent2', align: 'center' })] },
  { id: 'rv-sun', name: 'Behind a low sun', scope: 'page', imageCount: 1, slots: [flood('accent3'), panel('accent', 0.14, 0, 0.72, 0.72, { shape: 'circle', fit: 1 }), ph(0, 0.36, 1, 0.42, ['outer', 'inner']), headline(0, 0.82, 1, 0.18, 1.1, { tone: 'onAccent3', align: 'center' })] },
  { id: 'rv-awning', name: 'Under an awning', scope: 'page', imageCount: 2, slots: [...awning(0.16), ph(0, 0.2, 0.485, 0.56), ph(0.515, 0.2, 0.485, 0.56), headline(0, 0.8, 1, 0.2, 1.2, { align: 'center' })] },
  // ---- Cinema: widescreen stills, subtitles and title cards
  { id: 'cn-still', name: 'Widescreen still', scope: 'page', imageCount: 1, slots: [tx('take', 'label', 0, 0, 0.5, 0.05, numbers.map((n) => `Scene ${n}`), { tone: 'muted' }), ph(0, 0.2, 1, 0.56, ['outer', 'inner']), txt('caption', 0.1, 0.81, 0.8, 0.1, { flush: true, prompt: ['— Where are we going?', '— You’ll see when we get there.', '— One more, before the light goes.', '— Nobody move.'], tone: 'accent', italic: true, size: 1 })] },
  { id: 'cn-card', name: 'Title card', scope: 'page', imageCount: 1, slots: [headline(0, 0.2, 1, 0.34, 2, { align: 'center' }), panel('accent', 0.44, 0.58, 0.12, 0.005), tx('intro', 'label', 0.1, 0.62, 0.8, 0.06, 'Place, month, year', { align: 'center' }), ph(0, 0.76, 1, 0.24, ['outer', 'inner', 'bottom'])] },
  { id: 'cn-board', name: 'Storyboard', scope: 'page', imageCount: 3, slots: [0, 1, 2].flatMap((i) => [ph(0, i * 0.345, 0.62, 0.31), tx(`take${i + 1}`, 'label', 0.67, i * 0.345, 0.33, 0.05, `Shot ${i + 1}`, { tone: 'accent' }), tx(`shot${i + 1}`, 'body', 0.67, i * 0.345 + 0.06, 0.33, 0.22, ['Wide. We arrive.', 'Close. Nobody’s ready.', 'Cut to the sea.'][i])]) },
  // ---- Tokyo: space as a material (ma). Small photos placed off centre, captions turned on their side and read
  // top to bottom, a vermilion seal, indigo mounts like a hanging scroll, manuscript-paper grids, picture-scroll
  // sequences, curtains of photos, and hard black-and-white like a Shinjuku street book.
  { id: 'jp-ma', name: 'Ma', scope: 'page', imageCount: 1, mirrorOnLeft: true, slots: [ph(0.3, 0.42, 0.48, 0.42, undefined, { fit: 'photo', anchor: [0, 1] }), side('caption', 0.86, 0.42, 0.06, 0.42, CAPTION), ...seal(0.86, 0.88, 0.07)] },
  { id: 'jp-scroll', name: 'Hanging scroll', scope: 'page', imageCount: 1, slots: [panel('accent2', 0.3, 0.02, 0.4, 0.035), ph(0.34, 0.055, 0.32, 0.82), panel('accent2', 0.3, 0.875, 0.4, 0.035), side('caption', 0.76, 0.1, 0.05, 0.6, CAPTION)] },
  { id: 'jp-genko', name: 'Manuscript paper', scope: 'page', imageCount: 1, mirrorOnLeft: true, slots: [ph(0, 0, 0.44, 1, ['top', 'bottom', 'inner']), ...Array.from({ length: 9 }, (_, i) => panel('soft', 0.52 + i * 0.0597, 0.08, 0.0018, 0.84)), panel('soft', 0.52, 0.08, 0.48, 0.0018), panel('soft', 0.52, 0.92, 0.48, 0.0018), side('intro', 0.53, 0.1, 0.46, 0.8, ['We arrived as the shops were opening, and walked until the lanterns came on. Nobody was in a hurry, so neither were we.'], { role: 'body' }), ...seal(0.53, 0.94, 0.05)] },
  { id: 'jp-emaki', name: 'Picture scroll', scope: 'page', imageCount: 4, slots: [panel('accent', 0, 0.355, 1, 0.003), ...[0, 1, 2, 3].map((i) => ph(i * 0.2575, 0.38, 0.2275, 0.3)), ...[0, 1, 2, 3].map((i) => txt('label', i * 0.2575, 0.7, 0.2275, 0.04, { fixed: String(i + 1), align: 'left', flush: true, tone: 'accent' })), note(0, 0.8, 0.5, 0.1)] },
  { id: 'jp-index', name: 'Numbered entries', scope: 'page', imageCount: 6, slots: [kicker(0, 0, 0.6), rule(0.045, 0.002), ...Array.from({ length: 6 }, (_, i) => {
    const [x, y] = [(i % 2) * 0.515, 0.075 + Math.floor(i / 2) * 0.31];
    return [ph(x, y, 0.485, 0.27), panel('accent', x + 0.01, y + 0.012, 0.055, 0.055, { shape: 'circle', fit: 1 }), txt('label', x + 0.01, y + 0.022, 0.055, 0.04, { fixed: String(i + 1), tone: 'white', flush: true, fit: 1 })];
  }).flat()] },
  { id: 'jp-mon', name: 'Crest', scope: 'page', imageCount: 1, mirrorOnLeft: true, slots: [panel('outline', 0.08, 0.14, 0.66, 0.66, { shape: 'circle', fit: 1 }), ph(0.12, 0.18, 0.58, 0.58, undefined, { fit: 1, mask: 'circle' }), side('headline', 0.84, 0.14, 0.1, 0.66, HEADLINES, { role: 'heading', size: 1.1 })] },
  { id: 'jp-street', name: 'Street, black and white', scope: 'page', imageCount: 1, slots: [cover({ look: 'bw' })] },
  { id: 'jp-horizon', name: 'Long scroll', scope: 'spread', imageCount: 2, slots: [ph(0, 0.36, 1, 0.24, ['left', 'right']), ph(0.06, 0.66, 0.2, 0.24, undefined, { page: 'right', fit: 'photo', anchor: [0, 0] }), side('caption', 0.88, 0.04, 0.06, 0.28, CAPTION, { page: 'left' })] },
  { id: 'jp-street-two', name: 'Two, black and white', scope: 'page', imageCount: 2, mirrorOnLeft: true, slots: [ph(0, 0, 1, 0.56, ['top', 'outer', 'inner'], { look: 'bw' }), ph(0.38, 0.62, 0.62, 0.38, ['outer', 'bottom'], { look: 'bw' }), side('caption', 0, 0.62, 0.05, 0.34, CAPTION)] },
  { id: 'jp-asym', name: 'Off balance', scope: 'page', imageCount: 2, mirrorOnLeft: true, slots: [ph(0, 0.08, 0.6, 0.48), rule(0.62, 0.002, 0.64, 0.36), ph(0.7, 0.66, 0.3, 0.24, undefined, { fit: 'photo', anchor: [1, 0] }), side('caption', 0.62, 0.08, 0.05, 0.48, CAPTION)] },
  { id: 'jp-obi', name: 'Indigo band', scope: 'page', imageCount: 1, mirrorOnLeft: true, slots: [panel('accent2', 0.82, 0, 0.18, 1, { to: ['top', 'outer', 'bottom'] }), side('headline', 0.85, 0.06, 0.12, 0.76, HEADLINES, { tone: 'onAccent2', size: 1.6 }), ...seal(0.86, 0.86, 0.1), ph(0, 0.14, 0.74, 0.7)] },
  { id: 'jp-noren', name: 'Curtain', scope: 'page', imageCount: 3, slots: [rule(0.05, 0.005), ph(0, 0.065, 0.32, 0.6), ph(0.34, 0.065, 0.32, 0.72), ph(0.68, 0.065, 0.32, 0.52), side('caption', 0.69, 0.62, 0.05, 0.3, CAPTION)] },
  { id: 'jp-pair-ma', name: 'Far apart', scope: 'page', imageCount: 2, slots: [ph(0, 0.04, 0.36, 0.32, undefined, { fit: 'photo', anchor: [0, 0] }), ph(0.62, 0.58, 0.38, 0.34, undefined, { fit: 'photo', anchor: [1, 1] }), side('caption', 0.4, 0.04, 0.05, 0.32, CAPTION)] },
  // ---- XXL: photos to every edge, and type that nearly fills them
  { id: 'xl-foot', name: 'Giant type, at the foot', scope: 'page', imageCount: 1, slots: [cover({ shade: 'bottom' }), headline(0, 0.4, 1, 0.6, 4, { tone: 'white', foot: true })] },
  { id: 'xl-head', name: 'Giant type, at the top', scope: 'page', imageCount: 1, slots: [cover({ shade: 'top' }), headline(0, 0, 1, 0.6, 4, { tone: 'white' })] },
  { id: 'xl-volt', name: 'Giant type on colour', scope: 'page', imageCount: 1, mirrorOnLeft: true, slots: [flood('accent'), headline(0, 0, 1, 0.5, 3.4, { tone: 'onAccent' }), ph(0.3, 0.52, 0.7, 0.48, ['outer', 'bottom'])] },
  { id: 'xl-pair', name: 'Two, edge to edge', scope: 'page', imageCount: 2, slots: [ph(0, 0, 1, 0.5, ['top', 'outer', 'inner']), ph(0, 0.5, 1, 0.5, ['bottom', 'outer', 'inner'])] },
  // ---- Modular: sixteen squares of photo, colour and circle
  { id: 'md-big', name: 'Nine squares and colour', scope: 'page', imageCount: 1, mirrorOnLeft: true, slots: [bleed(0, 0, 0.75, 0.75), panel('accent', 0.75, 0, 0.25, 0.5, { box: 'bleed' }), panel('accent3', 0.75, 0.5, 0.25, 0.25, { box: 'bleed' }), panel('ink', 0, 0.75, 0.75, 0.25, { box: 'bleed' }), panel('accent2', 0.75, 0.75, 0.25, 0.25, { box: 'bleed' }), panel('paper', 0.775, 0.775, 0.2, 0.2, { box: 'bleed', shape: 'circle', fit: 1 }), headline(0.02, 0.79, 0.68, 0.2, 1.2, { tone: 'paper' })].map((x) => ({ ...x, flush: true })) },
  { id: 'md-quarters', name: 'Quarters', scope: 'page', imageCount: 2, mirrorOnLeft: true, slots: [bleed(0, 0, 0.5, 0.5), panel('accent3', 0.5, 0, 0.5, 0.5, { box: 'bleed' }), panel('accent', 0.55, 0.05, 0.4, 0.4, { box: 'bleed', shape: 'circle', fit: 1 }), panel('accent2', 0, 0.5, 0.5, 0.5, { box: 'bleed' }), headline(0, 0.56, 0.42, 0.4, 1.1, { tone: 'onAccent2' }), bleed(0.5, 0.5, 0.5, 0.5)].map((x) => ({ ...x, flush: true })) },
  { id: 'md-stack', name: 'Photos and blocks', scope: 'page', imageCount: 3, mirrorOnLeft: true, slots: [bleed(0, 0, 0.5, 0.5), bleed(0.5, 0, 0.5, 0.25), panel('accent', 0.5, 0.25, 0.25, 0.25, { box: 'bleed' }), panel('accent3', 0.75, 0.25, 0.25, 0.25, { box: 'bleed', shape: 'circle', fit: 1 }), panel('accent2', 0, 0.5, 0.25, 0.5, { box: 'bleed' }), bleed(0.25, 0.5, 0.75, 0.5)].map((x) => ({ ...x, flush: true })) },
  { id: 'md-disc', name: 'Photo under a disc', scope: 'page', imageCount: 1, mirrorOnLeft: true, slots: [bleed(0, 0, 1, 1), panel('accent', 0.4, 0.4, 0.6, 0.6, { shape: 'circle', fit: 1 }), headline(0.52, 0.58, 0.4, 0.3, 0.9, { tone: 'onAccent', align: 'center' })].map((x) => ({ ...x, flush: true })) },
  // ---- Catalogue: figures, notes in the margin, and one fine line
  { id: 'cg-figure', name: 'Figure and margin note', scope: 'page', imageCount: 1, mirrorOnLeft: true, slots: [rule(0, 0.0018), tx('figure', 'label', 0.78, 0.025, 0.22, 0.05, figures, { tone: 'accent' }), note(0.78, 0.075, 0.22, 0.4), ph(0, 0.03, 0.74, 0.97)] },
  { id: 'cg-mat', name: 'On the gallery wall', scope: 'page', imageCount: 1, slots: [flood('accent2'), ph(0.06, 0.04, 0.88, 0.8, undefined, { fit: 'photo' }), tx('figure', 'label', 0, 0.9, 0.2, 0.05, figures, { tone: 'accent' }), note(0.22, 0.9, 0.6, 0.1)] },
  { id: 'cg-plates', name: 'Three figures', scope: 'page', imageCount: 3, mirrorOnLeft: true, slots: [rule(0, 0.0018), tx('figure', 'label', 0.78, 0.025, 0.22, 0.05, figures, { tone: 'accent' }), note(0.78, 0.075, 0.22, 0.3), ph(0, 0.03, 0.74, 0.48), ph(0, 0.53, 0.36, 0.34), ph(0.38, 0.53, 0.36, 0.34), tx('intro', 'caption', 0.78, 0.53, 0.22, 0.34, 'b, c  The same place, a little later.')] },
  { id: 'cg-essay', name: 'Essay opening', scope: 'page', imageCount: 1, slots: [rule(0, 0.0018), headline(0, 0.06, 0.9, 0.36, 1.5), tx('intro', 'body', 0, 0.5, 0.5, 0.4, INTRO), ph(0.62, 0.5, 0.38, 0.36)] },
  { id: 'cg-sheet', name: 'Index of plates', scope: 'page', imageCount: 6, slots: [rule(0, 0.0018), tx('figure', 'label', 0, 0.025, 0.5, 0.05, figures, { tone: 'accent' }), ...Array.from({ length: 6 }, (_, i) => ph((i % 3) * 0.345, 0.1 + Math.floor(i / 3) * 0.41, 0.31, 0.36)), note(0, 0.91, 0.6, 0.08)] },
  // ---- title pages
  { id: 'ti-swiss', name: 'Swiss title', scope: 'page', imageCount: 1, special: 'title', slots: [txt('title', 0, 0.02, 1, 0.42, { align: 'left', size: 2.6 }), txt('subtitle', 0, 0.465, 0.6, 0.05, { align: 'left' }), panel('accent', 0, 0.54, 0.5, 0.46, { to: ['inner', 'bottom'] }), ph(0.5, 0.54, 0.5, 0.46, ['outer', 'bottom'])] },
  { id: 'ti-tabloid', name: 'Tabloid title', scope: 'page', imageCount: 1, special: 'title', slots: [panel('ink', 0, 0, 1, 0.075, { to: ['top', 'outer', 'inner'] }), txt('subtitle', 0, 0.018, 1, 0.05, { align: 'left', tone: 'paper' }), txt('title', 0, 0.11, 1, 0.42, { align: 'left', size: 3.4, foot: true }), ph(0, 0.56, 1, 0.44, undefined, { inkMm: 1.8 })] },
  { id: 'ti-riviera', name: 'Riviera title', scope: 'page', imageCount: 1, special: 'title', slots: [...awning(0.2), txt('title', 0, 0.25, 1, 0.2, { size: 2 }), txt('subtitle', 0, 0.47, 1, 0.05), ph(0.14, 0.56, 0.72, 0.44)] },
  { id: 'ti-cinema', name: 'Opening title', scope: 'page', imageCount: 1, special: 'title', slots: [txt('title', 0, 0.16, 1, 0.3, { size: 2.2, foot: true }), panel('accent', 0.44, 0.5, 0.12, 0.005), txt('subtitle', 0, 0.54, 1, 0.05, { tone: 'accent' }), ph(0, 0.7, 1, 0.3, ['outer', 'inner', 'bottom'])] },
  { id: 'ti-tokyo', name: 'Seal title', scope: 'page', imageCount: 1, special: 'title', slots: [txt('title', 0.72, 0.06, 0.22, 0.78, { turn: 90, size: 1.6, align: 'left' }), ...seal(0.76, 0.88, 0.09), ph(0, 0.5, 0.5, 0.38, undefined, { fit: 'photo', anchor: [0, 1] }), txt('subtitle', 0, 0.91, 0.5, 0.04, { align: 'left' })] },
  { id: 'ti-xxl', name: 'Giant title', scope: 'page', imageCount: 1, special: 'title', slots: [flood('accent'), txt('title', 0, 0, 1, 0.48, { align: 'left', size: 4.5, tone: 'onAccent' }), ph(0, 0.5, 1, 0.5, ['inner', 'outer', 'bottom'])] },
  { id: 'ti-modular', name: 'Modular title', scope: 'page', imageCount: 1, special: 'title', slots: [panel('ink', 0, 0, 1, 0.5, { box: 'bleed' }), txt('title', 0.02, 0.06, 0.9, 0.32, { align: 'left', size: 2, tone: 'paper' }), panel('accent', 0, 0.5, 0.25, 0.25, { box: 'bleed' }), panel('accent3', 0.025, 0.775, 0.2, 0.2, { box: 'bleed', shape: 'circle', fit: 1 }), { ...bleed(0.25, 0.5, 0.75, 0.5), flush: true }] },
  { id: 'ti-catalogue', name: 'Catalogue title', scope: 'page', imageCount: 1, special: 'title', slots: [rule(0, 0.0018), txt('subtitle', 0, 0.025, 0.6, 0.05, { align: 'left', tone: 'accent' }), txt('title', 0, 0.1, 1, 0.36, { align: 'left', size: 2 }), ph(0.38, 0.5, 0.62, 0.5, undefined, { fit: 'photo', anchor: [1, 1] })] },
];

export const TEMPLATES: LayoutTemplate[] = [
  // ---- one photo
  { id: 'full-bleed', name: 'Full bleed', scope: 'page', imageCount: 1, slots: [img(0, 0, 1, 1, { box: 'bleed' })] },
  { id: 'single-margin', name: 'Single, margins', scope: 'page', imageCount: 1, slots: [img(0, 0, 1, 1)] },
  {
    id: 'single-captioned', name: 'Single with caption', scope: 'page', imageCount: 1,
    slots: [img(0, 0, 1, 0.88), txt('caption', 0, 0.92, 1, 0.08, { align: 'left' })],
  },
  {
    id: 'single-small', name: 'Single, quiet', scope: 'page', imageCount: 1,
    slots: [img(0.14, 0.16, 0.72, 0.56), txt('caption', 0.14, 0.76, 0.72, 0.06)],
  },
  {
    id: 'single-offset', name: 'Single, offset', scope: 'page', imageCount: 1, mirrorOnLeft: true,
    slots: [img(0.3, 0, 0.7, 0.74), txt('caption', 0.3, 0.8, 0.7, 0.06, { align: 'left' })],
  },
  // ---- photo and a paragraph
  {
    id: 'story-below', name: 'Photo over a story', scope: 'page', imageCount: 1,
    slots: [img(0, 0, 1, 0.62), txt('label', 0, 0.67, 1, 0.04, { align: 'left' }), txt('body', 0, 0.72, 1, 0.28, { align: 'left' })],
  },
  {
    id: 'story-beside', name: 'Photo beside a story', scope: 'page', imageCount: 1, mirrorOnLeft: true,
    slots: [img(0, 0, 0.58, 1), txt('label', 0.64, 0.08, 0.36, 0.04, { align: 'left', keepAlign: true }), txt('body', 0.64, 0.14, 0.36, 0.8, { align: 'left', keepAlign: true })],
  },
  {
    id: 'story-duo', name: 'Two photos over a story', scope: 'page', imageCount: 2,
    slots: [img(0, 0, 0.5, 0.54), img(0.5, 0, 0.5, 0.54), txt('label', 0, 0.6, 1, 0.04, { align: 'left' }), txt('body', 0, 0.65, 1, 0.35, { align: 'left' })],
  },
  // ---- two
  { id: 'duo-columns', name: 'Two columns', scope: 'page', imageCount: 2, slots: [img(0, 0, 0.5, 1), img(0.5, 0, 0.5, 1)] },
  { id: 'duo-rows', name: 'Two rows', scope: 'page', imageCount: 2, slots: [img(0, 0, 1, 0.5), img(0, 0.5, 1, 0.5)] },
  {
    id: 'duo-stagger', name: 'Two, staggered', scope: 'page', imageCount: 2, mirrorOnLeft: true,
    slots: [img(0, 0, 0.62, 0.47), img(0.38, 0.53, 0.62, 0.47)],
  },
  // ---- three
  {
    id: 'trio-hero-left', name: 'Three, hero left', scope: 'page', imageCount: 3, mirrorOnLeft: true,
    slots: [img(0, 0, 0.62, 1), img(0.62, 0, 0.38, 0.5), img(0.62, 0.5, 0.38, 0.5)],
  },
  {
    id: 'trio-hero-top', name: 'Three, hero top', scope: 'page', imageCount: 3,
    slots: [img(0, 0, 1, 0.6), img(0, 0.6, 0.5, 0.4), img(0.5, 0.6, 0.5, 0.4)],
  },
  {
    id: 'trio-columns', name: 'Three columns', scope: 'page', imageCount: 3,
    slots: [img(0, 0, 1 / 3, 1), img(1 / 3, 0, 1 / 3, 1), img(2 / 3, 0, 1 / 3, 1)],
  },
  // ---- four to six
  {
    id: 'quad-grid', name: 'Grid of four', scope: 'page', imageCount: 4,
    slots: [img(0, 0, 0.5, 0.5), img(0.5, 0, 0.5, 0.5), img(0, 0.5, 0.5, 0.5), img(0.5, 0.5, 0.5, 0.5)],
  },
  {
    id: 'quad-hero', name: 'Four, hero top', scope: 'page', imageCount: 4,
    slots: [img(0, 0, 1, 0.6), img(0, 0.6, 1 / 3, 0.4), img(1 / 3, 0.6, 1 / 3, 0.4), img(2 / 3, 0.6, 1 / 3, 0.4)],
  },
  {
    id: 'five-mosaic', name: 'Mosaic of five', scope: 'page', imageCount: 5,
    slots: [
      img(0, 0, 0.6, 0.5), img(0.6, 0, 0.4, 0.5),
      img(0, 0.5, 1 / 3, 0.5), img(1 / 3, 0.5, 1 / 3, 0.5), img(2 / 3, 0.5, 1 / 3, 0.5),
    ],
  },
  {
    id: 'six-grid', name: 'Grid of six', scope: 'page', imageCount: 6,
    slots: [
      img(0, 0, 0.5, 1 / 3), img(0.5, 0, 0.5, 1 / 3),
      img(0, 1 / 3, 0.5, 1 / 3), img(0.5, 1 / 3, 0.5, 1 / 3),
      img(0, 2 / 3, 0.5, 1 / 3), img(0.5, 2 / 3, 0.5, 1 / 3),
    ],
  },
  // ---- scrapbook: tilted prints, deliberately overlapping
  {
    id: 'scrap-single', name: 'Scrapbook single', scope: 'page', imageCount: 1,
    slots: [img(0.06, 0.06, 0.88, 0.72, { rotationDeg: -2 }), txt('caption', 0.1, 0.84, 0.8, 0.1, { rotationDeg: -1 })],
  },
  {
    id: 'scrap-duo', name: 'Scrapbook pair', scope: 'page', imageCount: 2,
    slots: [
      img(0, 0.02, 0.66, 0.5, { rotationDeg: -3 }),
      img(0.34, 0.44, 0.66, 0.5, { rotationDeg: 2.5 }),
      txt('caption', 0, 0.68, 0.36, 0.12, { rotationDeg: -4, align: 'left' }),
    ],
  },
  {
    id: 'scrap-trio', name: 'Scrapbook trio', scope: 'page', imageCount: 3,
    slots: [
      img(0, 0, 0.58, 0.42, { rotationDeg: -3 }),
      img(0.42, 0.22, 0.58, 0.42, { rotationDeg: 3.5 }),
      img(0.06, 0.56, 0.58, 0.42, { rotationDeg: -1.5 }),
      txt('caption', 0.66, 0.74, 0.34, 0.1, { rotationDeg: 3 }),
    ],
  },
  {
    id: 'scrap-quad', name: 'Scrapbook four', scope: 'page', imageCount: 4,
    slots: [
      img(0, 0, 0.52, 0.47, { rotationDeg: -2.5 }),
      img(0.48, 0.03, 0.52, 0.47, { rotationDeg: 2 }),
      img(0.02, 0.52, 0.52, 0.47, { rotationDeg: 1.5 }),
      img(0.47, 0.5, 0.52, 0.47, { rotationDeg: -3 }),
    ],
  },
  // ---- special pages
  {
    id: 'title-photo', name: 'Title with photo', scope: 'page', imageCount: 1, special: 'title',
    slots: [img(0, 0, 1, 0.68), txt('title', 0, 0.75, 1, 0.13), txt('subtitle', 0, 0.9, 1, 0.06)],
  },
  {
    id: 'title-text', name: 'Title page', scope: 'page', imageCount: 0, special: 'title',
    slots: [txt('title', 0, 0.38, 1, 0.14), txt('subtitle', 0, 0.54, 1, 0.06)],
  },
  {
    id: 'chapter-divider', name: 'Chapter divider', scope: 'page', imageCount: 0, special: 'divider',
    slots: [txt('heading', 0, 0.42, 1, 0.1), txt('subtitle', 0, 0.54, 1, 0.06)],
  },
  ...DESIGNED,
  ...MAGAZINE,
  ...EDITIONS,
  ...PACING,
  // ---- whole spread
  { id: 'panorama', name: 'Panorama across spread', scope: 'spread', imageCount: 1, slots: [img(0, 0, 1, 1, { box: 'bleed' })] },
  ...MAGAZINE_SPREADS.flatMap((t) => [t, turned(t)]),
  // Editions (validated in the Design Lab; see src/core/editions.ts)
  ...EDITION_LAYOUTS,
];

export function template(id: string): LayoutTemplate | undefined {
  return TEMPLATES.find((t) => t.id === id);
}

export function pageTemplatesFor(count: number): LayoutTemplate[] {
  return TEMPLATES.filter((t) => t.scope === 'page' && !t.special && t.imageCount === count);
}

/** Both pages' content boxes as one, across the fold. */
function spreadContentRect(settings: BookSettings, style: BookStyle): Rect {
  const l = pageContentRect('left', settings, style);
  const r = pageContentRect('right', settings, style);
  return { x: l.x, y: l.y, w: r.x + r.w - l.x, h: l.h };
}

/** Take some of a frame's edges out to the bleed, or to the fold. */
function runOff(r: Rect, to: SlotDef['to'], side: PageSide | undefined, settings: BookSettings): Rect {
  if (!to?.length) return r;
  const page = side ? pageBleedRect(side, settings) : spreadBleedRect(settings);
  const goes = (e: 'left' | 'right') => to.includes(e) || to.includes((side === 'left') === (e === 'left') ? 'outer' : 'inner');
  const x0 = goes('left') ? page.x : r.x;
  const x1 = goes('right') ? page.x + page.w : r.x + r.w;
  const y0 = to.includes('top') ? page.y : r.y;
  const y1 = to.includes('bottom') ? page.y + page.h : r.y + r.h;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** The largest frame of this shape inside `r`, placed at `anchor`. */
export function fitInside(r: Rect, aspect: number, anchor: [number, number] = [0.5, 0.5]): Rect {
  const w = Math.min(r.w, r.h * aspect);
  const h = w / aspect;
  return { x: r.x + (r.w - w) * anchor[0], y: r.y + (r.h - h) * anchor[1], w, h };
}

export interface ResolvedSlot {
  slot: SlotDef;
  /** Spread-space rectangle in mm. */
  rect: Rect;
  rotationDeg: number;
  /** Where the photo's own shape sits in the slot (see SlotDef.anchor), turned round on a mirrored page. */
  anchor?: [number, number];
}

/**
 * Turn a template into concrete spread-space rectangles for one page (or the whole spread).
 * Interior slot edges are inset by half the gap so neighbouring photos are separated by exactly one gap.
 */
export function resolveTemplate(t: LayoutTemplate, target: PageSide | 'spread', settings: BookSettings, style: BookStyle): ResolvedSlot[] {
  const mirror = t.mirrorOnLeft && target === 'left';
  return t.slots.map((slot) => {
    const side = target === 'spread' ? slot.page : target;
    const box = side
      ? slot.box === 'bleed' ? pageBleedRect(side, settings) : pageContentRect(side, settings, style)
      : slot.box === 'bleed' ? spreadBleedRect(settings) : spreadContentRect(settings, style);
    const fx = mirror && !slot.stay ? 1 - slot.x - slot.w : slot.x;
    const half = style.gapMm / 2;
    const eps = 1e-6;
    // Gaps only apply between slots, never at the outer edge of the box, and not to text.
    const applyGap = slot.kind === 'image' && !slot.flush;
    const left = box.x + fx * box.w + (applyGap && fx > eps ? half : 0);
    const right = box.x + (fx + slot.w) * box.w - (applyGap && fx + slot.w < 1 - eps ? half : 0);
    const top = box.y + slot.y * box.h + (applyGap && slot.y > eps ? half : 0);
    const bottom = box.y + (slot.y + slot.h) * box.h - (applyGap && slot.y + slot.h < 1 - eps ? half : 0);
    const rot = slot.rotationDeg ?? 0;
    let whole = runOff({ x: left, y: top, w: right - left, h: bottom - top }, slot.to, side, settings);
    // On its side: the box before turning is the column's height wide and its width tall.
    if (slot.turn) whole = { x: whole.x + (whole.w - whole.h) / 2, y: whole.y + (whole.h - whole.w) / 2, w: whole.h, h: whole.w };
    const anchor: [number, number] | undefined = slot.anchor && mirror ? [1 - slot.anchor[0], slot.anchor[1]] : slot.anchor;
    return {
      ...(anchor ? { anchor } : {}),
      slot: mirror && !slot.keepAlign && slot.align && slot.align !== 'center' ? { ...slot, align: slot.align === 'left' ? 'right' : 'left' } : slot,
      rect: typeof slot.fit === 'number' ? fitInside(whole, slot.fit, anchor) : whole,
      rotationDeg: slot.turn ?? (mirror && rot ? -rot : rot),
    };
  });
}
