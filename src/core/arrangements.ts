import type { BookDocument, BookStyle, PhotoAsset, Rect } from './model';
import type { PageSide } from './book';
import { bestAssignment, makeImageElement, minDpiFor, placeSubjectOffSpine, slotSize, type SlotSize } from './layout';
import type { Rng } from './random';
import type { StylePreset } from './styles';
import { resolveTemplate, template } from './templates';
import { EDITION_ARRANGEMENTS } from './editions';

// Arrangements: how a book template (or layout style) lays its photos out. Each is a short sequence
// of spreads, every one a left and a right page designed to face each other, repeated through the
// book. The draft follows that rhythm, stepping off it only where the photos' shapes ask for it.

/** A left and a right page layout, or one layout over both. */
export type SpreadDesign = readonly [left: string, right: string] | readonly [both: string];

export interface Arrangement {
  /** Spreads in order, as page layout ids. The first is the signature one previews show. */
  spreads: SpreadDesign[];
  /** Layouts for a page on its own: the last page, or one facing a page of text. */
  pages: string[];
  /** Layout of the title page. */
  title: string;
  /**
   * Open the book on a title spread instead: page 1 (always a right-hand page, facing the unprinted
   * inside cover) becomes a half-title, and the title spread with its photo fills pages 2–3.
   * Books too short for it, or with pages 2–3 locked, open on `title` as usual.
   */
  opening?: { halfTitle: string; titleSpread: string };
  /** Share of spreads given to a single panorama. */
  panoramas: number;
  /** Designs (by their first layout) used only when the rhythm calls for them: pauses and openers that lose their point if repeated. */
  rare?: string[];
  /** Margins and the like, where the style's own don't suit. */
  style?: Partial<Pick<BookStyle, 'marginOuterMm' | 'marginInnerMm' | 'marginTopMm' | 'marginBottomMm' | 'gapMm' | 'imageBorderMm' | 'imageBorderColor'>>;
}

const margins = (outer: number, top: number, bottom: number, gapMm: number, inner = outer + 2): Arrangement['style'] => ({
  marginOuterMm: outer, marginInnerMm: inner, marginTopMm: top, marginBottomMm: bottom, gapMm,
});

/** Generous margins, and no gap: magazine layouts set their own spacing. */
const MAGAZINE = margins(14, 14, 16, 0, 16);

const SNAPSHOTS: Arrangement = {
  spreads: [['snap-hero', 'snap-trio'], ['snap-duo', 'snap-duo'], ['snap-booth', 'snap-hero'], ['snap-trio', 'snap-duo'], ['snap-hero', 'snap-duo'], ['snap-hero', 'snap-hero']],
  pages: ['snap-duo', 'snap-hero', 'snap-trio'], title: 'title-photo', panoramas: 0,
};

/** By layout style: what drafts without a template use. (Collage and build-your-own plan pages their own way.) */
const BY_STYLE: Record<string, Arrangement> = {
  minimalist: {
    spreads: [['matted', 'keepsake'], ['landscape-stack', 'portrait-plate'], ['matted', 'matted'], ['duo-tall', 'matted']],
    pages: ['matted', 'keepsake', 'landscape-stack'], title: 'title-small', panoramas: 0.12,
  },
  editorial: {
    spreads: [['feature'], ['full-bleed', 'hero-two-note'], ['column-note', 'stack-note'], ['half-outer', 'half-low'], ['hero-column', 'full-bleed'], ['hero-note', 'corner-photo']],
    pages: ['single-margin', 'duo-rows', 'trio-hero-left'], title: 'title-edge', panoramas: 0.3,
  },
  scrapbook: SNAPSHOTS,
  documentary: {
    spreads: [['hero-strip', 'six-grid'], ['specimen', 'notes-column'], ['hero-column', 'quad-grid'], ['single-captioned', 'duo-rows'], ['trio-hero-top', 'hero-strip'], ['single-captioned', 'single-captioned']],
    pages: ['hero-strip', 'duo-rows', 'single-captioned', 'six-grid'], title: 'title-photo', panoramas: 0.12,
  },
};

/** By book template. `base` is the layout style it belongs to: choosing another style sets this aside. */
const BY_TEMPLATE: Record<string, Arrangement & { base: string }> = {
  'just-photos': {
    base: 'editorial', title: 'title-photo', panoramas: 0.12, style: margins(14, 14, 14, 4),
    spreads: [['full-bleed', 'duo-rows'], ['single-margin', 'single-margin'], ['quad-grid', 'full-bleed'], ['duo-rows', 'single-margin']],
    pages: ['single-margin', 'duo-rows', 'quad-grid'],
  },
  portfolio: {
    base: 'minimalist', title: 'title-small', panoramas: 0.1, style: margins(24, 24, 26, 6, 22),
    spreads: [['matted-low', 'matted'], ['matted', 'matted'], ['matted', 'trio-line'], ['matted', 'matted-low']],
    pages: ['matted', 'trio-line'],
  },
  'fine-line': {
    base: 'minimalist', title: 'title-small', panoramas: 0, style: margins(22, 22, 22, 4, 22),
    spreads: [['quad-plate', 'portrait-plate'], ['portrait-plate', 'portrait-plate'], ['landscape-stack', 'portrait-plate'], ['matted', 'quad-plate'], ['matted', 'matted']],
    pages: ['portrait-plate', 'landscape-stack', 'matted', 'quad-plate'],
  },
  'travel-journal': {
    ...SNAPSHOTS, base: 'scrapbook',
    spreads: [['journal-page', 'snap-trio'], ['full-bleed', 'journal-page'], ['snap-duo', 'snap-hero'], ['journal-page', 'snap-hero'], ['snap-trio', 'journal-page']],
    pages: ['journal-page', 'snap-duo', 'snap-trio'],
  },
  'field-notes': {
    base: 'documentary', title: 'title-photo', panoramas: 0.08, style: margins(16, 16, 18, 3),
    spreads: [['column-note', 'grid-note'], ['specimen', 'hero-two-note'], ['stack-note', 'column-note'], ['column-note', 'specimen'], ['hero-note', 'specimen']],
    pages: ['specimen', 'hero-two-note', 'stack-note'],
  },
  coastline: {
    base: 'editorial', title: 'title-head', panoramas: 0.12, style: MAGAZINE,
    spreads: [['feature'], ['full-bleed', 'hero-two-note'], ['column-note', 'stack-note'], ['band-head', 'band-note'], ['quote-photo', 'full-bleed'], ['hero-note', 'corner-photo']],
    pages: ['hero-note', 'stack-note', 'hero-two-note'],
  },
  'instant-prints': {
    base: 'editorial', title: 'title-small', panoramas: 0, style: margins(17, 17, 18, 0, 18),
    spreads: [['card-pair', 'card-giant'], ['full-bleed', 'card-note'], ['card-stack', 'full-bleed'], ['card-wall', 'card-giant'], ['card-giant', 'full-bleed']],
    pages: ['card-giant', 'card-pair', 'card-stack', 'card-wall'],
  },
  family: {
    base: 'documentary', title: 'title-photo', panoramas: 0.06, style: margins(12, 12, 14, 2.5),
    spreads: [['nine-grid', 'full-bleed'], ['hero-column', 'hero-strip'], ['duo-rows', 'six-grid'], ['full-bleed', 'trio-hero-top'], ['single-margin', 'single-margin']],
    pages: ['hero-strip', 'single-margin', 'trio-hero-top', 'six-grid', 'nine-grid'],
  },
  baby: {
    base: 'editorial', title: 'title-head', panoramas: 0, style: margins(16, 16, 18, 0, 18),
    spreads: [['milestone', 'full-bleed'], ['grid-note', 'corner-photo'], ['three-portraits', 'corner-photo'], ['stack-note', 'full-bleed'], ['hero-note', 'corner-photo'], ['quote-photo', 'full-bleed']],
    pages: ['corner-photo', 'stack-note', 'three-portraits', 'grid-note'],
  },
  'little-adventures': {
    base: 'editorial', title: 'title-head', panoramas: 0, style: margins(14, 14, 16, 3, 16),
    spreads: [['poster-page', 'tiles-word'], ['full-bleed', 'hero-two-note'], ['tiles-word', 'full-bleed'], ['grid-note', 'poster-page'], ['corner-photo', 'full-bleed'], ['poster-page', 'full-bleed']],
    pages: ['poster-page', 'hero-two-note', 'grid-note'],
  },
  wedding: {
    base: 'minimalist', title: 'title-small', panoramas: 0.1, style: margins(22, 22, 24, 6, 20),
    spreads: [['full-bleed', 'keepsake'], ['duo-tall', 'matted'], ['quote-photo', 'full-bleed'], ['landscape-stack', 'keepsake'], ['matted', 'keepsake']],
    pages: ['keepsake', 'matted', 'duo-tall'],
  },
  arches: {
    base: 'editorial', title: 'title-head', panoramas: 0.08, style: MAGAZINE,
    spreads: [['panel-word', 'offset-panel'], ['full-bleed', 'stair'], ['offset-panel', 'full-bleed'], ['stair', 'corner-photo'], ['quote-photo', 'offset-panel']],
    pages: ['corner-photo', 'stair', 'offset-panel'],
  },
  garden: {
    base: 'editorial', title: 'title-small', panoramas: 0.08, style: margins(18, 18, 20, 0, 20),
    spreads: [['plate', 'full-bleed'], ['specimens', 'wide-plate'], ['wide-story'], ['wide-plate', 'plate'], ['column-note', 'plate']],
    pages: ['plate', 'wide-plate', 'specimens'],
  },
  evening: {
    base: 'editorial', title: 'title-head', panoramas: 0.1, style: MAGAZINE,
    spreads: [['headline-low', 'full-bleed'], ['cinema'], ['strips-note', 'full-bleed'], ['hairline', 'headline-low'], ['twin-tall', 'hairline']],
    pages: ['hairline', 'headline-low', 'strips-note'],
  },
  'year-review': {
    base: 'collage', title: 'title-edge', panoramas: 0.1,
    spreads: [['tiles-five', 'tiles-four'], ['tiles-two', 'full-bleed'], ['tiles-four', 'tiles-five'], ['full-bleed', 'tiles-four'], ['full-bleed', 'full-bleed']],
    pages: ['tiles-two', 'full-bleed', 'tiles-four', 'tiles-five'],
  },
  'colour-block': {
    base: 'editorial', title: 'title-edge', panoramas: 0.08, style: margins(14, 14, 14, 4),
    spreads: [['block-full', 'block-side'], ['full-bleed', 'block-foot'], ['block-side', 'full-bleed'], ['block-foot', 'block-full']],
    pages: ['block-foot', 'block-side', 'block-full'],
  },
  'film-roll': {
    base: 'documentary', title: 'title-edge', panoramas: 0, style: margins(12, 12, 14, 2.5),
    spreads: [['film-strips', 'film-frame'], ['film-frame', 'film-frame'], ['film-frame', 'film-strips'], ['full-bleed', 'trio-hero-top']],
    pages: ['film-frame', 'trio-hero-top', 'film-strips'],
  },
  swiss: {
    base: 'editorial', title: 'ti-swiss', panoramas: 0, style: margins(12, 15, 14, 0, 16),
    spreads: [['sw-number', 'full-bleed'], ['sw-split', 'sw-hang'], ['ed-breath', 'sw-red'], ['sw-hang', 'full-bleed'], ['ed-essay', 'ed-row'], ['full-bleed', 'sw-split'], ['sw-red', 'ed-detail'], ['ed-corner', 'full-bleed'], ['sw-number', 'hero-note']],
    pages: ['sw-split', 'hero-note', 'sw-hang', 'ed-breath'],
  },
  tabloid: {
    base: 'editorial', title: 'ti-tabloid', panoramas: 0, style: margins(11, 11, 17, 0, 14),
    spreads: [['tb-front', 'tb-bleed'], ['tb-grid', 'tb-side'], ['full-bleed', 'tb-front'], ['ed-row', 'tb-bleed'], ['tb-side', 'ed-detail'], ['ed-essay', 'full-bleed'], ['tb-grid', 'full-bleed'], ['tb-bleed', 'ed-breath']],
    pages: ['tb-front', 'tb-side', 'tb-grid', 'ed-breath'],
  },
  riviera: {
    base: 'editorial', title: 'ti-riviera', panoramas: 0.08, style: margins(18, 18, 20, 0, 18),
    spreads: [['rv-awning', 'full-bleed'], ['rv-mat', 'rv-postcard'], ['full-bleed', 'rv-sun'], ['ed-breath', 'rv-mat'], ['rv-postcard', 'rv-awning'], ['ed-detail', 'full-bleed'], ['rv-sun', 'ed-row'], ['ed-essay', 'rv-mat'], ['full-bleed', 'ed-corner']],
    pages: ['rv-postcard', 'rv-awning', 'rv-mat', 'ed-breath'],
  },
  cinema: {
    base: 'editorial', title: 'ti-cinema', panoramas: 0.12, style: margins(14, 14, 17, 0, 14),
    spreads: [['cn-card', 'full-bleed'], ['cn-still', 'cn-still'], ['cn-board', 'full-bleed'], ['ed-breath', 'cn-still'], ['full-bleed', 'ed-row'], ['cinema'], ['ed-detail', 'cn-card'], ['cn-still', 'ed-corner'], ['full-bleed', 'cn-board']],
    pages: ['cn-still', 'cn-board', 'cn-card', 'ed-breath'],
  },
  tokyo: {
    base: 'editorial', title: 'ti-tokyo', panoramas: 0, style: margins(18, 20, 22, 0, 18),
    spreads: [['jp-obi', 'jp-ma'], ['jp-street', 'jp-asym'], ['jp-scroll', 'jp-emaki'], ['jp-index', 'jp-street'], ['jp-noren', 'jp-pair-ma'], ['jp-genko', 'jp-street-two'], ['jp-horizon'], ['jp-ma', 'jp-mon'], ['jp-emaki', 'jp-scroll'], ['jp-asym', 'jp-noren'], ['jp-mon', 'jp-street']],
    pages: ['jp-ma', 'jp-asym', 'jp-scroll', 'jp-emaki', 'jp-pair-ma'],
  },
  xxl: {
    base: 'editorial', title: 'ti-xxl', panoramas: 0.1, style: margins(13, 13, 15, 0, 15),
    spreads: [['xl-volt', 'full-bleed'], ['full-bleed', 'xl-foot'], ['xl-pair', 'xl-volt'], ['xl-head', 'full-bleed'], ['ed-row', 'xl-foot'], ['twin-tall', 'full-bleed'], ['xl-volt', 'xl-pair'], ['full-bleed', 'ed-detail'], ['xl-head', 'tiles-four']],
    pages: ['xl-volt', 'xl-foot', 'xl-pair'],
  },
  modular: {
    base: 'editorial', title: 'ti-modular', panoramas: 0, style: margins(13, 13, 15, 0, 15),
    spreads: [['md-big', 'md-quarters'], ['full-bleed', 'md-stack'], ['md-quarters', 'md-disc'], ['ed-detail', 'md-big'], ['md-stack', 'full-bleed'], ['ed-row', 'md-disc'], ['md-disc', 'ed-breath'], ['full-bleed', 'md-quarters']],
    pages: ['md-big', 'md-quarters', 'md-stack', 'md-disc'],
  },
  catalogue: {
    base: 'editorial', title: 'ti-catalogue', panoramas: 0.08, style: margins(16, 18, 22, 0, 20),
    spreads: [['cg-mat', 'full-bleed'], ['cg-essay', 'cg-plates'], ['cg-figure', 'cg-mat'], ['full-bleed', 'cg-sheet'], ['ed-breath', 'cg-figure'], ['cg-plates', 'ed-detail'], ['cg-mat', 'ed-row'], ['ed-corner', 'cg-mat'], ['cg-figure', 'full-bleed']],
    pages: ['cg-mat', 'cg-figure', 'cg-plates', 'ed-breath'],
  },
  monograph: {
    base: 'minimalist', title: 'title-small', panoramas: 0.12, style: margins(20, 20, 22, 0, 20),
    spreads: [['full-bleed', 'matted'], ['cinema'], ['headline-low', 'full-bleed'], ['matted', 'hairline'], ['matted', 'full-bleed']],
    pages: ['matted', 'hairline'],
  },
  'print-studio': {
    base: 'editorial', title: 'title-head', panoramas: 0, style: MAGAZINE,
    spreads: [['full-bleed', 'hero-note'], ['poster-page', 'grid-note'], ['tiles-word', 'full-bleed'], ['full-bleed', 'poster-page'], ['corner-photo', 'hero-note']],
    pages: ['poster-page', 'corner-photo', 'grid-note'],
  },
  'colour-field': {
    base: 'editorial', title: 'title-small', panoramas: 0.1, style: margins(18, 18, 20, 0, 18),
    spreads: [['full-bleed', 'corner-photo'], ['feature'], ['matted', 'three-portraits'], ['quote-photo', 'full-bleed'], ['matted', 'matted']],
    pages: ['matted', 'corner-photo'],
  },
  monochrome: {
    base: 'editorial', title: 'title-edge', panoramas: 0.15, style: margins(14, 14, 16, 3),
    spreads: [['half-outer', 'half-low'], ['duo-rows', 'full-bleed'], ['half-low', 'half-outer'], ['full-bleed', 'keepsake'], ['half-outer', 'half-outer']],
    pages: ['half-low', 'half-outer', 'duo-rows'],
  },
  // Editions (validated in the Design Lab; see src/core/editions.ts)
  ...EDITION_ARRANGEMENTS,
};

/** How a book's pages are arranged: by its template, unless a different layout style was picked for it. */
export function arrangementFor(templateId: string | undefined, stylePresetId: string): Arrangement | undefined {
  const t = templateId ? BY_TEMPLATE[templateId] : undefined;
  return t?.base === stylePresetId ? t : BY_STYLE[stylePresetId];
}

const photosOn = (id: string) => template(id)!.imageCount;
const photosIn = (d: SpreadDesign) => d.reduce((n, id) => n + photosOn(id), 0);

/** The style as the draft sees it, with an arrangement's layouts and pacing in place of its own. */
export function arrangedPreset(preset: StylePreset, a: Arrangement): StylePreset {
  const ids = [...new Set([...a.spreads.flat(), ...a.pages])].filter((id) => template(id)!.scope === 'page');
  return {
    ...preset, layoutMode: 'templates',
    density: a.spreads.reduce((n, d) => n + photosIn(d), 0) / (2 * a.spreads.length),
    maxPerPage: Math.max(...ids.map(photosOn)),
    heroSpreadShare: a.panoramas,
    templateWeights: { ...Object.fromEntries(ids.map((id) => [id, 1])), 'title-photo': 1, 'chapter-divider': 1, ...(a.panoramas ? { panorama: 1 } : {}) },
  };
}

/** The spread of a book that shows its arrangement off: the `nth` one laid out to the signature design. */
export function signatureSpread(doc: BookDocument, nth = 0): number | undefined {
  const a = arrangementFor(doc.template, doc.style.presetId);
  if (!a) return undefined;
  for (const [l, r] of a.spreads) {
    const found = doc.spreads.flatMap((s, i) => ((r ? s.layout?.left === l && s.layout.right === r : s.layout?.spread === l) ? [i] : []));
    if (found.length) return found[nth % found.length];
  }
  return undefined;
}

// ---- dealing photos out ------------------------------------------------------------------------

/** Pages to fill, in order: a whole spread, or one page on its own. */
export type PageUnit = readonly PageSide[];

export interface PagePlan {
  template: string;
  photos: PhotoAsset[];
  /** The layout covers both pages of the spread… */
  spread?: boolean;
  /** …so there is nothing more to put on this one. */
  covered?: boolean;
}

interface Choice {
  /** One layout per page of the unit. */
  layouts: string[];
  total: number;
  /** Which design of the arrangement it is (mirrored ones share their number). */
  design: number;
  mirrored: boolean;
  /** Every photo frame, over all its pages. */
  frames: SlotSize[];
  /** The ones that run across the fold. */
  folds: Map<number, Rect>;
}

function choicesFor(doc: Pick<BookDocument, 'settings' | 'style'>, a: Arrangement, unit: PageUnit): Choice[] {
  const spine = doc.settings.trimWidthMm;
  const make = (layouts: string[], design: number, mirrored: boolean): Choice => {
    const slots = layouts.flatMap((id, i) => resolveTemplate(template(id)!, layouts.length < unit.length ? 'spread' : unit[i], doc.settings, doc.style).filter((r) => r.slot.kind === 'image'));
    return {
      layouts, design, mirrored, total: slots.length, frames: slots.map(slotSize),
      folds: new Map(slots.flatMap((r, i) => (r.rect.x < spine - 1 && r.rect.x + r.rect.w > spine + 1 ? [[i, r.rect] as const] : []))),
    };
  };
  if (unit.length === 1) return a.pages.map((id, i) => make([id], i, false));
  const listed = new Set(a.spreads.map((d) => d.join()));
  return a.spreads.flatMap(([l, r], i) => !r ? [make([l], i, false), ...(template(`${l}-turned`) ? [make([`${l}-turned`], i, true)] : [])] : [make([l, r], i, false), ...(l !== r && !listed.has(`${r},${l}`) ? [make([r, l], i, true)] : [])]);
}

/** About how many photos these units hold when the arrangement runs in order. */
export function usualPhotoCount(a: Arrangement, spreads: number, singles: number): { usual: number; most: number } {
  let usual = 0;
  for (let i = 0; i < spreads; i++) usual += photosIn(a.spreads[i % a.spreads.length]);
  for (let i = 0; i < singles; i++) usual += photosOn(a.pages[i % a.pages.length]);
  return { usual, most: spreads * Math.max(...a.spreads.map(photosIn)) + singles * Math.max(...a.pages.map(photosOn)) };
}

/**
 * Deal photos (in time order) over the units. Follows the arrangement's order, avoids repeating a
 * spread, and looks for the sequence whose frames suit the photos' shapes best. When no sequence
 * holds exactly this many, the least wanted ones (by `score`; never a favourite) are left out.
 * Null when there are too few photos to fill the pages this way, or too many favourites.
 */
export function planUnits(
  doc: Pick<BookDocument, 'settings' | 'style'>,
  a: Arrangement,
  units: PageUnit[],
  all: PhotoAsset[],
  score: (p: PhotoAsset) => number,
  rng: Rng,
  explore: boolean,
): PagePlan[] | null {
  if (!units.length) return null;
  const cache = new Map<string, Choice[]>();
  const choices = units.map((u) => {
    const key = u.join();
    if (!cache.has(key)) cache.set(key, choicesFor(doc, a, u));
    return cache.get(key)!;
  });

  // How many photos can be placed, and which.
  let sums = new Set([0]);
  for (const cs of choices) sums = new Set([...sums].flatMap((s) => cs.map((c) => s + c.total)).filter((s) => s <= all.length));
  if (!sums.size) return null;
  const total = Math.max(...sums);
  const spare = [...all].filter((p) => !p.favorite).sort((x, y) => score(x) - score(y)).slice(0, all.length - total);
  if (spare.length < all.length - total) return null;
  const out = new Set(spare);
  const photos = all.filter((p) => !out.has(p));

  const minDpi = minDpiFor(doc);
  const fits = new Map<Choice, Map<number, number>>();
  const fit = (c: Choice, at: number) => {
    if (!fits.has(c)) fits.set(c, new Map());
    const m = fits.get(c)!;
    if (!m.has(at)) {
      const own = photos.slice(at, at + c.total);
      const { cost, order } = bestAssignment(c.frames, own, minDpi);
      // Across the fold, what matters in the photo has to be able to keep clear of it.
      const lost = [...c.folds].some(([k, r]) => !placeSubjectOffSpine(makeImageElement(doc, own[order[k]], r), own[order[k]], doc).ok);
      m.set(at, cost + (lost ? 0.6 : 0));
    }
    return m.get(at)!;
  };

  // Cheapest way to have laid out the first units with the first photos, ending on each choice.
  const pagesOf = (c: Choice) => (c.layouts.length < 2 && template(c.layouts[0])!.scope === 'page' ? 1 : 2);
  interface Step { cost: number; choice: Choice; from: Step | null }
  let states = new Map<number, Step[]>([[0, []]]);
  let turn = { 1: 0, 2: 0 };
  units.forEach((u, i) => {
    const cs = choices[i];
    const size = u.length as 1 | 2;
    const due = turn[size] % (size === 2 ? a.spreads.length : a.pages.length);
    turn = { ...turn, [size]: turn[size] + 1 };
    const whim = cs.map(() => (explore ? rng() * 1.2 : 0));
    const next = new Map<number, Step[]>();
    for (const [at, steps] of states) {
      cs.forEach((c, k) => {
        if (at + c.total > photos.length) return;
        const rare = c.design !== due && a.rare?.includes(c.layouts[0]) ? 0.9 : 0;
        const own = fit(c, at) + whim[k] + (c.design === due ? 0 : c.design === 0 ? 0.3 : 0.4) + (c.mirrored ? 0.06 : 0) + rare;
        let best: Step | null = null;
        for (const s of i === 0 ? [null] : steps) {
          const p = s?.choice;
          const again = !p || pagesOf(p) !== pagesOf(c) || p.design !== c.design ? 0 : p.mirrored === c.mirrored ? 0.5 : 0.25;
          // …and not too soon after, either.
          const twice = (s?.from?.choice.design === c.design && pagesOf(s.from.choice) === pagesOf(c) ? 0.3 : 0)
            // A striking page loses its punch if it keeps coming back, whatever it faces.
            + (p ? 0.22 * c.layouts.filter((id) => id !== 'full-bleed' && p.layouts.includes(id)).length : 0)
            + (s?.from ? 0.12 * c.layouts.filter((id) => id !== 'full-bleed' && s.from!.choice.layouts.includes(id)).length : 0);
          const cost = (s?.cost ?? 0) + own + again + twice;
          if (!best || cost < best.cost) best = { cost, choice: c, from: s };
        }
        if (!best) return;
        const list = next.get(at + c.total) ?? [];
        list.push(best);
        next.set(at + c.total, list);
      });
    }
    states = next;
  });
  let last = (states.get(photos.length) ?? []).reduce<Step | null>((b, s) => (!b || s.cost < b.cost ? s : b), null);
  if (!last) return null;
  const steps: Step[] = [];
  for (; last; last = last.from) steps.unshift(last);

  // Share each unit's photos over its pages by shape.
  const plans: PagePlan[] = [];
  let at = 0;
  for (const { choice: c } of steps) {
    const own = photos.slice(at, at + c.total);
    at += c.total;
    const { order } = bestAssignment(c.frames, own, minDpi);
    let frame = 0;
    for (const id of c.layouts) {
      const n = photosOn(id);
      const spread = template(id)!.scope === 'spread';
      plans.push({ template: id, ...(spread ? { spread } : {}), photos: order.slice(frame, frame + n).sort((x, y) => x - y).map((k) => own[k]) });
      if (spread) plans.push({ template: id, photos: [], covered: true });
      frame += n;
    }
  }
  return plans;
}
