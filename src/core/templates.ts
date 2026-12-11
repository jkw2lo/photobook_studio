import type { BookSettings, BookStyle, Rect, TextRole } from './model';
import { pageBleedRect, pageContentRect, spreadBleedRect, type PageSide } from './book';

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
  fill?: 'accent' | 'soft' | 'outline';
  /** Panels: a shape from the library instead of a plain rectangle. */
  shape?: string;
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
const under = (y: number, x = 0.1): SlotDef => txt('caption', x, y, 1 - 2 * x, 0.06);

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
  { id: 'specimen', name: 'Photo over notes', scope: 'page', imageCount: 1, slots: [img(0, 0, 1, 0.7, { fit: 1.4, anchor: [0.5, 0] }), txt('caption', 0, 0.76, 1, 0.08, { align: 'left', keepAlign: true })] },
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
  { id: 'block-foot', name: 'Photo over a colour foot', scope: 'page', imageCount: 1, slots: [panel('accent', 0, 0.6, 1, 0.4, { box: 'bleed' }), img(0, 0.06, 1, 0.76)] },
  // ---- film
  { id: 'film-strips', name: 'Two film strips', scope: 'page', imageCount: 6, slots: [0.07, 0.53].flatMap((y) => [panel('soft', 0, y, 1, 0.035, { box: 'bleed', shape: 'film' }), panel('soft', 0, y + 0.365, 1, 0.035, { box: 'bleed', shape: 'film' }), ...[0, 1, 2].map((i) => bleed(i / 3, y + 0.047, 1 / 3, 0.306))]) },
  { id: 'film-frame', name: 'One film frame', scope: 'page', imageCount: 1, slots: [panel('soft', 0, 0.07, 1, 0.035, { box: 'bleed', shape: 'film' }), panel('soft', 0, 0.895, 1, 0.035, { box: 'bleed', shape: 'film' }), bleed(0, 0.117, 1, 0.766)] },
  // ---- stark: half the page, half the paper
  { id: 'half-low', name: 'Lower half, to the edge', scope: 'page', imageCount: 1, slots: [bleed(0, 0.44, 1, 0.56), txt('caption', 0, 0.3, 1, 0.06, { align: 'left', keepAlign: true })] },
  { id: 'half-outer', name: 'Outer half, to the edge', scope: 'page', imageCount: 1, mirrorOnLeft: true, slots: [bleed(0.46, 0, 0.54, 1), txt('caption', 0, 0.9, 0.38, 0.06, { align: 'left', keepAlign: true })] },
  // ---- title pages
  { id: 'title-small', name: 'Title with a small photo', scope: 'page', imageCount: 1, special: 'title', slots: [img(0.1, 0.06, 0.8, 0.48, { fit: 'photo', anchor: [0.5, 1] }), txt('title', 0, 0.6, 1, 0.14), txt('subtitle', 0, 0.76, 1, 0.06)] },
  { id: 'title-edge', name: 'Title under an edge photo', scope: 'page', imageCount: 1, special: 'title', slots: [bleed(0, 0, 1, 0.66), txt('title', 0, 0.76, 1, 0.14), txt('subtitle', 0, 0.91, 1, 0.06)] },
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
  // ---- whole spread
  { id: 'panorama', name: 'Panorama across spread', scope: 'spread', imageCount: 1, slots: [img(0, 0, 1, 1, { box: 'bleed' })] },
];

export function template(id: string): LayoutTemplate | undefined {
  return TEMPLATES.find((t) => t.id === id);
}

export function pageTemplatesFor(count: number): LayoutTemplate[] {
  return TEMPLATES.filter((t) => t.scope === 'page' && !t.special && t.imageCount === count);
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
    const box =
      target === 'spread'
        ? spreadBleedRect(settings)
        : slot.box === 'bleed'
          ? pageBleedRect(target, settings)
          : pageContentRect(target, settings, style);
    const fx = mirror ? 1 - slot.x - slot.w : slot.x;
    const half = style.gapMm / 2;
    const eps = 1e-6;
    // Gaps only apply between slots, never at the outer edge of the box, and not to text.
    const applyGap = slot.kind === 'image';
    const left = box.x + fx * box.w + (applyGap && fx > eps ? half : 0);
    const right = box.x + (fx + slot.w) * box.w - (applyGap && fx + slot.w < 1 - eps ? half : 0);
    const top = box.y + slot.y * box.h + (applyGap && slot.y > eps ? half : 0);
    const bottom = box.y + (slot.y + slot.h) * box.h - (applyGap && slot.y + slot.h < 1 - eps ? half : 0);
    const rot = slot.rotationDeg ?? 0;
    const whole = { x: left, y: top, w: right - left, h: bottom - top };
    const anchor: [number, number] | undefined = slot.anchor && mirror ? [1 - slot.anchor[0], slot.anchor[1]] : slot.anchor;
    return {
      ...(anchor ? { anchor } : {}),
      slot: mirror && !slot.keepAlign && slot.align && slot.align !== 'center' ? { ...slot, align: slot.align === 'left' ? 'right' : 'left' } : slot,
      rect: typeof slot.fit === 'number' ? fitInside(whole, slot.fit, anchor) : whole,
      rotationDeg: mirror && rot ? -rot : rot,
    };
  });
}
