import type { BookStyle, CaptionChoice, LayoutMix, MixAmount, MixPageId } from './model';
import type { Rng } from './random';
import { styleFromPreset, stylePreset, type StylePreset } from './styles';

// Build-your-own layouts: instead of one of the ready-made styles, a mix of the kinds of page you
// like (full-page photos, pairs, grids, tilted prints…), some or lots of each. The draft then deals
// its pages out in those proportions.

export interface MixPage {
  id: MixPageId;
  name: string;
  hint: string;
}

/** The kinds of page to choose from, in the order they are offered. */
export const MIX_PAGES: MixPage[] = [
  { id: 'full', name: 'Full-page photos', hint: 'One photo to the very edge of the page' },
  { id: 'pano', name: 'Across two pages', hint: 'One wide photo over the whole spread' },
  { id: 'single', name: 'One photo, white space', hint: 'A single photo with room around it' },
  { id: 'pair', name: 'Two to a page', hint: 'Side by side, stacked or staggered' },
  { id: 'trio', name: 'Three to a page', hint: 'One large with two small, or columns' },
  { id: 'grid', name: 'Grids', hint: 'Four to six photos in neat rows' },
  { id: 'mosaic', name: 'Mosaics', hint: 'Lots of photos fitted edge to edge' },
  { id: 'tilted', name: 'Tilted prints', hint: 'Scattered at angles, like a scrapbook' },
];

/** A kind of page as the draft uses it: how many photos it holds and which layouts it may take. */
export interface PageKind {
  id: string;
  weight: number;
  min: number;
  max: number;
  typical: number;
  templates: Record<string, number>;
  mosaic?: boolean;
}

/** Page layouts with a paragraph of text beside the photo. */
export const STORY_TEMPLATES: Record<string, number> = { 'story-below': 1.5, 'story-beside': 1.5, 'story-duo': 1 };

const KINDS: Record<Exclude<MixPageId, 'pano'>, Omit<PageKind, 'id' | 'weight'>> = {
  full: { min: 1, max: 1, typical: 1, templates: { 'full-bleed': 1 } },
  single: { min: 1, max: 1, typical: 1, templates: { 'single-small': 2, 'single-margin': 2, 'single-offset': 1.5 } },
  pair: { min: 2, max: 2, typical: 2, templates: { 'duo-columns': 1, 'duo-rows': 1, 'duo-stagger': 1 } },
  trio: { min: 3, max: 3, typical: 3, templates: { 'trio-hero-left': 1.5, 'trio-hero-top': 1.5, 'trio-columns': 0.8 } },
  grid: { min: 4, max: 6, typical: 4, templates: { 'quad-grid': 2, 'quad-hero': 1.5, 'five-mosaic': 1, 'six-grid': 1 } },
  mosaic: { min: 4, max: 9, typical: 6, templates: {}, mosaic: true },
  tilted: { min: 1, max: 4, typical: 2, templates: { 'scrap-single': 1, 'scrap-duo': 1, 'scrap-trio': 1, 'scrap-quad': 1 } },
};

const CAPTIONED = { 'single-captioned': 2, 'single-small': 2, 'single-offset': 2 };

/** Some is a third of lots. */
const weightOf = (a: MixAmount) => (a === 2 ? 3 : a);

/** The kinds of page a mix uses. Asking for text adds pages with room for it, if the mix has none. */
export function pageKinds(mix: LayoutMix, captions: CaptionChoice): PageKind[] {
  const kinds: PageKind[] = [];
  for (const { id } of MIX_PAGES) {
    const weight = weightOf(mix.pages[id] ?? 0);
    if (id === 'pano' || !weight) continue;
    const k = KINDS[id];
    kinds.push({ id, weight, ...k, templates: id === 'single' && captions !== 'none' && captions !== 'long' ? CAPTIONED : k.templates });
  }
  // Nothing (or only two-page photos) chosen: the simplest page there is.
  if (!kinds.length) kinds.push({ id: 'single', weight: 1, ...KINDS.single });
  const most = Math.max(...kinds.map((k) => k.weight));
  if (captions === 'long') kinds.push({ id: 'story', weight: most, min: 1, max: 2, typical: 1, templates: STORY_TEMPLATES });
  else if (captions !== 'none' && !kinds.some((k) => k.id === 'single' || k.id === 'tilted')) kinds.push({ id: 'single', weight: 1, ...KINDS.single, templates: CAPTIONED });
  return kinds;
}

/** What the generator works from: the book's style, with its own mix of pages if it has one. */
export function bookPreset(style: BookStyle, captions: CaptionChoice = 'none'): StylePreset {
  const base = stylePreset(style.presetId);
  if (!style.mix) return base;
  const kinds = pageKinds(style.mix, captions);
  const pano = style.mix.pages.pano ?? 0;
  const total = kinds.reduce((n, k) => n + k.weight, 0);
  const templateWeights: Record<string, number> = { 'title-photo': 1, 'chapter-divider': 1, ...(pano ? { panorama: 1 } : {}) };
  for (const k of kinds) for (const [id, w] of Object.entries(k.templates)) templateWeights[id] = (templateWeights[id] ?? 0) + w * k.weight;
  return {
    ...base, id: style.presetId, layoutMode: 'templates', kinds, templateWeights,
    density: kinds.reduce((n, k) => n + k.typical * k.weight, 0) / total,
    maxPerPage: Math.max(...kinds.map((k) => k.max)),
    heroSpreadShare: pano === 2 ? 0.3 : pano === 1 ? 0.12 : 0,
  };
}

const SPACING: Record<LayoutMix['spacing'], Pick<BookStyle, 'marginOuterMm' | 'marginInnerMm' | 'marginTopMm' | 'marginBottomMm' | 'gapMm'>> = {
  airy: { marginOuterMm: 24, marginInnerMm: 20, marginTopMm: 24, marginBottomMm: 28, gapMm: 7 },
  balanced: { marginOuterMm: 14, marginInnerMm: 16, marginTopMm: 14, marginBottomMm: 18, gapMm: 3.5 },
  tight: { marginOuterMm: 8, marginInnerMm: 12, marginTopMm: 8, marginBottomMm: 8, gapMm: 1.5 },
};

/** Layout style id of a book with its own mix. */
export const MIX_STYLE = 'mix';

export function styleFromMix(mix: LayoutMix): BookStyle {
  return { ...styleFromPreset('editorial'), presetId: MIX_STYLE, mix, ...SPACING[mix.spacing], imageBorderMm: mix.border ? 3 : 0 };
}

const pages = (p: Partial<Record<MixPageId, MixAmount>>) => p;

/** A mix that comes out like one of the ready-made styles, to start changing. */
export function mixFromStyle(presetId: string): LayoutMix {
  switch (presetId) {
    case 'minimalist': return { pages: pages({ single: 2, full: 1, pair: 1, pano: 1 }), spacing: 'airy', border: false };
    case 'scrapbook': return { pages: pages({ tilted: 2 }), spacing: 'balanced', border: true };
    case 'documentary': return { pages: pages({ grid: 2, trio: 1, pair: 1, single: 1, pano: 1 }), spacing: 'balanced', border: false };
    case 'collage': return { pages: pages({ mosaic: 2, full: 1, pano: 1 }), spacing: 'tight', border: false };
    default: return { pages: pages({ full: 2, single: 1, pair: 1, trio: 1, pano: 2 }), spacing: 'balanced', border: false };
  }
}

export interface PlannedPage {
  count: number;
  kind?: PageKind;
}

/**
 * Deal `total` photos over `n` pages in a mix's proportions. Every photo gets a place: when they
 * don't come out even, pages with room take more, or change to a fuller (or emptier) kind.
 */
export function planPages(total: number, n: number, kinds: PageKind[], rng: Rng, explore = false): PlannedPage[] {
  if (n <= 0) return [];
  const sum = kinds.reduce((a, k) => a + k.weight, 0);
  const credit = kinds.map(() => (explore ? rng() * 0.9 : 0));
  const out: { count: number; kind: PageKind }[] = [];
  for (let i = 0; i < n; i++) {
    let best = 0;
    kinds.forEach((k, j) => {
      credit[j] += k.weight / sum;
      // Alternate where the mix allows, rather than running the same kind together.
      const score = (j: number) => credit[j] - (out[i - 1]?.kind === kinds[j] ? 0.3 : 0);
      if (score(j) > score(best)) best = j;
    });
    credit[best] -= 1;
    out.push({ count: kinds[best].typical, kind: kinds[best] });
  }
  const sizes = kinds.map((k) => k.max);
  let diff = total - out.reduce((a, p) => a + p.count, 0);
  const pick = (ok: (p: PlannedPage & { kind: PageKind }) => boolean, score: (p: PlannedPage & { kind: PageKind }) => number) => {
    let best: (typeof out)[number] | undefined;
    for (const p of out) if (ok(p) && (!best || score(p) > score(best))) best = p;
    return best;
  };
  // More photos than places.
  while (diff > 0) {
    let p = pick((x) => x.count < x.kind.max, (x) => -x.count);
    if (p) {
      p.count++;
      diff--;
      continue;
    }
    p = pick((x) => x.kind.max < Math.max(...sizes), (x) => -x.count);
    if (!p) break;
    const was = p.count;
    p.kind = kinds.filter((k) => k.max > was).sort((a, b) => a.max - b.max)[0];
    p.count = Math.min(p.kind.max, Math.max(p.kind.min, was + 1));
    diff -= p.count - was;
  }
  // More places than photos (or the last change overshot).
  while (diff < 0) {
    let p = pick((x) => x.count > x.kind.min, (x) => x.count);
    if (p) {
      p.count--;
      diff++;
      continue;
    }
    p = pick((x) => kinds.some((k) => k.max < x.count), (x) => x.count);
    if (!p) break;
    const was = p.count;
    const smaller = kinds.filter((k) => k.max < was && was - k.max <= -diff).sort((a, b) => b.max - a.max)[0];
    if (!smaller) break;
    p.kind = smaller;
    p.count = smaller.max;
    diff += was - p.count;
  }
  // What is left over goes wherever it fits, one photo at a time.
  for (let guard = 0; diff !== 0 && guard < 10_000; guard++) {
    const p = diff > 0 ? pick(() => true, (x) => -x.count) : pick((x) => x.count > 0, (x) => x.count);
    if (!p) break;
    p.count += Math.sign(diff);
    diff -= Math.sign(diff);
  }
  return out.map(({ count, kind }) => ({ count, kind: count >= kind.min && count <= kind.max ? kind : kinds.find((k) => count >= k.min && count <= k.max) }));
}
