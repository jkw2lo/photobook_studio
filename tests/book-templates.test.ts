// Book templates, themes, decorations and text pages: whole-book looks you can adjust or take off;
// add-on pages (contents, text sections, quotes…); the contents page keeps itself up to date.
import { beforeEach, describe, expect, it } from 'vitest';
import {
  BOOK_TEMPLATES, COVER_TEMPLATES, PAGE_ADDONS, STYLE_PRESETS, arrangementFor, TEMPLATES, adjustPhotos, pageNumberOf, pageOfElement, applyCoverTemplate, gradeFromPreset, clearPlaceholders, placeholderCount, resolveTemplate, shuffleSpreadLayout, signatureSpread, template, toneColor, updateElement, addTextPage, applyBookTemplate, applyPageAddon, bookTemplate, bookTheme, changeTheme, contentsEntries, createBook, currentOptions, decorateBook, draftBook,
  generateDraft, insertAddonSpread, insertSpreadAfter, preflight, printablePages, refreshContents, removeBookTemplate, removeSpread, removeTextPages, textPages, validateDocument,
  type BookDocument, type ImageElement, type PhotoAsset, type TextElement,
} from '../src/core';
import { fakeAsset, resetFakeAssets } from './helpers';

const texts = (doc: BookDocument, i: number) => doc.spreads[i].elements.filter((e): e is TextElement => e.type === 'text');
const photosIn = (doc: BookDocument) => new Set(doc.spreads.flatMap((s) => s.elements).filter((e): e is ImageElement => e.type === 'image' && !!e.assetId).map((e) => e.assetId));
const tripAssets = () => Array.from({ length: 60 }, (_, i) => fakeAsset({ day: 1 + Math.floor(i / 20), minute: (i % 20) * 25, widthPx: 6000, heightPx: 4000 }));

beforeEach(() => resetFakeAssets());

function draftedBook(assets: PhotoAsset[]) {
  return generateDraft(createBook({ title: 'Lisbon', pages: 24 }), assets, { targetPages: 24, stylePresetId: 'editorial', ordering: 'chronological', includeCaptions: true, seed: 1 }).doc;
}

describe('page add-ons', () => {
  it.each(PAGE_ADDONS.map((a) => a.id))('%s: lands inside the page margins on either side', (id) => {
    const doc = draftedBook(tripAssets());
    for (const side of ['left', 'right'] as const) {
      const next = applyPageAddon(doc, 2, side, id);
      const added = next.spreads[2].elements.filter((e) => !doc.spreads[2].elements.includes(e));
      expect(added.length).toBeGreaterThan(0);
      const W = doc.settings.trimWidthMm;
      for (const e of added) {
        const cx = e.xMm + e.widthMm / 2;
        expect(side === 'left' ? cx < W : cx > W, `${id} ${side}`).toBe(true);
      }
      expect(next.spreads[2].layout?.[side] === `addon:${id}` || id === 'caption-band').toBe(true);
    }
  });

  it('replaces what was on that page but keeps the other page', () => {
    const doc = draftedBook(tripAssets());
    const leftBefore = doc.spreads[3].elements.filter((e) => e.xMm + e.widthMm / 2 < doc.settings.trimWidthMm);
    const next = applyPageAddon(doc, 3, 'right', 'quote');
    for (const e of leftBefore) expect(next.spreads[3].elements).toContainEqual(e);
    expect(texts(next, 3).some((e) => e.text.includes('wander'))).toBe(true);
  });

  it('text uses the book’s styles, so a type pack restyles add-on pages', () => {
    const doc = applyPageAddon(draftedBook(tripAssets()), 2, 'left', 'text-section');
    const heading = texts(doc, 2).find((e) => e.role === 'heading')!;
    expect(heading.styleLinked).toBe(true);
    expect(heading.fontFamily).toBe(doc.style.textStyles.heading.family);
  });
});

describe('table of contents', () => {
  it('lists chapters with their first page, and follows inserted and removed spreads', () => {
    let doc = draftedBook(tripAssets());
    expect(doc.chapters.length).toBe(3);
    doc = insertAddonSpread(doc, 0, { left: 'contents' });
    const toc = () => texts(doc, 1).find((e) => e.auto === 'toc')!;
    const pages = () => texts(doc, 1).find((e) => e.auto === 'toc-pages')!;
    expect(toc().text.split('\n')).toEqual(doc.chapters.map((c) => c.title));
    const before = pages().text.split('\n').map(Number);
    expect(before).toEqual(contentsEntries(doc).map((e) => e.page));
    expect(before[0]).toBeGreaterThan(2);
    // Two more pages before every chapter: every number moves by 2.
    doc = refreshContents(insertSpreadAfter(doc, 1));
    expect(pages().text.split('\n').map(Number)).toEqual(before.map((p) => p + 2));
    doc = refreshContents(removeSpread(doc, 2));
    expect(pages().text.split('\n').map(Number)).toEqual(before);
  });

  it('refreshing an up-to-date book returns the same document', () => {
    const doc = insertAddonSpread(draftedBook(tripAssets()), 0, { left: 'contents' });
    expect(refreshContents(doc)).toBe(doc);
  });
});

const shownIssues = (doc: BookDocument, assets: PhotoAsset[]) =>
  preflight(doc, new Map(assets.map((a) => [a.id, a]))).filter((i) => ['off-page', 'empty-frame', 'missing-photo'].includes(i.code) || (i.severity === 'error' && i.code !== 'page-count')).map((i) => i.message);
const STORY = { frontPages: ['contents', 'intro'], backPages: ['notes', 'the-end'], chapterPages: true, captions: 'date' as const };
const book24 = () => createBook({ title: 'Lisbon', pages: 24 });

describe('book templates', () => {
  it.each(BOOK_TEMPLATES.map((t) => t.id))('%s: on its own, the title page and photos — no text pages', (id) => {
    const assets = tripAssets();
    const { doc } = applyBookTemplate({ ...book24(), subtitle: 'March 2026' }, assets, id);
    const t = bookTemplate(id)!;
    const theme = bookTheme(t.themeId)!;
    expect(doc.style.background).toBe(theme.background);
    expect(doc.style.textColor).toBe(theme.textColor);
    expect(doc.style.typePackId).toBe(theme.typePack);
    expect(doc.style.presetId).toBe(t.stylePresetId);
    expect(doc.template).toBe(id);
    expect(doc.cover?.layout?.spread).toBe(t.cover);
    expect(textPages(doc)).toEqual([]);
    expect(printablePages(doc).length).toBe(24);
    expect(shownIssues(doc, assets)).toEqual([]);
    expect(photosIn(doc).size).toBeGreaterThan(20);
    expect(validateDocument(structuredClone(doc) as unknown as Record<string, unknown>).id).toBe(doc.id);
  });

  it.each(BOOK_TEMPLATES.map((t) => t.id))('%s: tells the story when asked', (id) => {
    const assets = tripAssets();
    const { doc } = applyBookTemplate(book24(), assets, id, { options: STORY });
    expect(printablePages(doc).length).toBe(24);
    // Books that open on a title spread (pages 2–3) put their front matter after it.
    const opens = !!arrangementFor(id, bookTemplate(id)!.stylePresetId)?.opening;
    expect(doc.spreads[opens ? 2 : 1].layout).toEqual({ left: 'addon:contents', right: 'addon:intro' });
    const n = doc.spreads.length;
    expect(doc.spreads[n - 1].layout?.left).toBe('addon:the-end');
    expect(doc.spreads[n - 2].layout?.right).toBe('addon:notes');
    expect(textPages(doc).filter((p) => p.name.startsWith('Chapter page')).length).toBe(3);
    const toc = doc.spreads.flatMap((s) => s.elements).find((e): e is TextElement => e.type === 'text' && e.auto === 'toc')!;
    expect(toc.text.split('\n')).toEqual(doc.chapters.map((c) => c.title));
    expect(shownIssues(doc, assets)).toEqual([]);
  });

  it('switching templates keeps your choice of text pages and nothing else from the last one', () => {
    const assets = tripAssets();
    const first = applyBookTemplate(book24(), assets, 'field-notes', { options: STORY }).doc;
    const second = applyBookTemplate(first, assets, 'portfolio').doc;
    expect(textPages(second).map((p) => p.addonId)).toEqual(textPages(first).map((p) => p.addonId));
    const plain = applyBookTemplate(second, assets, 'year-review', { options: { frontPages: [], backPages: [], chapterPages: false } }).doc;
    expect(textPages(plain)).toEqual([]);
    const white = applyBookTemplate(plain, assets, 'just-photos').doc;
    expect(white.grade).toBeUndefined();
    expect(white.spreads.some((s) => s.pattern || s.elements.some((e) => e.decor))).toBe(false);
  });

  it('removing a template leaves a plain draft: no theme, tint, decorations or text pages', () => {
    const assets = tripAssets();
    const doc = applyBookTemplate(book24(), assets, 'film-roll', { options: STORY }).doc;
    const { doc: plain } = removeBookTemplate(doc, assets);
    expect(plain.template).toBeUndefined();
    expect(plain.templateOptions).toBeUndefined();
    expect(plain.grade).toBeUndefined();
    expect(textPages(plain)).toEqual([]);
    expect(plain.spreads.some((s) => s.elements.some((e) => e.decor))).toBe(false);
    expect(photosIn(plain).size).toBeGreaterThan(20);
  });

  it('too few photos: a shorter book, or blank pages at the binding’s minimum — never filler text', () => {
    const assets = tripAssets().slice(0, 13);
    const short = applyBookTemplate(createBook({ title: 'Lisbon', pages: 40 }), assets, 'travel-journal').doc;
    expect(printablePages(short).length).toBeLessThanOrEqual(14);
    expect(textPages(short)).toEqual([]);
    const bound = createBook({ title: 'Lisbon', pages: 40, printerId: 'lulu', bindingId: 'hardcover', sizeId: 'lulu-sq85' });
    const { doc, report } = applyBookTemplate(bound, assets, 'travel-journal');
    expect(printablePages(doc).length).toBe(24);
    expect(textPages(doc)).toEqual([]);
    expect(report.notes.join(' ')).toContain('blank');
  });

  it('redrafting keeps the template’s pages and the words typed on them', () => {
    const assets = tripAssets();
    const doc = applyBookTemplate(book24(), assets, 'travel-journal', { options: STORY }).doc;
    const edited = { ...doc, spreads: doc.spreads.map((s, i) => (i === 1 ? { ...s, elements: s.elements.map((e) => (e.type === 'text' && e.role === 'body' && !e.auto ? { ...e, text: 'Our words' } : e)) } : s)) };
    const again = draftBook(edited, assets, { ...edited.generation!.settings, seed: 2 }).doc;
    expect(texts(again, 1).some((e) => e.text === 'Our words')).toBe(true);
    // …and so does moving to another template, in its type.
    const moved = applyBookTemplate(edited, assets, 'wedding').doc;
    const words = texts(moved, 1).find((e) => e.text === 'Our words')!;
    expect(words.fontFamily).toBe(moved.style.textStyles.body.family);
  });

  it('a theme changes in place: same photos and layout, new colours and type', () => {
    const assets = tripAssets();
    const doc = applyBookTemplate(book24(), assets, 'travel-journal').doc;
    const next = changeTheme(doc, 'navy', true);
    const frames = (d: BookDocument) => d.spreads.map((s) => s.elements.filter((e) => e.type === 'image').map((e) => [e.id, ...[e.xMm, e.yMm, e.widthMm].map((v) => v.toFixed(3))]));
    expect(frames(next)).toEqual(frames(doc));
    expect(next.style.background).toBe(bookTheme('navy')!.background);
    expect(decorateBook(next, []).spreads.some((s) => s.elements.some((e) => e.decor || e.groupId))).toBe(false);
  });

  it('decorations come off cleanly, putting every photo back in its frame', () => {
    const assets = tripAssets();
    const prints = applyBookTemplate(book24(), assets, 'travel-journal', { options: { decor: [] } }).doc;
    const quiet = applyBookTemplate(book24(), assets, 'portfolio', { options: { decor: [] } }).doc;
    const shape = (d: BookDocument) => d.spreads.map((s) => s.elements.map((e) => [e.id, e.xMm, e.yMm, e.widthMm, e.heightMm].map((v) => (typeof v === 'number' ? v.toFixed(3) : v))));
    for (const kind of ['tape', 'prints', 'arches', 'rounded', 'circles', 'ovals', 'keyline', 'corners', 'block', 'film', 'bw', 'pattern:dots']) {
      const bare = kind === 'corners' ? quiet : prints; // corners go on straight photos only
      const on = decorateBook(bare, [kind]);
      expect(on, kind).not.toEqual(bare);
      expect(shape(decorateBook(on, [])), kind).toEqual(shape(bare));
    }
  });

  it('keeps locked spreads', () => {
    const assets = tripAssets();
    const doc = draftedBook(assets);
    const locked = { ...doc.spreads[4], locked: true };
    const withLock = { ...doc, spreads: doc.spreads.map((s, i) => (i === 4 ? locked : s)) };
    const { doc: themed } = applyBookTemplate(withLock, assets, 'wedding');
    expect(themed.spreads.some((s) => s.id === locked.id && s.locked)).toBe(true);
  });
});

describe('arrangements: spreads designed as a whole', () => {
  const mixed = (n = 60) => Array.from({ length: n }, (_, i) => fakeAsset({ day: 1 + Math.floor(i / 20), minute: (i % 20) * 25, ...(i % 3 === 1 ? { widthPx: 4000, heightPx: 6000 } : { widthPx: 6000, heightPx: 4000 }) }));
  const layouts = (doc: BookDocument) => doc.spreads.slice(1, -1).map((s) => s.layout?.spread ?? `${s.layout?.left}|${s.layout?.right}`);

  it('no two templates look alike: each has its own spreads, and its own cover', () => {
    const own = BOOK_TEMPLATES.map((t) => arrangementFor(t.id, t.stylePresetId)!);
    expect(new Set(own.map((a) => a.spreads[0].join('|'))).size).toBe(BOOK_TEMPLATES.length);
    expect(new Set(BOOK_TEMPLATES.map((t) => t.cover)).size).toBe(BOOK_TEMPLATES.length);
    for (const t of BOOK_TEMPLATES) expect(COVER_TEMPLATES.some((c) => c.id === t.cover), t.id).toBe(true);
  });

  it('every arrangement is made of real page layouts, and can stretch to few photos', () => {
    for (const a of [...BOOK_TEMPLATES.map((t) => arrangementFor(t.id, t.stylePresetId)!), ...STYLE_PRESETS.flatMap((p) => arrangementFor(undefined, p.id) ?? [])]) {
      for (const id of [...a.spreads.flat(), ...a.pages, a.title]) expect(template(id), id).toBeDefined();
      expect(Math.min(...a.spreads.map(([l, r]) => [l, r].reduce((n, id) => n + (id ? template(id)!.imageCount : 0), 0)))).toBeLessThanOrEqual(3);
    }
  });

  it.each(BOOK_TEMPLATES.map((t) => t.id))('%s: every spread is one of its own designs, and the signature one is there to preview', (id) => {
    const assets = mixed();
    const { doc } = applyBookTemplate(book24(), assets, id);
    const a = arrangementFor(id, bookTemplate(id)!.stylePresetId)!;
    const designs = new Set(['panorama', ...(a.opening ? [a.opening.titleSpread] : []), ...a.spreads.flatMap(([l, r]) => (r ? [`${l}|${r}`, `${r}|${l}`] : [l, `${l}-turned`]))]);
    for (const l of layouts(doc)) expect(designs.has(l), l).toBe(true);
    expect(signatureSpread(doc)).toBeDefined();
    const used = doc.spreads.flatMap((s) => s.elements).flatMap((e) => (e.type === 'image' && e.assetId ? [e.assetId] : []));
    expect(new Set(used).size, 'no photo twice').toBe(used.length);
    expect(shownIssues(doc, assets)).toEqual([]);
  });

  it.each(['sq8', 'land10x8', 'port8x10', 'a4p'])('every template fits a %s book, covers included', (sizeId) => {
    const assets = mixed();
    for (const t of BOOK_TEMPLATES) {
      const { doc } = applyBookTemplate(createBook({ title: 'Our long summer in Portugal', pages: 24, sizeId }), assets, t.id);
      const bad = preflight(doc, new Map(assets.map((a) => [a.id, a]))).filter((i) => ['off-page', 'bleed-gap', 'empty-frame', 'inside-cover'].includes(i.code));
      expect(bad.map((i) => i.message), t.id).toEqual([]);
    }
  });

  it('favourites are never the photos left out', () => {
    const assets = mixed(90).map((a, i) => (i % 9 === 0 ? { ...a, favorite: true } : a));
    for (const t of BOOK_TEMPLATES) {
      const used = photosIn(applyBookTemplate(book24(), assets, t.id).doc);
      expect(assets.filter((a) => a.favorite && !used.has(a.id)).length, t.id).toBe(0);
    }
  });

  it('picking another layout style sets the template’s own spreads aside', () => {
    const { doc } = applyBookTemplate(book24(), mixed(), 'film-roll', { options: { stylePresetId: 'minimalist' } });
    expect(layouts(doc).some((l) => l.includes('film'))).toBe(false);
  });

  it('colour panels belong to their layout: they follow the theme, and go when the page is laid out again', () => {
    const assets = mixed();
    const doc = applyBookTemplate(book24(), assets, 'colour-block').doc;
    const parts = (d: BookDocument) => d.spreads.flatMap((s) => s.elements).filter((e) => e.layoutPart);
    expect(parts(doc).length).toBeGreaterThan(4);
    const red = changeTheme(doc, 'kraft', false);
    expect(parts(red).every((e) => e.type === 'shape' && e.fill === bookTheme('kraft')!.accent)).toBe(true);
    const i = doc.spreads.findIndex((s) => s.elements.some((e) => e.layoutPart));
    const map = new Map(assets.map((a) => [a.id, a]));
    for (let seed = 1; seed < 12; seed++) {
      const s = shuffleSpreadLayout(doc, i, map, seed).spreads[i];
      const wanted = (['left', 'right'] as const).flatMap((side) => template(s.layout?.[side] ?? '')?.slots ?? []).filter((x) => x.kind === 'panel').length;
      expect(s.elements.filter((e) => e.layoutPart).length).toBe(wanted);
    }
  });

  it('photos in spread layouts run across the fold, and can be turned round', () => {
    // Edition spreads are composed page by page (every slot names its page) so facing pages keep their
    // shared lines; they need not cross the fold. Spreads measured across both pages must.
    const byPage = (t: (typeof TEMPLATES)[number]) => t.slots.every((s) => s.page);
    const spreads = TEMPLATES.filter((t) => t.scope === 'spread' && t.imageCount > 0 && t.id !== 'panorama' && !byPage(t));
    const book = book24();
    for (const t of spreads) {
      const W = book.settings.trimWidthMm;
      const rects = resolveTemplate(t, 'spread', book.settings, book.style).filter((r) => r.slot.kind === 'image').map((r) => r.rect);
      expect(rects.some((r) => r.x < W - 5 && r.x + r.w > W + 5), t.id).toBe(true);
    }
    const [a, b] = [template('feature')!, template('feature-turned')!].map((t) => resolveTemplate(t, 'spread', book.settings, book.style)[0].rect);
    expect(a.x + a.w).toBeCloseTo(2 * book.settings.trimWidthMm - b.x, 3);
  });

  it('a cover design’s shading stays on the cover, and goes when the design does', () => {
    const assets = mixed(24);
    const map = new Map(assets.map((a) => [a.id, a]));
    const tie = applyBookTemplate(book24(), assets, 'evening').doc;
    const front = (d: BookDocument) => d.cover!.elements.find((e): e is ImageElement => e.type === 'image' && e.xMm >= d.settings.trimWidthMm)!;
    expect(front(tie).adjust?.wash).toBeDefined();
    const next = applyBookTemplate(applyCoverTemplate(tie, 'cover-snapshot', map, assets), assets, 'just-photos').doc;
    for (const e of [...next.spreads, next.cover!].flatMap((s) => s.elements)) if (e.type === 'image') expect([e.adjust, e.photoShadow]).toEqual([undefined, undefined]);
    // Your own colours do come along.
    const bw = adjustPhotos(next, next.cover!.id, [front(next).id], gradeFromPreset('bw'));
    const shaded = front(applyCoverTemplate(bw, 'cover-masthead', map, assets));
    expect(shaded.adjust).toMatchObject({ mono: 'bw', wash: expect.anything() });
  });

  it.each(COVER_TEMPLATES.map((c) => c.id))('%s: works with many photos, one, or none, and keeps the front photo when applied again', (id) => {
    const assets = mixed(12);
    const map = new Map(assets.map((a) => [a.id, a]));
    const doc = applyBookTemplate({ ...book24(), subtitle: 'March 2026' }, assets, 'just-photos').doc;
    const once = applyCoverTemplate(doc, id, map, assets);
    const front = (d: BookDocument) => d.cover!.elements.filter((e): e is ImageElement => e.type === 'image').map((e) => e.assetId);
    expect(front(applyCoverTemplate(once, id, map, assets))).toEqual(front(once));
    expect(new Set(front(once)).size).toBe(front(once).length);
    expect(once.cover!.elements.filter((e) => e.type === 'text' && e.role === 'title').length).toBe(1);
    for (const some of [[], assets.slice(0, 1)]) expect(applyCoverTemplate(createBook({ title: 'T' }), id, new Map(some.map((a) => [a.id, a])), some).cover!.elements.length).toBeGreaterThan(0);
  });
});

describe('editions', () => {
  // Each has its own title page; all but XXL (photos to every edge, so nowhere to put them) number their pages.
  const editions = BOOK_TEMPLATES.filter((t) => arrangementFor(t.id, t.stylePresetId)?.title.startsWith('ti-'));

  it('each is a whole design of its own: type, colours, title page and cover nobody else uses', () => {
    expect(editions.length).toBe(8);
    expect(new Set(editions.map((t) => bookTheme(t.themeId)!.typePack)).size).toBe(8);
    for (const t of editions) {
      const theme = bookTheme(t.themeId)!;
      expect(theme.accents?.length, t.id).toBe(2);
      expect(arrangementFor(t.id, t.stylePresetId)!.title, t.id).toMatch(/^ti-/);
    }
  });

  it.each(editions.filter((t) => t.id !== 'xxl').map((t) => t.id))('%s: page numbers say the page they are on, and stay right when pages move', (id) => {
    const assets = tripAssets();
    const { doc } = applyBookTemplate(book24(), assets, id);
    const folios = (d: BookDocument) => d.spreads.flatMap((s, i) => s.elements.flatMap((e) => (e.type === 'text' && e.auto === 'folio' ? [[e.text, String(pageNumberOf(i, pageOfElement(e, d), d.spreads.length))]] : [])));
    expect(folios(doc).length).toBeGreaterThan(4);
    for (const [shown, real] of folios(doc)) expect(shown).toBe(real);
    const moved = refreshContents(insertSpreadAfter(doc, 1));
    for (const [shown, real] of folios(moved)) expect(shown).toBe(real);
    // Off with the decorations.
    expect(folios(decorateBook(doc, []))).toEqual([]);
  });
});

describe('places for words', () => {
  const words = (doc: BookDocument) => doc.spreads.flatMap((s) => s.elements).filter((e): e is TextElement => e.type === 'text' && !!e.placeholder);

  it('a template suggests headlines and captions; photos only has none', () => {
    const assets = tripAssets();
    const doc = applyBookTemplate(book24(), assets, 'coastline').doc;
    expect(words(doc).length).toBeGreaterThan(5);
    expect(placeholderCount(doc)).toBe(words(doc).length);
    expect(textPages(doc)).toEqual([]);
    expect(words(applyBookTemplate(book24(), assets, 'coastline', { options: { headlines: false } }).doc)).toEqual([]);
    expect(words(clearPlaceholders(doc))).toEqual([]);
    // Nothing left over to complain about before printing.
    expect(preflight(doc, new Map(assets.map((a) => [a.id, a]))).some((i) => i.code === 'placeholder')).toBe(false);
  });

  it('typing over one makes it yours: it stays through a redraft, and another template uses it', () => {
    const assets = tripAssets();
    const doc = applyBookTemplate(book24(), assets, 'coastline').doc;
    const index = doc.spreads.findIndex((s) => s.elements.some((e) => e.type === 'text' && e.slot === 'headline'));
    const el = doc.spreads[index].elements.find((e) => e.type === 'text' && e.slot === 'headline')!;
    const typed = updateElement(doc, doc.spreads[index].id, el.id, { text: 'Down to the harbour' });
    expect(typed.spreads[index].elements.find((e) => e.id === el.id)).not.toHaveProperty('placeholder');
    // Restyling one is not typing over it.
    expect(updateElement(doc, doc.spreads[index].id, el.id, { color: '#ff0000' }).spreads[index].elements.find((e) => e.id === el.id)).toHaveProperty('placeholder', true);
    const has = (d: BookDocument) => d.spreads.flatMap((s) => s.elements).some((e) => e.type === 'text' && e.text === 'Down to the harbour' && !e.placeholder);
    expect(has(draftBook(typed, assets, typed.generation!.settings).doc)).toBe(true);
    expect(has(clearPlaceholders(typed))).toBe(true);
  });

  it('months and plates count up through the book', () => {
    for (const [id, slot, first] of [['baby', 'number', ['1', '2']], ['garden', 'plate', ['Plate I', 'Plate II']]] as const) {
      const found = applyBookTemplate(createBook({ title: 'T', pages: 40 }), tripAssets(), id).doc.spreads.flatMap((s) => [...s.elements].sort((a, b) => a.xMm - b.xMm)).flatMap((e) => (e.type === 'text' && e.slot === slot ? [e.text] : []));
      expect(found.slice(0, 2)).toEqual(first);
    }
  });

  it('follow the theme: a headline on a colour panel still reads on the new one', () => {
    const doc = applyBookTemplate(book24(), tripAssets(), 'little-adventures').doc;
    const on = (d: BookDocument) => d.spreads.flatMap((s) => s.elements).find((e): e is TextElement => e.type === 'text' && e.tone === 'onAccent')!;
    const next = changeTheme(doc, 'noir', false);
    expect(on(next).color).toBe(toneColor(next.style, 'onAccent'));
    expect(on(changeTheme(doc, 'cobalt', false)).color).toBe('#ffffff');
  });
});

describe('text pages', () => {
  it('come out one at a time, leaving every other page as it was', () => {
    const assets = tripAssets();
    const doc = applyBookTemplate(book24(), assets, 'just-photos', { options: STORY }).doc;
    const contents = textPages(doc).find((p) => p.addonId === 'contents')!;
    const { doc: next, report } = removeTextPages(doc, assets, [contents]);
    expect(report).toMatchObject({ removed: 1, filled: 1, dropped: 0 });
    expect(textPages(next).some((p) => p.addonId === 'contents')).toBe(false);
    expect(next.spreads.slice(2).map((s) => s.elements)).toEqual(doc.spreads.slice(2).map((s) => s.elements));
    expect(next.templateOptions?.frontPages).toEqual(['intro']);
    expect(shownIssues(next, assets)).toEqual([]);
  });

  it('all come out together, and stay out when the book is redrafted', () => {
    const assets = tripAssets();
    const doc = applyBookTemplate(createBook({ title: 'Lisbon', pages: 30 }), assets, 'travel-journal', { options: STORY }).doc;
    const { doc: next, report } = removeTextPages(doc, assets, textPages(doc));
    expect(textPages(next)).toEqual([]);
    expect(report.dropped).toBe(2); // the contents + introduction spread
    expect(textPages(draftBook(next, assets, { ...next.generation!.settings, seed: 2 }).doc)).toEqual([]);
  });

  it('books made from a template before choices were recorded can be adjusted too', () => {
    const assets = tripAssets();
    const { templateOptions: _o, ...old } = applyBookTemplate(book24(), assets, 'wedding', { options: STORY }).doc;
    expect(currentOptions(old)).toMatchObject({ frontPages: ['contents', 'intro'], backPages: ['notes', 'the-end'], chapterPages: true });
    expect(textPages(removeTextPages(old, assets, textPages(old)).doc)).toEqual([]);
    expect(textPages(removeBookTemplate(old, assets).doc)).toEqual([]);
  });

  it('the plain draft’s filler pages come out too; locked ones stay', () => {
    const assets = tripAssets().slice(0, 12);
    const doc = generateDraft(book24(), assets, { targetPages: 24, stylePresetId: 'editorial', ordering: 'chronological', includeCaptions: true, seed: 1 }).doc;
    const fillers = textPages(doc);
    expect(fillers.length).toBeGreaterThan(3);
    const lockedId = fillers[0].spreadId;
    const withLock = { ...doc, spreads: doc.spreads.map((s) => (s.id === lockedId ? { ...s, locked: true } : s)) };
    const { doc: next } = removeTextPages(withLock, assets, textPages(withLock));
    expect(textPages(next).every((p) => p.spreadId === lockedId)).toBe(true);
    expect(textPages(next).length).toBeGreaterThan(0);
  });

  it('a page design can be added without redrafting', () => {
    const assets = tripAssets();
    const doc = applyBookTemplate(book24(), assets, 'just-photos').doc;
    const front = addTextPage(doc, assets, 'dedication').doc;
    expect(front.spreads[1].layout?.left).toBe('addon:dedication');
    expect(front.spreads.slice(2).map((s) => s.id)).toEqual(doc.spreads.slice(1).map((s) => s.id));
    const both = addTextPage(front, assets, 'notes');
    expect(both.doc.spreads[both.spreadIndex].layout?.right).toBe('addon:notes');
    expect(both.doc.templateOptions).toMatchObject({ frontPages: ['dedication'], backPages: ['notes'] });
  });

  it('undated photos stay in the chapter around them (no opener of their own)', () => {
    const assets = [...tripAssets(), fakeAsset({ capturedAt: null }), fakeAsset({ capturedAt: null })];
    const { doc } = applyBookTemplate(book24(), assets, 'travel-journal', { options: STORY });
    expect(textPages(doc).filter((p) => p.name.startsWith('Chapter page')).length).toBe(doc.chapters.length);
  });
});
