// Build-your-own templates: mixing kinds of page, long and short writing, and saving a mix.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  MIX_PAGES, STORY_PLACEHOLDER, CAPTION_PLACEHOLDER, applyBookTemplate, cleanOptions, createBook, currentOptions, draftBook, mixFromStyle, mulberry32, pageKinds, pageOfElement, planPages, preflight,
  printablePages, shuffleSpreadLayout,
  type BookDocument, type BookTemplateOptions, type CaptionChoice, type ImageElement, type LayoutMix, type PhotoAsset, type TextElement,
} from '../src/core';
import { Store } from '../src/server/db';
import { listTemplates, saveTemplates } from '../src/server/templates';
import { fakeAsset, resetFakeAssets } from './helpers';

beforeEach(() => resetFakeAssets());
const trip = (n = 80) => Array.from({ length: n }, (_, i) => fakeAsset({ day: 1 + Math.floor(i / 20), minute: (i % 20) * 25, widthPx: i % 3 ? 6000 : 4000, heightPx: i % 3 ? 4000 : 6000 }));
const mix = (pages: LayoutMix['pages'], over: Partial<LayoutMix> = {}): LayoutMix => ({ pages, spacing: 'balanced', border: false, ...over });
const own = (assets: PhotoAsset[], options: Partial<BookTemplateOptions>, pages = 24) =>
  applyBookTemplate(createBook({ title: 'Lisbon', pages }), assets, 'own', { options: { stylePresetId: 'mix', ...options } }).doc;
const onSide = (doc: BookDocument, i: number, side: 'left' | 'right') => doc.spreads[i].elements.filter((e) => pageOfElement(e, doc) === side);
/** Photos on each ordinary page (not the title page or a panorama). */
const perPage = (doc: BookDocument) =>
  printablePages(doc).filter((p) => p.pageNumber > 1 && !doc.spreads[p.spreadIndex].layout?.spread).map((p) => onSide(doc, p.spreadIndex, p.side).filter((e): e is ImageElement => e.type === 'image').length);
const layouts = (doc: BookDocument) => doc.spreads.flatMap((s) => [s.layout?.left, s.layout?.right, s.layout?.spread]).filter((x): x is string => !!x && !x.startsWith('title'));
const texts = (doc: BookDocument) => doc.spreads.flatMap((s) => s.elements).filter((e): e is TextElement => e.type === 'text');

describe('a mix of pages', () => {
  it('only full-page photos: every page is one, to the edge', () => {
    expect(new Set(layouts(own(trip(), { mix: mix({ full: 2 }) })))).toEqual(new Set(['full-bleed']));
  });

  it.each([['pair', 2, 2], ['trio', 3, 3], ['grid', 4, 6], ['mosaic', 4, 9], ['tilted', 1, 4], ['single', 1, 1]] as const)('only %s: that many photos on every page', (id, min, max) => {
    for (const n of perPage(own(trip(160), { mix: mix({ [id]: 1 }) }))) {
      expect(n).toBeGreaterThanOrEqual(min);
      expect(n).toBeLessThanOrEqual(max);
    }
  });

  it('two-page photos only when asked for', () => {
    expect(layouts(own(trip(), { mix: mix({ single: 1, pano: 2 }) }))).toContain('panorama');
    expect(layouts(own(trip(), { mix: mix({ single: 1 }) }))).not.toContain('panorama');
  });

  it('lots of one and some of another: both there, in about those proportions', () => {
    const counts = perPage(own(trip(120), { mix: mix({ full: 2, grid: 1 }) }));
    const single = counts.filter((n) => n === 1).length;
    const grids = counts.filter((n) => n >= 4).length;
    expect(grids).toBeGreaterThan(2);
    expect(single).toBeGreaterThan(grids * 1.5);
    expect(counts.filter((n) => n === 2 || n === 3).length).toBeLessThanOrEqual(1);
  });

  it('nothing chosen still makes a book', () => {
    expect(perPage(own(trip(), { mix: mix({}) })).every((n) => n === 1)).toBe(true);
  });

  it('every combination deals out exactly the photos there are', () => {
    const rng = mulberry32(3);
    for (let i = 0; i < 400; i++) {
      const pages = Object.fromEntries(MIX_PAGES.map((p) => [p.id, Math.floor(rng() * 3)])) as LayoutMix['pages'];
      const kinds = pageKinds(mix(pages), (['none', 'date', 'write', 'long'] as CaptionChoice[])[i % 4]);
      const n = 1 + Math.floor(rng() * 40);
      const total = Math.floor(rng() * n * Math.max(...kinds.map((k) => k.max)));
      const plan = planPages(total, n, kinds, rng, i % 2 === 0);
      expect(plan.length).toBe(n);
      expect(plan.reduce((a, p) => a + p.count, 0), JSON.stringify({ pages, n, total })).toBe(total);
      expect(plan.every((p) => p.count >= 0)).toBe(true);
    }
  });

  it.each(['minimalist', 'editorial', 'scrapbook', 'documentary', 'collage'])('starting from %s prints cleanly', (style) => {
    const assets = trip();
    const doc = own(assets, { mix: mixFromStyle(style), decor: ['rounded', 'keyline', 'pattern:dots'], captions: 'date' });
    const issues = preflight(doc, new Map(assets.map((a) => [a.id, a]))).filter((i) => ['off-page', 'empty-frame', 'bleed-gap'].includes(i.code));
    expect(issues.map((i) => i.message)).toEqual([]);
    expect(currentOptions(doc).mix).toEqual(mixFromStyle(style));
  });

  it('keeps its mix when redrafted and shuffled, and loses it with a ready-made style', () => {
    const assets = trip();
    const doc = own(assets, { mix: mix({ full: 1 }) });
    const again = draftBook(doc, assets, { ...doc.generation!.settings, seed: 2 }).doc;
    expect(new Set(layouts(again))).toEqual(new Set(['full-bleed']));
    const other = applyBookTemplate(again, assets, 'portfolio').doc;
    expect(other.style.mix).toBeUndefined();
    expect(other.templateOptions?.mix).toBeUndefined();
  });
});

describe('writing with photos', () => {
  const full = mix({ full: 2 });
  it('short: a line to fill in, on pages with room for it', () => {
    const t = texts(own(trip(), { mix: full, captions: 'write' }));
    expect(t.some((e) => e.text === CAPTION_PLACEHOLDER)).toBe(true);
    expect(t.some((e) => e.text === STORY_PLACEHOLDER)).toBe(false);
  });

  it('long: some pages get a paragraph beside the photo, the rest stay photos', () => {
    const assets = trip();
    const doc = own(assets, { mix: full, captions: 'long' });
    const l = layouts(doc);
    expect(l.filter((x) => x.startsWith('story-')).length).toBeGreaterThan(4);
    expect(l.filter((x) => x === 'full-bleed').length).toBeGreaterThan(4);
    for (const e of texts(doc).filter((x) => x.role === 'body')) expect(e.align).toBe('left');
    const issues = preflight(doc, new Map(assets.map((a) => [a.id, a])));
    expect(issues.some((i) => i.code === 'placeholder')).toBe(true);
    expect(issues.filter((i) => ['off-page', 'near-trim'].includes(i.code)).map((i) => i.message)).toEqual([]);
  });

  it.each(['just-photos', 'travel-journal', 'family', 'year-review'])('long text works with %s too', (id) => {
    const doc = applyBookTemplate(createBook({ title: 'Lisbon', pages: 24 }), trip(), id, { options: { captions: 'long' } }).doc;
    expect(layouts(doc).some((x) => x.startsWith('story-'))).toBe(true);
  });

  it('what you write stays with its photo when the book is redrafted or a page shuffled', () => {
    const assets = trip();
    const doc = own(assets, { mix: full, captions: 'long' });
    const i = doc.spreads.findIndex((s) => s.elements.some((e) => e.type === 'text' && e.text === STORY_PLACEHOLDER));
    const el = doc.spreads[i].elements.find((e): e is TextElement => e.type === 'text' && e.text === STORY_PLACEHOLDER)!;
    const photo = onSide(doc, i, pageOfElement(el, doc)).find((e): e is ImageElement => e.type === 'image')!.assetId;
    const typed = { ...doc, spreads: doc.spreads.map((s) => ({ ...s, elements: s.elements.map((e) => (e.id === el.id && e.type === 'text' ? { ...e, text: 'We got lost twice.' } : e)) })) };
    const map = new Map(assets.map((a) => [a.id, a]));
    for (const next of [draftBook(typed, assets, { ...typed.generation!.settings, seed: 5 }).doc, shuffleSpreadLayout(typed, i, map, 7)]) {
      const at = next.spreads.findIndex((s) => s.elements.some((e) => e.type === 'text' && e.text === 'We got lost twice.'));
      expect(at).toBeGreaterThan(0);
      expect(next.spreads[at].elements.some((e) => e.type === 'image' && e.assetId === photo)).toBe(true);
    }
  });
});

describe('saved templates', () => {
  it('are kept with the app, and anything unknown in one falls back to a default', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pb-mix-'));
    const store = new Store(dir);
    try {
      expect(listTemplates(store)).toEqual([]);
      const options = cleanOptions(own(trip(), { mix: mix({ full: 2, grid: 1 }, { border: true }), themeId: 'sage', decor: ['tape', 'pattern:dots'], captions: 'long' }).templateOptions);
      saveTemplates(store, [{ id: 'x', name: 'Ours', options }]);
      expect(listTemplates(store)).toEqual([{ id: 'x', name: 'Ours', options }]);
      expect(options).toMatchObject({ mix: { pages: { full: 2, grid: 1 }, border: true }, themeId: 'sage', decor: ['tape', 'pattern:dots'], captions: 'long' });
      store.setSetting('my_templates', 'not json');
      expect(listTemplates(store)).toEqual([]);
    } finally {
      store.db.close();
      rmSync(dir, { recursive: true, force: true });
    }
    expect(cleanOptions({ themeId: 'gone', cover: 1, decor: ['tape', 'nope', 3], mix: { pages: { full: 9, pair: 1 }, spacing: 'huge' } })).toMatchObject({
      themeId: 'white', cover: 'cover-band', decor: ['tape'], mix: { pages: { pair: 1 }, spacing: 'balanced', border: false }, captions: 'none',
    });
    expect(cleanOptions(null).stylePresetId).toBe('mix');
  });
});
