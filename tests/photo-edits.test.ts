// Flipping photos, filling areas, the spine, guides, duplicating, and saving edited photos for other projects.
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  COVER_INDEX, addGuide, addPhotoAt, adjustPhotos, applyCoverTemplate, areaFilledBy, clearGuides, coverFill, coverFrame, createBook, createPoster, duplicateElement, duplicateSpread,
  fillArea, fillAreas, draftBook, flipPhotos, gradeFromPreset, guidesOn, insertSpreadAfter, maxSpineSizePt, migrateDocument, moveGuide, nearestArea, pageGuideLines, reconcileCover, removeGuide, setCoverFill,
  setFramePhoto, setSpineText, shareGuide, shuffleSpreadLayout, spineText, styleSpineText, surfaceGeometry, swapFramePhotos, updateElement, updateSettings, DEFAULT_PAGE_GUIDES,
  type BookDocument, type Element, type ImageElement, type PhotoAsset,
} from '../src/core';
import { createApp } from '../src/server/app';
import type { Store } from '../src/server/db';
import { exportPosterImage } from '../src/server/imageExport';
import { renderEditedPhoto } from '../src/server/savedPhotos';
import { fakeAsset, resetFakeAssets } from './helpers';

beforeEach(() => resetFakeAssets());

const assetMap = (a: PhotoAsset[]) => new Map(a.map((x) => [x.id, x]));
const book = (pages = 24) => createBook({ title: 'Trip', printerId: 'lulu', bindingId: 'hardcover', sizeId: 'lulu-sq85', pages });
const withCover = (pages = 100) => applyCoverTemplate(book(pages), 'cover-band', new Map(), [fakeAsset(), fakeAsset()]);
const only = <T extends Element>(doc: BookDocument, spread = 1) => doc.spreads[spread].elements[0] as T;
const onePhoto = () => {
  const asset = fakeAsset({ widthPx: 4000, heightPx: 3000 });
  const b = book();
  const { doc, newId } = addPhotoAt(b, b.spreads[1].id, asset, 100, 100);
  return { doc, id: newId, asset, sid: doc.spreads[1].id };
};

describe('duplicating', () => {
  it('copies a photo with its edits, as a new element on top', () => {
    const { doc, id, sid } = onePhoto();
    const edited = flipPhotos(updateElement(doc, sid, id, { mask: { kind: 'shape', shape: 'heart' } }), sid, [id], 'x');
    const r = duplicateElement(edited, sid, id);
    const els = r.doc.spreads[1].elements as ImageElement[];
    expect(els).toHaveLength(2);
    expect(els[1].id).toBe(r.newId);
    expect(els[1]).toMatchObject({ assetId: els[0].assetId, flipX: true, mask: { kind: 'shape', shape: 'heart' }, xMm: els[0].xMm + 5 });
    // A real copy: changing one leaves the other.
    const moved = updateElement(r.doc, sid, r.newId, { mask: undefined });
    expect(only<ImageElement>(moved).mask).toBeDefined();
    expect(() => migrateDocument(JSON.parse(JSON.stringify(r.doc)))).not.toThrow();
  });

  it('copies a whole spread', () => {
    const { doc } = onePhoto();
    const r = duplicateSpread(doc, 1);
    expect(r.spreads).toHaveLength(doc.spreads.length + 1);
    expect(r.spreads[2].elements[0]).toMatchObject({ assetId: only<ImageElement>(doc).assetId });
    expect(r.spreads[2].elements[0].id).not.toBe(only(doc).id);
  });
});

describe('flipping photos', () => {
  it('mirrors what shows, and flipping twice changes nothing', () => {
    const { doc, id, sid } = onePhoto();
    const cut = updateElement(doc, sid, id, { crop: { cx: 0.3, cy: 0.4, zoom: 2 }, mask: { kind: 'cut', erase: [[{ x: 0, y: 0 }, { x: 0.2, y: 0 }, { x: 0, y: 0.2 }]] } });
    const once = flipPhotos(cut, sid, [id], 'x');
    const el = only<ImageElement>(once);
    expect(el.flipX).toBe(true);
    expect(el.crop.cx).toBeCloseTo(0.7);
    expect(el.crop.cy).toBeCloseTo(0.4);
    expect(el.mask?.kind === 'cut' && el.mask.erase[0][1].x).toBeCloseTo(0.8);
    const twice = only<ImageElement>(flipPhotos(once, sid, [id], 'x'));
    expect(twice.flipX).toBeUndefined();
    expect(twice.crop.cx).toBeCloseTo(0.3);
  });

  it('belongs to the photo: it moves on a swap, goes on a replace, and survives a new layout', () => {
    const a = fakeAsset();
    const b = fakeAsset();
    const b0 = book();
    const sid = b0.spreads[1].id;
    const one = addPhotoAt(b0, sid, a, 60, 60);
    const two = addPhotoAt(one.doc, sid, b, 300, 100);
    const flipped = adjustPhotos(flipPhotos(two.doc, sid, [one.newId], 'x'), sid, [one.newId], gradeFromPreset('bw'));
    const at = (d: BookDocument, id: string) => d.spreads[1].elements.find((e) => e.id === id) as ImageElement;
    const swapped = swapFramePhotos(flipped, { spreadId: sid, elementId: one.newId }, { spreadId: sid, elementId: two.newId }, assetMap([a, b]));
    expect([!!at(swapped, one.newId).flipX, !!at(swapped, two.newId).flipX]).toEqual([false, true]);
    expect(at(setFramePhoto(flipped, sid, one.newId, b), one.newId).flipX).toBeUndefined();
    const shuffled = shuffleSpreadLayout(flipped, 1, assetMap([a, b]), 5);
    const again = shuffled.spreads[1].elements.find((e): e is ImageElement => e.type === 'image' && e.assetId === a.id)!;
    expect(again.flipX).toBe(true);
    expect(again.adjust?.mono).toBe('bw');
    expect((shuffled.spreads[1].elements.find((e) => e.type === 'image' && e.assetId === b.id) as ImageElement).flipX).toBeUndefined();
  });

  it('leaves locked photos alone', () => {
    const { doc, id, sid } = onePhoto();
    const locked = updateElement(doc, sid, id, { locked: true });
    expect(only<ImageElement>(flipPhotos(locked, sid, [id], 'y')).flipY).toBeUndefined();
  });
});

describe('drafting again', () => {
  it('keeps each photo’s colour and mirroring, wherever it lands', () => {
    const assets = Array.from({ length: 30 }, () => fakeAsset());
    const settings = { targetPages: 24, stylePresetId: 'editorial', ordering: 'chronological' as const, includeCaptions: false };
    const first = draftBook(book(), assets, { ...settings, seed: 1 }).doc;
    const el = first.spreads[2].elements.find((e): e is ImageElement => e.type === 'image' && !!e.assetId)!;
    const edited = adjustPhotos(flipPhotos(first, first.spreads[2].id, [el.id], 'x'), first.spreads[2].id, [el.id], gradeFromPreset('bw'));
    const again = draftBook(edited, assets, { ...settings, seed: 2 }).doc;
    const all = again.spreads.flatMap((s) => s.elements).filter((e): e is ImageElement => e.type === 'image');
    const same = all.find((e) => e.assetId === el.assetId);
    if (same) expect(same).toMatchObject({ flipX: true, adjust: { mono: 'bw' } });
    expect(all.filter((e) => e.flipX).length).toBeLessThanOrEqual(1);
    expect(same).toBeDefined();
  });
});

describe('filling areas', () => {
  it('a page fill runs to the bleed outside and stops at the fold', () => {
    const { doc, id, sid } = onePhoto();
    const b = doc.settings.bleedMm;
    const W = doc.settings.trimWidthMm;
    expect(fillAreas(doc, 1).map((a) => a.id)).toEqual(['left', 'right', 'spread']);
    // The opening spread has only its right page.
    expect(fillAreas(doc, 0).map((a) => a.id)).toEqual(['right']);
    const right = only<ImageElement>(fillArea(updateElement(doc, sid, id, { rotationDeg: 12, borderMm: 4 }), sid, id, 'right'));
    expect(right).toMatchObject({ rotationDeg: 0, borderMm: 0, fit: 'cover' });
    expect([right.xMm, right.yMm, right.widthMm, right.heightMm].map((v) => +v.toFixed(3))).toEqual([W, -b, W + b, doc.settings.trimHeightMm + 2 * b].map((v) => +v.toFixed(3)));
    expect(nearestArea(fillAreas(doc, 1), { ...only(doc), xMm: 5, yMm: 5, widthMm: W * 0.9, heightMm: W * 0.9 })?.id).toBe('left');
    expect(() => fillArea(updateElement(doc, sid, id, { locked: true }), sid, id, 'left')).toThrow(/Unlock/);
  });

  it('cover fills sit behind the type, and swap between photo, colour and nothing', () => {
    const base = withCover();
    const p = fakeAsset();
    const title = base.cover!.elements.find((e) => e.type === 'text' && e.role === 'title')!;
    const index = (d: BookDocument, id: string) => d.cover!.elements.findIndex((e) => e.id === id);
    const before = base.cover!.elements.filter((e) => e.type === 'image').length;

    const front = setCoverFill(base, 'front', { kind: 'photo', asset: p });
    const fill = coverFill(front, 'front');
    expect(fill.kind).toBe('photo');
    // The photo already on the front grew; none was added.
    expect(front.cover!.elements.filter((e) => e.type === 'image')).toHaveLength(before);
    expect(index(front, fill.element!.id)).toBeLessThan(index(front, title.id));

    const coloured = setCoverFill(front, 'front', { kind: 'color', color: '#204060' });
    expect(coverFill(coloured, 'front')).toMatchObject({ kind: 'color', element: { fill: '#204060' } });
    expect(setCoverFill(coloured, 'front', { kind: 'color', color: '#ff0000' }).cover!.elements).toHaveLength(coloured.cover!.elements.length);
    expect(coverFill(setCoverFill(coloured, 'front', { kind: 'none' }), 'front').kind).toBe('none');

    // A photo across everything goes under the front's own fill.
    const both = setCoverFill(setCoverFill(coloured, 'wrap', { kind: 'photo', asset: p }), 'spine', { kind: 'color', color: '#111111' });
    const at = (id: 'wrap' | 'front' | 'spine') => index(both, coverFill(both, id).element!.id);
    expect(at('wrap')).toBeLessThan(at('front'));
    expect(at('wrap')).toBeLessThan(at('spine'));
    expect(() => setCoverFill({ ...base, cover: { ...base.cover!, locked: true } }, 'front', { kind: 'none' })).toThrow(/locked/);
  });

  it('cover fills stay fitted when the spine or the wrap changes', () => {
    const p = fakeAsset();
    let doc = withCover(100);
    for (const id of ['back', 'front'] as const) doc = setCoverFill(doc, id, { kind: 'photo', asset: p });
    doc = setCoverFill(doc, 'spine', { kind: 'color', color: '#111111' });
    const spine0 = coverFrame(doc).spineMm;
    let grown = doc;
    while (coverFrame(grown).spineMm === spine0) grown = insertSpreadAfter(grown, 2);
    grown = reconcileCover(grown);
    for (const id of ['back', 'front', 'spine'] as const) expect(coverFill(grown, id).kind, id).not.toBe('none');
    const wrapped = reconcileCover(updateSettings(grown, { coverOverrides: { ...grown.settings.coverOverrides, wrapMm: 10 } }));
    for (const id of ['back', 'front', 'spine'] as const) expect(coverFill(wrapped, id).kind, id).not.toBe('none');
    expect(wrapped.cover!.elements.every((e) => e.widthMm > 0)).toBe(true);
    // Nothing changed: the very same document.
    expect(reconcileCover(wrapped)).toBe(wrapped);
  });

  it('an older cover, with no board size recorded, still follows its spine', () => {
    const { frame: _f, ...old } = withCover(100).cover!;
    const doc = { ...withCover(100), cover: old } as BookDocument;
    const wider = reconcileCover({ ...doc, settings: { ...doc.settings, coverOverrides: { ...doc.settings.coverOverrides, spineMm: 30 } } });
    const d = 30 - old.spineMm;
    const title = (c: typeof old) => c.elements.find((e) => e.type === 'text' && e.role === 'title')!.xMm;
    expect(title(wider.cover!) - title(old)).toBeCloseTo(d, 3);
  });
});

describe('spine text', () => {
  it('turns, moves along the spine and changes size, staying centred on it', () => {
    let doc = setSpineText(withCover(200), 'Trip 2026');
    expect(spineText(doc)).toMatchObject({ direction: 'down' });
    doc = styleSpineText(doc, { place: 'top' });
    expect(spineText(doc)).toMatchObject({ direction: 'down', place: 'top' });
    doc = styleSpineText(doc, { direction: 'up', sizePt: 500 });
    expect(spineText(doc)).toMatchObject({ direction: 'up', place: 'top', sizePt: maxSpineSizePt(doc) });
    const el = doc.cover!.elements.find((e) => e.id === spineText(doc)!.elementId)!;
    const { panelW, spineMm } = coverFrame(doc);
    expect(el.xMm + el.widthMm / 2).toBeCloseTo(panelW + spineMm / 2, 3);
    expect(el.heightMm).toBeLessThan(spineMm);
    expect(areaFilledBy(fillAreas(doc, COVER_INDEX), el)).toBeUndefined();
  });
});

describe('guides', () => {
  it('belong to one spread or every spread, and never to the cover by accident', () => {
    const doc = withCover();
    const sid = doc.spreads[2].id;
    const one = addGuide(doc, sid, 'x', 50);
    const all = addGuide(one.doc, null, 'y', 80.1234);
    expect(guidesOn(all.doc, 2).map((g) => [g.axis, g.mm, g.everywhere])).toEqual([['y', 80.12, true], ['x', 50, false]]);
    expect(guidesOn(all.doc, 3)).toHaveLength(1);
    expect(guidesOn(all.doc, COVER_INDEX)).toHaveLength(0);
    expect(guidesOn(moveGuide(all.doc, sid, one.newId, 61), 2)[1].mm).toBe(61);
    const shared = shareGuide(all.doc, sid, one.newId, true);
    expect(guidesOn(shared, 4)).toHaveLength(2);
    expect(guidesOn(removeGuide(shared, null, one.newId), 2)).toHaveLength(1);
    expect(guidesOn(clearGuides(shared), 2)).toHaveLength(0);
    expect(migrateDocument(JSON.parse(JSON.stringify(shared))).guides).toEqual(shared.guides);
  });

  it('divide each page on its own', () => {
    const doc = book();
    const g = surfaceGeometry(doc, 1);
    const W = doc.settings.trimWidthMm;
    const xs = (kind: typeof DEFAULT_PAGE_GUIDES.kind, over = {}) => pageGuideLines(doc, g, { ...DEFAULT_PAGE_GUIDES, kind, ...over }).filter((l) => l.axis === 'x').map((l) => +l.at.toFixed(2));
    expect(xs('none')).toEqual([]);
    expect(xs('thirds')).toEqual([W / 3, (2 * W) / 3, W + W / 3, W + (2 * W) / 3].map((v) => +v.toFixed(2)));
    // Three columns: six edges on each page.
    expect(xs('columns', { columns: 3 })).toHaveLength(12);
    expect(xs('grid', { stepMm: 50 }).slice(0, 2)).toEqual([50, 100]);
    expect(pageGuideLines(doc, surfaceGeometry(doc, 0), { ...DEFAULT_PAGE_GUIDES, kind: 'centre' }).every((l) => l.axis === 'y' || l.at > W)).toBe(true);
  });
});

// ---- pixels: a photo that is red on the left and blue on the right, with a green top-left corner

const photoSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="600" height="800" fill="#e02020"/><rect x="600" width="600" height="800" fill="#2030e0"/><rect width="200" height="200" fill="#10c020"/></svg>`;
const hue = ([r, g, b]: number[]) => (r > 150 && g < 100 ? 'red' : b > 150 && r < 100 ? 'blue' : g > 130 && r < 100 ? 'green' : `${r},${g},${b}`);
async function pixel(image: string | Buffer, fx: number, fy: number) {
  const { data, info } = await sharp(image).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const i = (Math.min(info.height - 1, Math.floor(info.height * fy)) * info.width + Math.min(info.width - 1, Math.floor(info.width * fx))) * 4;
  return [...data.subarray(i, i + 4)];
}

describe('flipped photos in print', () => {
  let dir: string;
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'flip-'));
    await sharp(Buffer.from(photoSvg)).jpeg({ quality: 95 }).toFile(join(dir, 'p.jpg'));
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it.runIf(process.platform === 'darwin')('the printed page shows the photo mirrored', async () => {
    const asset = fakeAsset({ widthPx: 1200, heightPx: 800 });
    const poster = createPoster({ title: 'P', sizeId: 'p12x18', landscape: true });
    const sid = poster.spreads[0].id;
    const placed = addPhotoAt(poster, sid, asset, 100, 100);
    const filled = fillArea(placed.doc, sid, placed.newId, 'sheet');
    const assets = new Map([[asset.id, { asset, workPath: join(dir, 'p.jpg') }]]);
    const render = async (doc: BookDocument, name: string) => {
      await exportPosterImage(doc, assets, join(dir, name), { format: 'png', dpi: 36 });
      return join(dir, name);
    };
    const plain = await render(filled, 'a.png');
    expect([hue(await pixel(plain, 0.25, 0.8)), hue(await pixel(plain, 0.75, 0.8)), hue(await pixel(plain, 0.04, 0.05))]).toEqual(['red', 'blue', 'green']);
    const x = await render(flipPhotos(filled, sid, [placed.newId], 'x'), 'x.png');
    expect([hue(await pixel(x, 0.25, 0.8)), hue(await pixel(x, 0.75, 0.8)), hue(await pixel(x, 0.96, 0.05))]).toEqual(['blue', 'red', 'green']);
    const y = await render(flipPhotos(filled, sid, [placed.newId], 'y'), 'y.png');
    expect([hue(await pixel(y, 0.25, 0.8)), hue(await pixel(y, 0.04, 0.95))]).toEqual(['red', 'green']);
    // Cropped to the red side, then mirrored: still the red side.
    const zoomed = updateElement(filled, sid, placed.newId, { crop: { cx: 0.2, cy: 0.6, zoom: 3 } });
    const z = await render(flipPhotos(zoomed, sid, [placed.newId], 'x'), 'z.png');
    expect([hue(await pixel(z, 0.1, 0.5)), hue(await pixel(z, 0.9, 0.5))]).toEqual(['red', 'red']);
  }, 60_000);

  it('a saved edit is the photo as shown: cropped, mirrored, cut and coloured', async () => {
    const asset = fakeAsset({ widthPx: 1200, heightPx: 800 });
    const source = { asset, workPath: join(dir, 'p.jpg') };
    const b = createPoster({ title: 'P', sizeId: 'p12x18' });
    const el: ImageElement = { ...(addPhotoAt(b, b.spreads[0].id, asset, 100, 100).doc.spreads[0].elements[0] as ImageElement), widthMm: 120, heightMm: 80, borderMm: 0, crop: { cx: 0.5, cy: 0.5, zoom: 1 }, fit: 'cover' };
    const flipped = await renderEditedPhoto({ ...el, flipX: true }, source);
    expect([flipped.width, flipped.height, flipped.cutout]).toEqual([1200, 800, false]);
    expect([hue(await pixel(flipped.data, 0.25, 0.8)), hue(await pixel(flipped.data, 0.95, 0.05))]).toEqual(['blue', 'green']);
    // Cropped to the right half (full resolution kept), in black and white.
    const grey = await renderEditedPhoto({ ...el, widthMm: 60, crop: { cx: 1, cy: 0.5, zoom: 1 }, adjust: gradeFromPreset('bw') }, source);
    expect([grey.width, grey.height]).toEqual([600, 800]);
    const [r, g, bl] = await pixel(grey.data, 0.5, 0.5);
    expect(Math.max(r, g, bl) - Math.min(r, g, bl)).toBeLessThan(6);
    // Keep only the left half: what's outside is see-through, and trimmed away.
    const cut = await renderEditedPhoto({ ...el, mask: { kind: 'cut', keep: [{ x: 0, y: 0 }, { x: 0.5, y: 0 }, { x: 0.5, y: 1 }, { x: 0, y: 1 }], erase: [[{ x: 0.1, y: 0.4 }, { x: 0.3, y: 0.4 }, { x: 0.3, y: 0.6 }, { x: 0.1, y: 0.6 }]] } }, source);
    expect(cut.cutout).toBe(true);
    expect(Math.abs(cut.width - 600)).toBeLessThanOrEqual(2);
    expect(hue(await pixel(cut.data, 0.9, 0.9))).toBe('red');
    expect((await pixel(cut.data, 0.4, 0.5))[3]).toBe(0);
    await expect(renderEditedPhoto({ ...el, mask: { kind: 'cut', erase: [[{ x: -1, y: -1 }, { x: 2, y: -1 }, { x: 2, y: 2 }, { x: -1, y: 2 }]] } }, source)).rejects.toThrow(/nothing/);
  });
});

describe('saved edits (HTTP)', () => {
  let data: string;
  let photos: string;
  let server: Server;
  let store: Store;
  let base: string;
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, body: (await res.json()) as any };
  };
  beforeAll(async () => {
    data = mkdtempSync(join(tmpdir(), 'saved-data-'));
    photos = mkdtempSync(join(tmpdir(), 'saved-photos-'));
    await sharp(Buffer.from(photoSvg)).jpeg().withExif({ IFD2: { DateTimeOriginal: '2026:03:14 09:12:05' } }).toFile(join(photos, 'IMG_1.jpg'));
    const made = createApp(data);
    store = made.store;
    await new Promise<void>((r) => { server = made.app.listen(0, '127.0.0.1', () => r()); });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => {
    server.close();
    store.close();
    for (const d of [data, photos]) rmSync(d, { recursive: true, force: true });
  });

  it('saves in one project, is used in another, and deleting it spares books that use it', async () => {
    const first = (await call('POST', '/api/projects', { title: 'First', pages: 20 })).body.doc as BookDocument;
    const second = (await call('POST', '/api/projects', { title: 'Second', pages: 20 })).body.doc as BookDocument;
    let job = (await call('POST', `/api/projects/${first.id}/import`, { folder: photos })).body;
    while (!['done', 'failed'].includes(job.status)) {
      await new Promise((r) => setTimeout(r, 50));
      job = (await call('GET', `/api/jobs/${job.id}`)).body;
    }
    const [asset] = (await call('GET', `/api/projects/${first.id}/assets`)).body as PhotoAsset[];
    const placed = addPhotoAt(first, first.spreads[1].id, asset, 100, 100).doc;
    const element = { ...only<ImageElement>(placed), borderMm: 0, flipX: true, mask: { kind: 'shape', shape: 'circle' } };
    const saved = (await call('POST', `/api/projects/${first.id}/saved-photos`, { element })).body;
    expect(saved).toMatchObject({ file: 'IMG_1 edited.png', cutout: true, from: 'First' });
    expect((await call('POST', `/api/projects/${first.id}/saved-photos`, { element })).body.file).toBe('IMG_1 edited 2.png');
    expect((await call('GET', '/api/saved-photos')).body).toHaveLength(2);
    expect((await fetch(`${base}/api/saved-photos/${saved.id}/thumb`)).headers.get('content-type')).toContain('webp');
    expect((await fetch(`${base}/api/saved-photos/${saved.id}/file`)).headers.get('content-disposition')).toContain('attachment');

    const used = await call('POST', `/api/projects/${second.id}/saved-photos/${saved.id}/use`);
    expect(used.status).toBe(200);
    expect(used.body).toMatchObject({ widthPx: saved.widthPx, missing: false, capturedAt: asset.capturedAt, gpsLat: null, analysis: { transparent: true } });
    // Using it again doesn't add it twice.
    expect((await call('POST', `/api/projects/${second.id}/saved-photos/${saved.id}/use`)).body.id).toBe(used.body.id);
    expect((await call('GET', `/api/projects/${second.id}/assets`)).body).toHaveLength(1);

    await call('DELETE', `/api/saved-photos/${saved.id}`);
    expect((await call('GET', '/api/saved-photos')).body).toHaveLength(1);
    expect(existsSync(join(data, 'saved-photos', saved.file))).toBe(true);
    expect((await call('GET', `/api/projects/${second.id}/assets`)).body[0].missing).toBe(false);
    // One no book uses goes for good.
    const [other] = (await call('GET', '/api/saved-photos')).body;
    await call('DELETE', `/api/saved-photos/${other.id}`);
    expect(existsSync(join(data, 'saved-photos', other.file))).toBe(false);
    expect((await call('POST', `/api/projects/${first.id}/saved-photos`, { element: { type: 'image' } })).status).toBe(400);
    expect((await call('POST', `/api/projects/${second.id}/saved-photos`, { element: { ...element, assetId: asset.id } })).status).toBe(400);
  }, 30_000);
});
