// Photos turned into art: every effect redraws a picture the same way each time, keeps its size and
// see-through parts, prints as it shows, and comes off again cleanly.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp, { type Sharp } from 'sharp';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ART_EFFECTS, COVER_TEMPLATES, NO_GRADE, applyBookTemplate, applyCoverTemplate, artOf, bookInks, cleanArt, createBook, decorateBook, gradeChainKey, isNeutralGrade, makeImageElement, newArt, readableOn, spineTextElement, stylize,
  type ArtImage, type ColorGrade, type ImageElement, type PhotoArt, type PhotoAsset,
} from '../src/core';
import { artFile } from '../src/server/art';
import { renderPhoto } from '../src/server/photo';
import { fakeAsset, resetFakeAssets } from './helpers';

const W = 240;
const H = 160;
/** A bright sky, a dark hill and a red house; `clear`: the sky is see-through. */
function picture(scale = 1, clear = false): ArtImage {
  const [w, h] = [W * scale, H * scale];
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [u, v] = [x / w, y / h];
      const house = u > 0.55 && u < 0.75 && v > 0.45 && v < 0.75;
      const hill = v > 0.6 + 0.1 * Math.sin(u * 5);
      const c = house ? [200, 50, 40] : hill ? [30, 60, 40] : [150 + 80 * v, 190 + 40 * v, 235];
      data.set([...c, clear && !house && !hill ? 0 : 255], (y * w + x) * 4);
    }
  }
  return { data, width: w, height: h };
}
const style = createBook({ title: 'T' }).style;
const distinct = (p: ArtImage) => new Set(Array.from({ length: p.width * p.height }, (_, i) => p.data.slice(i * 4, i * 4 + 3).join())).size;

beforeEach(() => resetFakeAssets());

describe('effects', () => {
  it.each(ART_EFFECTS.map((e) => e.id))('%s: changes the picture, the same way every time, at every size setting', (id) => {
    const small = picture();
    const full = picture(2);
    const results = [0, 50, 100].map((size) => stylize(small, full, { ...newArt(id, style), size }));
    for (const r of results) {
      expect([r.width, r.height, r.data.length]).toEqual([full.width, full.height, full.data.length]);
      expect(r.data).not.toEqual(full.data);
    }
    expect(stylize(small, full, { ...newArt(id, style), size: 50 }).data).toEqual(results[1].data);
    expect(results[0].data).not.toEqual(results[2].data);
  });

  it.each(ART_EFFECTS.filter((e) => !['sliced', 'kaleido'].includes(e.id)).map((e) => e.id))('%s: see-through parts stay see-through', (id) => {
    const full = picture(1, true);
    const r = stylize(full, full, newArt(id, style));
    for (let i = 3; i < r.data.length; i += 4) if (r.data[i] !== full.data[i]) throw new Error(`alpha changed at ${i}`);
  });

  it('prints use only their inks, and cut paper only as many colours as asked', () => {
    const p = picture();
    const inks = ['#102030', '#f0e0d0'];
    const corners = [[16, 32, 48], [240, 224, 208]];
    const r = stylize(p, p, { id: 'halftone', inks });
    // Ink, paper, and what lies between them at the edge of a dot.
    for (let i = 0; i < r.data.length; i += 4) for (let c = 0; c < 3; c++) expect(r.data[i + c] >= corners[0][c] && r.data[i + c] <= corners[1][c]).toBe(true);
    expect(distinct(stylize(p, p, { id: 'cutpaper', colors: 3 }))).toBeLessThan(distinct(p) / 3);
  });

  it('strength fades it in over the photo', () => {
    const p = picture();
    expect(stylize(p, p, { id: 'mosaic', strength: 0 }).data).toEqual(p.data);
  });

  it('only known effects with sane settings get through', () => {
    expect(cleanArt({ id: 'nope' })).toBeUndefined();
    expect(cleanArt('x')).toBeUndefined();
    expect(cleanArt({ id: 'halftone', size: 9999, inks: ['#fff', 'red', '#112233', '#ddeeff'], strength: -3, angleDeg: Number.NaN })).toEqual({ id: 'halftone', size: 100, inks: ['#112233', '#ddeeff'], strength: 0, angleDeg: 0 });
  });

  it('a photo’s own effect wins over its page’s and the book’s', () => {
    const g = (id: string): ColorGrade => ({ ...NO_GRADE, art: { id } });
    expect(artOf([g('paint'), g('lines'), undefined])?.id).toBe('paint');
    expect(artOf([NO_GRADE, undefined, g('lines')])?.id).toBe('lines');
    expect(isNeutralGrade(g('paint'))).toBe(false);
    expect(gradeChainKey([g('paint')])).not.toBe(gradeChainKey([g('lines')]));
  });

  it('a book’s inks run dark to light, on dark paper too', () => {
    expect(bookInks({ background: '#101114', textColor: '#f2eadb', accentColor: '#c6a15b' })).toEqual(['#101114', '#c6a15b', '#f2eadb']);
  });
});

describe('in print', () => {
  let path: string;
  let asset: PhotoAsset;
  beforeAll(async () => {
    path = join(mkdtempSync(join(tmpdir(), 'art-')), 'photo.png');
    const p = picture(5);
    await sharp(p.data, { raw: { width: p.width, height: p.height, channels: 4 } }).removeAlpha().png().toFile(path);
    asset = fakeAsset({ widthPx: p.width, heightPx: p.height });
  });

  it.each(ART_EFFECTS.map((e) => e.id))('%s: looks as it does on screen', async (id) => {
    const art: PhotoArt = newArt(id, style);
    const el: ImageElement = { ...makeImageElement({ style }, asset, { x: 0, y: 0, w: 150, h: 100 }), adjust: { ...NO_GRADE, art } };
    const print = (await renderPhoto(el, { asset, workPath: path }, 12, [el.adjust]))!;
    const screen = await artFile(path, art, 1400, false);
    const tiny = (s: Sharp) => s.removeAlpha().resize(24, 16, { fit: 'fill' }).raw().toBuffer();
    const [a, b] = await Promise.all([tiny(print.img), tiny(sharp(screen.path))]);
    const off = a.reduce((n, v, i) => n + Math.abs(v - b[i]), 0) / a.length;
    expect(off).toBeLessThan(6);
  }, 30_000);
});

describe('in books', () => {
  const photos = () => Array.from({ length: 40 }, (_, i) => fakeAsset({ minute: i * 9, ...(i % 3 === 1 ? { widthPx: 4000, heightPx: 6000 } : { widthPx: 6000, heightPx: 4000 }) }));

  it('templates turn some photos to art, and turning decorations off brings them back', () => {
    const doc = applyBookTemplate(createBook({ title: 'T', pages: 24 }), photos(), 'print-studio').doc;
    const art = (d: typeof doc) => d.spreads.flatMap((s) => s.elements).filter((e) => e.type === 'image' && e.adjust?.art);
    expect(art(doc).length).toBeGreaterThan(1);
    expect(art(doc).length).toBeLessThan(8);
    const off = decorateBook(doc, []);
    expect(art(off)).toEqual([]);
    expect(off.spreads.flatMap((s) => s.elements).some((e) => e.decor || (e.type === 'image' && e.designed))).toBe(false);
    // Moving to another template takes it all off too.
    const next = applyBookTemplate(doc, photos(), 'just-photos').doc;
    expect([...next.spreads, next.cover!].flatMap((s) => s.elements).some((e) => e.type === 'image' && e.adjust)).toBe(false);
  });

  it.each(COVER_TEMPLATES.filter((c) => c.group).map((c) => c.id))('%s: covers the case, with a spine that reads', (id) => {
    const assets = photos();
    const doc = applyCoverTemplate(createBook({ title: 'Lisbon', pages: 160 }), id, new Map(assets.map((a) => [a.id, a])), assets);
    const spine = spineTextElement(doc);
    if (spine?.type === 'text' && doc.cover!.background) expect(spine.color).toBe(readableOn(doc.cover!.background));
    // A plain cover after it has no cloth left over.
    const plain = applyCoverTemplate(doc, 'cover-band', new Map(assets.map((a) => [a.id, a])), assets);
    expect([plain.cover!.background, plain.cover!.pattern]).toEqual([undefined, undefined]);
    expect(plain.cover!.elements.some((e) => e.type === 'image' && e.adjust?.art)).toBe(false);
  });
});
