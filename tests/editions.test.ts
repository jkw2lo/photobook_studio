import { describe, expect, it } from 'vitest';
import { COVER_TEMPLATES, applyBookTemplate, arrangementFor, bookTemplate, bookTheme, changeTheme, createBook, editionCovers, editionPalettes, template, TYPE_PACKS } from '../src/core';
import { EDITION_LAYOUTS, EDITION_TEMPLATES } from '../src/core/editions';
import { fakeAsset, resetFakeAssets } from './helpers';

// Editions are the book designs validated in the Design Lab (design-lab/, docs/DESIGN_LAB.md).

const trip = () => {
  resetFakeAssets();
  // A trip's worth of photos over five days, mixed shapes (fakeAsset alternates landscape and portrait).
  return Array.from({ length: 48 }, (_, i) => fakeAsset({ day: 1 + Math.floor(i / 10), minute: (i % 10) * 40 }));
};

describe('editions', () => {
  it('there are six, each with its own theme, type pack, arrangement and layouts', () => {
    expect(EDITION_TEMPLATES.map((t) => t.id)).toEqual(['ed-travel', 'ed-quiet', 'ed-monograph', 'ed-grandtour', 'ed-atelier', 'ed-heritage']);
    for (const t of EDITION_TEMPLATES) {
      expect(bookTemplate(t.id)).toBe(t);
      expect(bookTheme(t.themeId), t.id).toBeDefined();
      expect(TYPE_PACKS.some((p) => p.id === bookTheme(t.themeId)!.typePack), t.id).toBe(true);
      const a = arrangementFor(t.id, t.stylePresetId)!;
      // Every layout an edition uses is its own: editions don't borrow from other templates.
      for (const id of [...a.spreads.flat(), ...a.pages, a.title, a.opening!.halfTitle, a.opening!.titleSpread]) {
        expect(template(id), id).toBeDefined();
        expect(id.startsWith(`${t.id}-`), id).toBe(true);
      }
    }
  });

  it('layouts keep photos in their own shape wherever they are not deliberately cropped to a page or cell', () => {
    for (const l of EDITION_LAYOUTS) {
      for (const s of l.slots.filter((x) => x.kind === 'image')) {
        // A photo slot either keeps the photo's shape, crops to a fixed band, or runs off an edge (a bleed or a butted cell).
        expect(s.fit === 'photo' || typeof s.fit === 'number' || !!s.to?.length || s.flush, `${l.id}`).toBe(true);
      }
    }
  });

  it.each(EDITION_TEMPLATES.map((t) => t.id))('%s drafts a whole book with variety, and pauses stay rare', (id) => {
    const assets = trip();
    const book = createBook({ title: 'Trip', pages: 24 });
    const { doc } = applyBookTemplate(book, assets, id, { targetPages: 24 });
    const used = doc.spreads.flatMap((s) => [s.layout?.left, s.layout?.right, s.layout?.spread]).filter((x): x is string => !!x && x.startsWith(`${id}-`));
    expect(new Set(used).size, used.join()).toBeGreaterThanOrEqual(5);
    const quiet = doc.spreads.filter((s) => s.layout?.spread === `${id}-quiet`).length;
    expect(quiet).toBeLessThanOrEqual(2);
    expect(doc.style.themeId).toBe(id);
  });

  it.each(EDITION_TEMPLATES.map((t) => t.id))('%s opens on a half-title, then a title spread with its photo across pages 2–3', (id) => {
    const assets = trip();
    const { doc } = applyBookTemplate(createBook({ title: 'Trip', pages: 24 }), assets, id, { targetPages: 24 });
    expect(doc.spreads[0].layout?.right).toBe(`${id}-halftitle`);
    expect(doc.spreads[0].elements.some((e) => e.type === 'image')).toBe(false);
    expect(doc.spreads[0].elements.some((e) => e.type === 'text' && e.text === 'Trip')).toBe(true);
    expect(doc.spreads[1].layout?.spread).toBe(`${id}-titlespread`);
    expect(doc.spreads[1].elements.filter((e) => e.type === 'image' && e.assetId).length).toBe(1);
    expect(doc.spreads[1].elements.some((e) => e.type === 'text' && e.text === 'Trip')).toBe(true);
  });

  it('when pages 2–3 are locked, the book keeps them and opens on page 1 as before', () => {
    const assets = trip();
    const first = applyBookTemplate(createBook({ title: 'Trip', pages: 24 }), assets, 'ed-quiet', { targetPages: 24 }).doc;
    const locked = { ...first, spreads: first.spreads.map((sp, i) => (i === 1 ? { ...sp, locked: true } : sp)) };
    const { doc } = applyBookTemplate(locked, assets, 'ed-travel', { targetPages: 24 });
    expect(doc.spreads[1].id).toBe(locked.spreads[1].id);
    expect(doc.spreads[1].layout).toEqual(locked.spreads[1].layout);
    expect(doc.spreads[0].layout?.right).toBe('ed-travel-title');
  });

  it('each edition offers its own colours (four) and covers (three, its own first)', () => {
    for (const t of EDITION_TEMPLATES) {
      const p = editionPalettes(t.id);
      expect(p[0]).toBe(t.themeId);
      expect(p).toHaveLength(4);
      for (const id of p) expect(bookTheme(id)?.typePack, id).toBe(bookTheme(t.themeId)!.typePack);
      const c = editionCovers(t.id);
      expect(c[0]).toBe(t.cover);
      expect(new Set(c).size).toBe(3);
      for (const id of c) expect(COVER_TEMPLATES.some((x) => x.id === id), id).toBe(true);
    }
    expect(editionPalettes('just-photos')).toEqual([]);
  });

  it('a new colour reaches the colour cover and colour pages, not only shapes', () => {
    const { doc } = applyBookTemplate(createBook({ title: 'Trip', pages: 24 }), trip(), 'ed-grandtour', { targetPages: 24 });
    expect(doc.cover?.background).toBe('#8c2f25');
    const blue = changeTheme(doc, 'ed-grandtour-ink', true);
    expect(blue.cover?.background).toBe('#22344f');
    const shapes = blue.spreads.flatMap((s) => s.elements).filter((e) => e.type === 'shape');
    expect(shapes.every((e) => e.type === 'shape' && e.fill !== '#8c2f25')).toBe(true);
  });

  it('a book with no photo to spare for the title spread gets the title alone, never an empty frame', () => {
    const few = trip().slice(0, 8);
    const { doc } = applyBookTemplate(createBook({ title: 'Trip', pages: 24 }), few, 'ed-grandtour', { targetPages: 24 });
    const opening = doc.spreads[1];
    expect(opening.layout?.spread).toBe('ed-grandtour-titlespread');
    expect(opening.elements.some((e) => e.type === 'image' && !e.assetId)).toBe(false);
    expect(opening.elements.some((e) => e.type === 'text' && e.text === 'Trip')).toBe(true);
  });
});
