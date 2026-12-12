import { describe, expect, it } from 'vitest';
import { applyBookTemplate, arrangementFor, bookTemplate, bookTheme, createBook, template, TYPE_PACKS } from '../src/core';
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
      for (const id of [...a.spreads.flat(), ...a.pages, a.title]) {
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
});
