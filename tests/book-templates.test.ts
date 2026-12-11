// Book templates, themes, decorations and text pages: whole-book looks you can adjust or take off;
// add-on pages (contents, text sections, quotes…); the contents page keeps itself up to date.
import { beforeEach, describe, expect, it } from 'vitest';
import {
  BOOK_TEMPLATES, PAGE_ADDONS, addTextPage, applyBookTemplate, applyPageAddon, bookTemplate, bookTheme, changeTheme, contentsEntries, createBook, currentOptions, decorateBook, draftBook,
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
    expect(doc.spreads[1].layout).toEqual({ left: 'addon:contents', right: 'addon:intro' });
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
    const doc = applyBookTemplate(book24(), assets, 'instant-prints').doc;
    const next = changeTheme(doc, 'navy', true);
    const frames = (d: BookDocument) => d.spreads.map((s) => s.elements.filter((e) => e.type === 'image').map((e) => [e.id, ...[e.xMm, e.yMm, e.widthMm].map((v) => v.toFixed(3))]));
    expect(frames(next)).toEqual(frames(doc));
    expect(next.style.background).toBe(bookTheme('navy')!.background);
    expect(decorateBook(next, []).spreads.some((s) => s.elements.some((e) => e.decor || e.groupId))).toBe(false);
  });

  it('decorations come off cleanly, putting every photo back in its frame', () => {
    const assets = tripAssets();
    const prints = applyBookTemplate(book24(), assets, 'instant-prints', { options: { decor: [] } }).doc;
    const quiet = applyBookTemplate(book24(), assets, 'portfolio', { options: { decor: [] } }).doc;
    const shape = (d: BookDocument) => d.spreads.map((s) => s.elements.map((e) => [e.id, e.xMm, e.yMm, e.widthMm, e.heightMm].map((v) => (typeof v === 'number' ? v.toFixed(3) : v))));
    for (const kind of ['tape', 'prints', 'arches', 'rounded', 'keyline', 'corners', 'block', 'film', 'bw', 'pattern:dots']) {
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
