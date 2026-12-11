// Turning and levelling photos, highlights and shadows, gradients, soft edges and shadows: the sums
// in core, and the pixels the exporters make from them.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  COVER_INDEX, NO_GRADE, GRADE_PRESETS, GRADIENT_PRESETS, addPhotoAt, addTextAt, applyCoverTemplate, copyPhotoEdits, coverFill, coverWords, createBook, createPoster, editPhotos, effectiveDpi, elementPlacement, fitFrameToPhoto, flipPhotos, gradeColor,
  gradeFromPreset, gradeSteps, gradientAt, gradientCss, imagePlacement, innerBox, isNeutralGrade, keepPhotoEdits, liftCoverWords, migrateDocument, mirrorCrop, panCrop, pastePhotoEdits, photoDetail, photoPose, photoSize, plainPhoto, reframeCrop,
  setCoverFill, setFramePhoto, softEdgeMm, sourceRegion, stopAt, surfaceGeometry, swapFramePhotos, tiltForLine, tiltImage, turnImage, turnPhotos, turnPoint, updateElement, useAsBackground, backgroundFrame, vignetteStops, washStops, zoomCropAt,
  type ColorGrade, type ImageElement, type PhotoAsset,
} from '../src/core';
import { exportPosterPdf } from '../src/server/pdf';
import { renderPhoto } from '../src/server/photo';
import { renderEditedPhoto } from '../src/server/savedPhotos';
import { fakeAsset, resetFakeAssets } from './helpers';

beforeEach(() => resetFakeAssets());

const frame = (over: Partial<ImageElement> = {}): ImageElement => ({
  id: 'f', type: 'image', assetId: 'a', xMm: 10, yMm: 20, widthMm: 120, heightMm: 80, rotationDeg: 0, locked: false,
  crop: { cx: 0.5, cy: 0.5, zoom: 1 }, fit: 'cover', borderMm: 0, borderColor: '#ffffff', ...over,
});
const ASSET = { widthPx: 4000, heightPx: 3000 };
const grade = (over: Partial<ColorGrade>): ColorGrade => ({ ...NO_GRADE, preset: 'custom', ...over });

/** Where a point of the original (0–1) is drawn, in the frame's photo area (mm). */
function drawnAt(el: ImageElement, u: number, v: number) {
  const { box, placement } = elementPlacement(el, ASSET);
  const p = photoPose(box, placement, el);
  const q = turnPoint({ x: (u - 0.5) * p.w * p.scaleX, y: (v - 0.5) * p.h * p.scaleY }, p.rotateDeg);
  return { x: p.cx + q.x, y: p.cy + q.y };
}

/** Is a point of the photo area covered by the photo? */
function covered(el: ImageElement, x: number, y: number) {
  const { box, placement } = elementPlacement(el, ASSET);
  const p = photoPose(box, placement, el);
  const q = turnPoint({ x: x - p.cx, y: y - p.cy }, -p.rotateDeg);
  return Math.abs(q.x) <= p.w / 2 + 1e-6 && Math.abs(q.y) <= p.h / 2 + 1e-6;
}

const corners = (el: ImageElement) => {
  const b = innerBox(el);
  return [[0, 0], [b.w, 0], [b.w, b.h], [0, b.h]] as const;
};

describe('levelling', () => {
  it('always covers the frame, at any angle, shape, zoom and crop', () => {
    for (const tiltDeg of [-45, -20, -3, 0.5, 12, 33, 45]) {
      for (const [widthMm, heightMm] of [[120, 80], [60, 140], [100, 100]]) {
        for (const crop of [{ cx: 0.5, cy: 0.5, zoom: 1 }, { cx: 0, cy: 1, zoom: 1.4 }, { cx: 0.9, cy: 0.1, zoom: 3 }]) {
          for (const turn of [undefined, 1]) {
            const el = frame({ tiltDeg, widthMm, heightMm, crop, turn, borderMm: 2 });
            for (const [x, y] of corners(el)) expect(covered(el, x, y)).toBe(true);
          }
        }
      }
    }
  });

  it('zooms no more than it has to', () => {
    const el = frame({ tiltDeg: 10 });
    const { box, placement } = elementPlacement(el, ASSET);
    // A hair smaller, and a corner would show.
    const p = photoPose(box, { x: placement.x + placement.w * 0.005, y: placement.y + placement.h * 0.005, w: placement.w * 0.99, h: placement.h * 0.99 }, el);
    const bare = corners(el).some(([x, y]) => {
      const q = turnPoint({ x: x - p.cx, y: y - p.cy }, -p.rotateDeg);
      return Math.abs(q.x) > p.w / 2 || Math.abs(q.y) > p.h / 2;
    });
    expect(bare).toBe(true);
    expect(effectiveDpi(el, ASSET)).toBeLessThan(effectiveDpi(frame(), ASSET));
  });

  it('a photo shown whole stays whole, inside its frame', () => {
    const el = frame({ fit: 'contain', tiltDeg: 25 });
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const q = drawnAt(el, u, v);
      expect(q.x).toBeGreaterThan(-1e-6);
      expect(q.x).toBeLessThan(120 + 1e-6);
      expect(q.y).toBeGreaterThan(-1e-6);
      expect(q.y).toBeLessThan(80 + 1e-6);
    }
  });

  it('levels along a drawn line, or stands one upright', () => {
    // A horizon dropping 5° to the right needs turning 5° the other way.
    const drop = Math.tan((5 * Math.PI) / 180);
    expect(tiltForLine({}, 100, 100 * drop)).toBeCloseTo(-5);
    expect(tiltForLine({}, -100, -100 * drop)).toBeCloseTo(-5); // drawn right to left
    expect(tiltForLine({}, -100 * drop, 100)).toBeCloseTo(-5); // a wall leaning the same way
    // Drawn on a photo already turned: on top of that.
    expect(tiltForLine({ tiltDeg: 3 }, 100, 100 * drop)).toBeCloseTo(-2);
    expect(tiltImage(frame(), 80).tiltDeg).toBe(45);
    expect(tiltImage(frame({ tiltDeg: 4 }), 0).tiltDeg).toBeUndefined();
  });

  it('drags and zooms with the pointer, however the photo is turned', () => {
    const el = frame({ tiltDeg: 18, crop: { cx: 0.5, cy: 0.5, zoom: 2 } });
    const box = innerBox(el);
    const img = photoSize(ASSET, el);
    const before = drawnAt(el, 0.4, 0.6);
    const panned = { ...el, crop: panCrop(box, img, el.crop, el.fit, 7, -4, el.tiltDeg) };
    const after = drawnAt(panned, 0.4, 0.6);
    expect([after.x - before.x, after.y - before.y].map((n) => Math.round(n * 1e6) / 1e6)).toEqual([7, -4]);
    const zoomed = { ...el, crop: zoomCropAt(box, img, el.crop, el.fit, 1.3, before, 5, el.tiltDeg) };
    expect(drawnAt(zoomed, 0.4, 0.6).x).toBeCloseTo(before.x, 5);
    expect(drawnAt(zoomed, 0.4, 0.6).y).toBeCloseTo(before.y, 5);
  });

  it('the crop box moves without moving the photo, and stops inside it', () => {
    const el = frame({ tiltDeg: 15, rotationDeg: 10, borderMm: 3, crop: { cx: 0.45, cy: 0.5, zoom: 1.5 } });
    const onPage = (e: ImageElement, u: number, v: number) => {
      const b = innerBox(e);
      const q = drawnAt(e, u, v);
      return turnPoint({ x: e.xMm + b.x + q.x, y: e.yMm + b.y + q.y }, e.rotationDeg, { x: e.xMm + e.widthMm / 2, y: e.yMm + e.heightMm / 2 });
    };
    for (const [handle, dx, dy] of [['e', -30, 0], ['nw', 12, 9], ['se', 400, 300], ['s', 0, 500]] as const) {
      const next = { ...el, ...reframeCrop(el, photoSize(ASSET, el), handle, dx, dy) };
      for (const [x, y] of corners(next)) expect(covered(next, x, y)).toBe(true);
      for (const [u, v] of [[0.2, 0.3], [0.7, 0.8]]) {
        expect(onPage(next, u, v).x).toBeCloseTo(onPage(el, u, v).x, 4);
        expect(onPage(next, u, v).y).toBeCloseTo(onPage(el, u, v).y, 4);
      }
    }
  });
});

describe('turning a quarter', () => {
  it('keeps what is in the middle in the middle, and four turns change nothing', () => {
    const el = frame({ crop: { cx: 0.3, cy: 0.6, zoom: 2.5 } });
    let e = el;
    for (let i = 0; i < 4; i++) {
      e = turnImage(e, 1);
      // The same point of the original is at the frame's centre.
      const q = drawnAt(e, 0.3, 0.6);
      expect(q.x).toBeCloseTo(60, 5);
      expect(q.y).toBeCloseTo(40, 5);
    }
    expect(e.turn).toBeUndefined();
    expect(e.crop.cx).toBeCloseTo(0.3);
    expect(turnImage(turnImage(el, 1), -1).turn).toBeUndefined();
    // Clockwise: the original's top goes to the right.
    expect(drawnAt(turnImage(el, 1), 0.3, 0.1).x).toBeGreaterThan(60);
  });

  it('mirrors what shows, whichever way it has been turned', () => {
    const b = createBook({ title: 'T', printerId: 'lulu', bindingId: 'hardcover', sizeId: 'lulu-sq85', pages: 24 });
    const sid = b.spreads[1].id;
    for (const turn of [undefined, 1, 2, 3]) {
      for (const axis of ['x', 'y'] as const) {
        const el = frame({ turn, tiltDeg: 12, crop: { cx: 0.4, cy: 0.55, zoom: 2 } });
        const doc = { ...b, spreads: b.spreads.map((s, i) => (i === 1 ? { ...s, elements: [el] } : s)) };
        const flipped = flipPhotos(doc, sid, ['f'], axis).spreads[1].elements[0] as ImageElement;
        for (const [u, v] of [[0.2, 0.3], [0.5, 0.9]]) {
          const p = drawnAt(el, u, v);
          const q = drawnAt(flipped, u, v);
          expect(q.x).toBeCloseTo(axis === 'x' ? 120 - p.x : p.x, 5);
          expect(q.y).toBeCloseTo(axis === 'y' ? 80 - p.y : p.y, 5);
        }
      }
    }
  });

  it('takes the matching part of the original', () => {
    const f = { turn: 1, flipX: true };
    // A spot of the photo as shown, found in the original: turning then undoing lands back on it.
    const spot = mirrorCrop({ cx: 0.2, cy: 0.35, zoom: 1 }, f);
    const r = sourceRegion({ x: spot.cx - 0.05, y: spot.cy - 0.1, w: 0.1, h: 0.2 }, f);
    expect(r.x + r.w / 2).toBeCloseTo(0.2);
    expect(r.y + r.h / 2).toBeCloseTo(0.35);
    expect([r.w, r.h]).toEqual([0.2, 0.1]);
    expect(photoSize(ASSET, { turn: 3 })).toEqual({ w: 3000, h: 4000 });
  });

  it('follows the photo: kept in a new layout, moved by a swap, gone with a new photo, taken to the background', () => {
    const [a, c] = [fakeAsset(ASSET), fakeAsset(ASSET)];
    const b = createBook({ title: 'T', printerId: 'lulu', bindingId: 'hardcover', sizeId: 'lulu-sq85', pages: 24 });
    const sid = b.spreads[1].id;
    const one = addPhotoAt(b, sid, a, 60, 60);
    const two = addPhotoAt(one.doc, sid, c, 300, 60);
    const doc = editPhotos(turnPhotos(two.doc, sid, [one.newId], 1), sid, [one.newId], (e) => ({ ...tiltImage(e, 6), softEdge: 0.2 }));
    const at = (d: typeof doc, id: string) => d.spreads[1].elements.find((e) => e.id === id) as ImageElement;
    const assets = new Map<string, PhotoAsset>([a, c].map((x) => [x.id, x]));
    const swapped = swapFramePhotos(doc, { spreadId: sid, elementId: one.newId }, { spreadId: sid, elementId: two.newId }, assets);
    expect(at(swapped, two.newId)).toMatchObject({ turn: 1, tiltDeg: 6 });
    expect(at(swapped, one.newId).turn).toBeUndefined();
    expect(at(setFramePhoto(doc, sid, one.newId, c), one.newId)).not.toHaveProperty('tiltDeg');
    const fresh = keepPhotoEdits(doc.spreads[1].elements, [frame({ id: 'new', assetId: a.id, crop: { cx: 0.3, cy: 0.5, zoom: 1 } })])[0] as ImageElement;
    expect(fresh).toMatchObject({ turn: 1, tiltDeg: 6, softEdge: 0.2 });
    expect(fresh.crop.cx).toBeCloseTo(0.5);
    expect(fresh.crop.cy).toBeCloseTo(0.3);
    const behind = useAsBackground(doc, sid, one.newId, a).spreads[1];
    expect(backgroundFrame(behind, surfaceGeometry(doc, 1))).toMatchObject({ turn: 1, tiltDeg: 6 });
    // The frame fits the photo as it's now shown: upright.
    const fitted = at(fitFrameToPhoto(doc, sid, one.newId, a), one.newId);
    expect(fitted.widthMm / fitted.heightMm).toBeCloseTo(3 / 4);
    expect(() => migrateDocument(JSON.parse(JSON.stringify(doc)))).not.toThrow();
  });

  it('undoes everything at once', () => {
    const el = frame({ crop: { cx: 0.3, cy: 0.6, zoom: 2 } });
    const edited = { ...tiltImage(turnImage({ ...el, flipX: true, crop: mirrorCrop(el.crop, { flipX: true }) }, 1), 9), adjust: gradeFromPreset('bw'), softEdge: 0.3 };
    const plain = plainPhoto(edited);
    expect(plain).not.toHaveProperty('adjust');
    expect(plain).not.toHaveProperty('turn');
    expect(plain.crop.cx).toBeCloseTo(0.3);
    expect(plain.crop.cy).toBeCloseTo(0.6);
  });
});

describe('copying a look', () => {
  it('puts colour and effects on other photos, and leaves their crop alone', () => {
    const b = createBook({ title: 'T', printerId: 'lulu', bindingId: 'hardcover', sizeId: 'lulu-sq85', pages: 24 });
    const sid = b.spreads[1].id;
    const doc = { ...b, spreads: b.spreads.map((s, i) => (i === 1 ? { ...s, elements: [frame({ tiltDeg: 5 }), frame({ id: 'g', locked: true })] } : s)) };
    const look = copyPhotoEdits(frame({ adjust: gradeFromPreset('golden'), softEdge: 0.4, borderMm: 2, tiltDeg: 20, crop: { cx: 0, cy: 0, zoom: 3 } }));
    const [one, locked] = pastePhotoEdits(doc, sid, ['f', 'g'], look).spreads[1].elements as ImageElement[];
    expect(one).toMatchObject({ softEdge: 0.4, borderMm: 2, tiltDeg: 5, crop: { cx: 0.5, cy: 0.5, zoom: 1 }, adjust: { preset: 'golden' } });
    expect(locked.adjust).toBeUndefined();
  });
});

describe('light and colour', () => {
  it('highlights and shadows work on their own end, and never reverse tones', () => {
    const grey = (v: number, g: ColorGrade) => gradeColor(g, [v, v, v])[0];
    expect(grey(60, grade({ shadows: 100 }))).toBeGreaterThan(80);
    expect(Math.abs(grey(230, grade({ shadows: 100 })) - 230)).toBeLessThan(6);
    expect(grey(195, grade({ highlights: -100 }))).toBeLessThan(175);
    expect(Math.abs(grey(25, grade({ highlights: -100 })) - 25)).toBeLessThan(6);
    for (const highlights of [-100, 0, 100]) for (const shadows of [-100, 0, 100]) {
      const g = grade({ highlights, shadows });
      expect([grey(0, g), grey(255, g)]).toEqual([0, 255]);
      for (let v = 1; v <= 255; v++) expect(grey(v, g)).toBeGreaterThanOrEqual(grey(v - 1, g));
    }
  });

  it('a two-tone photo runs from its dark colour to its light one', () => {
    const g = grade({ duotone: { dark: '#102030', light: '#f0e0d0', amount: 1 } });
    expect(gradeColor(g, [0, 0, 0])).toEqual([16, 32, 48]);
    expect(gradeColor(g, [255, 255, 255])).toEqual([240, 224, 208]);
    expect(gradeColor({ ...g, invert: true }, [0, 0, 0])).toEqual([239, 223, 207]);
    expect(gradeColor(grade({ duotone: { dark: '#000000', light: '#000000', amount: 0.5 } }), [200, 100, 50])).toEqual([100, 50, 25]);
  });

  it('knows when a grade does something', () => {
    expect(isNeutralGrade(NO_GRADE)).toBe(true);
    for (const g of [{ tint: 5 }, { highlights: -5 }, { sharpness: 5 }, { vignette: -5 }, { wash: { gradient: GRADIENT_PRESETS[0].gradient, opacity: 0.5, blend: 'normal' as const } }]) expect(isNeutralGrade(grade(g))).toBe(false);
    // Sharpening and gradients aren't colour steps.
    expect(gradeSteps([grade({ sharpness: 50, vignette: 50 })])).toEqual([]);
    expect(photoDetail([grade({ sharpness: -50 }), grade({ sharpness: 50 })])).toBeNull();
    expect(photoDetail([grade({ sharpness: -100 })])).toEqual({ blurMm: 4 });
    expect(new Set(GRADE_PRESETS.map((p) => p.id)).size).toBe(GRADE_PRESETS.length);
  });

  it('gradients run where CSS puts them', () => {
    const down = gradientAt({ angleDeg: 180 }, 100, 50);
    [[0, 0], [25, 0.5], [50, 1]].forEach(([y, t]) => expect(down(50, y)).toBeCloseTo(t));
    const round = gradientAt({ angleDeg: 0, radial: true }, 100, 50);
    expect(round(50, 25)).toBe(0);
    expect(round(0, 0)).toBeCloseTo(1);
    expect(stopAt(washStops({ gradient: { from: '#ff0000', to: '#0000ff', angleDeg: 0 }, opacity: 1, blend: 'normal', clear: true }), 0.5)).toEqual([255, 0, 0, 0.5]);
    expect(stopAt([{ at: 0, color: '#000000', alpha: 1 }, { at: 0.5, color: '#ffffff', alpha: 1 }, { at: 1, color: '#000000', alpha: 1 }], 0.75)).toEqual([127.5, 127.5, 127.5, 1]);
    expect(gradientCss({ from: '#ff0000', via: '#00ff00', to: '#0000ff', angleDeg: 45 })).toBe('linear-gradient(45deg, rgba(255, 0, 0, 1) 0%, rgba(0, 255, 0, 1) 50%, rgba(0, 0, 255, 1) 100%)');
    expect(vignetteStops([grade({ vignette: 50 }), grade({ vignette: -50 })])).toBeNull();
    expect(softEdgeMm({ softEdge: 1 }, { w: 80, h: 40 })).toBe(20);
  });
});

describe('words over a cover photo', () => {
  it('shades the photo behind them and turns them white', () => {
    const photo = fakeAsset();
    const b = createBook({ title: 'Trip', printerId: 'lulu', bindingId: 'hardcover', sizeId: 'lulu-sq85', pages: 40 });
    const doc = setCoverFill(applyCoverTemplate(b, 'cover-band', new Map(), [photo]), 'front', { kind: 'photo', asset: photo });
    expect(surfaceGeometry(doc, COVER_INDEX).width).toBeGreaterThan(0);
    const words = coverWords(doc, 'front');
    expect(words.length).toBeGreaterThan(0);
    const lifted = liftCoverWords(doc, 'front');
    const fill = coverFill(lifted, 'front').element as ImageElement;
    expect(fill.adjust?.wash?.gradient.from).toBe('#000000');
    expect(coverWords(lifted, 'front').every((w) => w.color === '#ffffff')).toBe(true);
    expect(liftCoverWords(doc, 'back')).toBe(doc);
  });
});

describe('the exported pixels', () => {
  let dir = '';
  let file = '';
  let asset: PhotoAsset;
  // Four quarters: red, green / blue, white.
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'looks-'));
    file = join(dir, 'quarters.png');
    await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="200" height="150" fill="#ff0000"/><rect x="200" width="200" height="150" fill="#00ff00"/><rect y="150" width="200" height="150" fill="#0000ff"/><rect x="200" y="150" width="200" height="150" fill="#ffffff"/></svg>')).flatten({ background: '#fff' }).png().toFile(file);
    asset = fakeAsset({ widthPx: 400, heightPx: 300 });
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const render = async (over: Partial<ImageElement>, grades: (ColorGrade | undefined)[] = [], perMm = 2) => {
    const el = frame({ assetId: asset.id, ...over });
    const made = (await renderPhoto(el, { asset, workPath: file }, perMm, grades))!;
    const { data, info } = await made.img.raw().toBuffer({ resolveWithObject: true });
    /** The colour at (x, y) mm of the photo area. */
    const at = (x: number, y: number) => {
      const px = Math.min(info.width - 1, Math.max(0, Math.floor(((x - made.dest.x) / made.dest.w) * info.width)));
      const py = Math.min(info.height - 1, Math.max(0, Math.floor(((y - made.dest.y) / made.dest.h) * info.height)));
      return [...data.subarray((py * info.width + px) * info.channels, (py * info.width + px + 1) * info.channels)];
    };
    return { el, made, at, info };
  };
  const QUARTERS = [[0.25, 0.25, [255, 0, 0]], [0.75, 0.25, [0, 255, 0]], [0.25, 0.75, [0, 0, 255]], [0.75, 0.75, [255, 255, 255]]] as const;

  it('are where the page view draws them: turned, mirrored and levelled', async () => {
    for (const turn of [undefined, 1, 2, 3]) {
      for (const flips of [{}, { flipX: true }, { flipY: true }]) {
        for (const tiltDeg of [undefined, 14, -31]) {
          const over = { turn, ...flips, tiltDeg };
          const { el, at } = await render(over);
          for (const [u, v, colour] of QUARTERS) {
            const { box, placement } = elementPlacement(el, asset);
            const p = photoPose(box, placement, el);
            // A spot in that quarter near the photo's middle, so it's in the frame however it's turned.
            const q = turnPoint({ x: (u - 0.5) * 0.4 * p.w * p.scaleX, y: (v - 0.5) * 0.4 * p.h * p.scaleY }, p.rotateDeg);
            at(p.cx + q.x, p.cy + q.y).slice(0, 3).forEach((c, i) => expect(Math.abs(c - colour[i])).toBeLessThan(6));
          }
        }
      }
    }
  }, 30_000);

  it('a levelled photo fills its frame, with no bare corners', async () => {
    const { made, at } = await render({ tiltDeg: 21, crop: { cx: 0, cy: 0, zoom: 1 } });
    expect(made.alpha).toBe(false);
    expect(made.dest).toMatchObject({ x: 0, y: 0, w: 120, h: 80 });
    for (const [x, y] of [[0, 0], [119.9, 0], [119.9, 79.9], [0, 79.9]]) expect(at(x, y).some((c) => c > 200)).toBe(true);
    // Shown whole instead, its corners are see-through.
    const whole = await render({ tiltDeg: 21, fit: 'contain' });
    expect(whole.made.alpha).toBe(true);
    expect(whole.at(whole.made.dest.x, whole.made.dest.y)[3]).toBe(0);
  });

  it('take gradients, vignettes and soft edges', async () => {
    const wash = { gradient: { from: '#000000', to: '#ffffff', angleDeg: 90 }, opacity: 1, blend: 'normal' as const };
    const washed = await render({}, [grade({ wash })]);
    expect(Math.abs(washed.at(60, 10)[0] - 127)).toBeLessThan(4);
    expect(washed.at(1, 10)[1]).toBeLessThan(6);
    const multiplied = await render({}, [grade({ wash: { ...wash, gradient: { from: '#808080', to: '#808080', angleDeg: 0 }, blend: 'multiply' } })]);
    expect(Math.abs(multiplied.at(20, 10)[0] - 128)).toBeLessThan(3);
    const dark = await render({}, [grade({ vignette: 100 })]);
    expect(dark.at(1, 1)[0]).toBeLessThan(60);
    expect(dark.at(50, 35)[0]).toBe(255);
    const soft = await render({ softEdge: 0.5 });
    expect(soft.made.alpha).toBe(true);
    expect(soft.at(1, 40)[3]).toBeLessThan(20);
    expect(soft.at(60, 40)[3]).toBe(255);
    const negative = await render({}, [grade({ invert: true }), undefined, grade({ brightness: -50 })]);
    expect(negative.at(20, 10)).toEqual([0, 204, 204]);
  });

  it('are what a saved photo keeps', async () => {
    const saved = await renderEditedPhoto(frame({ assetId: asset.id, turn: 1, tiltDeg: 8, adjust: gradeFromPreset('bw') }), { asset, workPath: file });
    expect(saved.cutout).toBe(false);
    expect(saved.width / saved.height).toBeCloseTo(1.5, 1);
    const { data, info } = await sharp(saved.data).raw().toBuffer({ resolveWithObject: true });
    for (let i = 0; i < data.length; i += info.channels * 997) expect(Math.abs(data[i] - data[i + 2])).toBeLessThan(4);
  });

  it('go into a verified PDF, with shadows and gradient text', async () => {
    const doc = createPoster({ title: 'T', sizeId: 'p12x18' });
    const sid = doc.spreads[0].id;
    const shadow = { color: '#000000', opacity: 0.5, dxMm: 2, dyMm: 2, blurMm: 6 };
    const els = [frame({ id: 'a1', assetId: asset.id, tiltDeg: 9, photoShadow: shadow }), frame({ id: 'a2', assetId: asset.id, yMm: 150, mask: { kind: 'shape', shape: 'heart' }, photoShadow: { ...shadow, blurMm: 0 }, softEdge: 0.3 }), frame({ id: 'a3', assetId: null, yMm: 250, photoShadow: shadow })];
    const words = addTextAt({ ...doc, spreads: doc.spreads.map((s) => ({ ...s, elements: els })) }, sid, 100, 350, 'title');
    const withText = updateElement(words.doc, sid, words.newId, { gradient: { ...GRADIENT_PRESETS[0].gradient, radial: true }, strokeWidthMm: 0.5, strokeColor: '#000000' });
    const out = join(dir, 'out.pdf');
    const r = await exportPosterPdf(updateElement(withText, sid, 'a1', { adjust: gradeFromPreset('dusk') }), new Map([[asset.id, { asset, workPath: file }]]), out);
    expect(r.verification.ok).toBe(true);
    expect(r.bytes).toBeGreaterThan(2000);
  });

  it('agree with placement for a photo that is not levelled', () => {
    expect(imagePlacement({ w: 120, h: 80 }, { w: 400, h: 300 }, { cx: 0.5, cy: 0.5, zoom: 1 }, 'cover', 0)).toEqual(imagePlacement({ w: 120, h: 80 }, { w: 400, h: 300 }, { cx: 0.5, cy: 0.5, zoom: 1 }, 'cover'));
  });
});
