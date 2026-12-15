import { describe, expect, it } from 'vitest';
import { createBook, describeElements, migrateDocument, photosOnTable, placeFromTable, putOnTable, removeFromTable, type BookDocument, type Element } from '../src/core';

// The side table (core/sideTable): things set aside while rearranging, put back on any page.

const W = () => createBook({ title: 'T' }).settings.trimWidthMm;

function photo(id: string, x: number, y: number, extra: Partial<Element> = {}): Element {
  return { id, type: 'image', assetId: `asset-${id}`, xMm: x, yMm: y, widthMm: 40, heightMm: 30, rotationDeg: 0, fit: 'cover', crop: { x: 0, y: 0, w: 1, h: 1 }, borderMm: 0, ...extra } as unknown as Element;
}
function text(id: string, x: number, y: number, extra: Partial<Element> = {}): Element {
  return { id, type: 'text', text: 'Hello', xMm: x, yMm: y, widthMm: 50, heightMm: 10, rotationDeg: 0, ...extra } as unknown as Element;
}
function book(els: Element[]): BookDocument {
  const doc = createBook({ title: 'T', pages: 20 });
  return { ...doc, spreads: doc.spreads.map((s, i) => (i === 3 ? { ...s, elements: els } : s)) };
}

describe('side table', () => {
  it('copies leave the page as it was; moves take things off it', () => {
    const doc = book([photo('a', 20, 20), text('b', 20, 60)]);
    const s = doc.spreads[3];
    const copied = putOnTable(doc, s.id, ['a'], { move: false }).doc;
    expect(copied.spreads[3].elements).toHaveLength(2);
    expect(copied.sideTable).toHaveLength(1);
    const moved = putOnTable(copied, s.id, ['a', 'b'], { move: true }).doc;
    expect(moved.spreads[3].elements).toHaveLength(0);
    expect(moved.sideTable!.map((x) => x.label)).toEqual(['Photo and text', 'Photo']);
  });

  it('keeps groups together and says where things came from', () => {
    const doc = book([photo('a', 20, 20, { groupId: 'g' }), text('b', 20, 60, { groupId: 'g' }), photo('c', W() + 20, 20)]);
    const r = putOnTable(doc, doc.spreads[3].id, ['a'], { move: true });
    const item = r.doc.sideTable![0];
    expect(item.elements.map((e) => e.id).sort()).toEqual(['a', 'b']);
    expect(item.from).toBe('Page 6');
    expect(r.doc.spreads[3].elements.map((e) => e.id)).toEqual(['c']);
  });

  it('puts things back in the same spot on the same side of another spread, with new ids', () => {
    const doc = book([photo('a', W() + 30, 25)]);
    const on = putOnTable(doc, doc.spreads[3].id, ['a'], { move: true }).doc;
    const target = on.spreads[6];
    const r = placeFromTable(on, on.sideTable![0].id, target.id);
    const placed = r.doc.spreads[6].elements.find((e) => e.id === r.newIds[0])!;
    expect(placed.id).not.toBe('a');
    expect(placed.xMm).toBeCloseTo(W() + 30);
    expect(placed.yMm).toBeCloseTo(25);
    expect(r.doc.sideTable).toHaveLength(0);
  });

  it('lands where it is dropped, and a pasted copy stays on the table', () => {
    const doc = book([photo('a', 20, 20)]);
    const on = putOnTable(doc, doc.spreads[3].id, ['a'], { move: false }).doc;
    const r = placeFromTable(on, on.sideTable![0].id, on.spreads[5].id, { at: { x: 100, y: 80 }, keep: true });
    const el = r.doc.spreads[5].elements[0];
    expect(el.xMm + el.widthMm / 2).toBeCloseTo(100);
    expect(el.yMm + el.heightMm / 2).toBeCloseTo(80);
    expect(r.doc.sideTable).toHaveLength(1);
  });

  it('leaves locked things where they are when moving, and won’t add to a locked spread', () => {
    const doc = book([photo('a', 20, 20, { locked: true })]);
    expect(() => putOnTable(doc, doc.spreads[3].id, ['a'], { move: true })).toThrow(/Locked/);
    const on = putOnTable(doc, doc.spreads[3].id, ['a'], { move: false }).doc;
    expect(on.sideTable![0].elements[0].locked).toBe(false);
    const locked = { ...on, spreads: on.spreads.map((s, i) => (i === 5 ? { ...s, locked: true } : s)) };
    expect(() => placeFromTable(locked, on.sideTable![0].id, locked.spreads[5].id)).toThrow(/locked/);
  });

  it('counts photos on the table as in use, survives saving, and can be cleared', () => {
    const doc = book([photo('a', 20, 20)]);
    const on = putOnTable(doc, doc.spreads[3].id, ['a'], { move: true }).doc;
    expect(photosOnTable(on)).toEqual(['asset-a']);
    const reopened = migrateDocument(JSON.parse(JSON.stringify(on)));
    expect(reopened.sideTable).toHaveLength(1);
    expect(removeFromTable(reopened, reopened.sideTable![0].id).sideTable).toHaveLength(0);
  });

  it('a full-bleed photo is still from its own page', () => {
    const b = createBook({ title: 'T' }).settings.bleedMm;
    const doc = book([photo('a', -b, -b, { widthMm: W() + b, heightMm: 100 } as Partial<Element>)]);
    expect(putOnTable(doc, doc.spreads[3].id, ['a'], { move: true }).doc.sideTable![0].from).toBe('Page 6');
  });

  it('names what is on it', () => {
    expect(describeElements([photo('a', 0, 0), photo('b', 0, 0), text('c', 0, 0)])).toBe('2 photos and text');
  });
});
