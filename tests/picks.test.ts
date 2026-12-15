import { beforeEach, describe, expect, it } from 'vitest';
import { applyBookTemplate, bestOfEach, createBook, draftablePhotos, generateDraft, isPicking, nextPick, photoSets, suggestPageCount, type BookDocument, type ImageElement, type PhotoAsset } from '../src/core';
import { fakeAsset, resetFakeAssets } from './helpers';

// Choosing photos before drafting (core/picks): sets of similar shots with the best marked, and
// drafts that use only kept photos once any are kept.

const settings = (targetPages: number) => ({ targetPages, stylePresetId: 'editorial', ordering: 'chronological' as const, includeCaptions: false, seed: 1, fillers: 'blank' as const });
const images = (doc: BookDocument) => doc.spreads.flatMap((s) => s.elements.filter((e): e is ImageElement => e.type === 'image'));
const placed = (doc: BookDocument) => new Set(images(doc).flatMap((e) => (e.assetId ? [e.assetId] : [])));

beforeEach(resetFakeAssets);

/** Three shots of one moment (near-identical hashes, a minute apart), the middle one sharpest. */
function burst(minute: number): PhotoAsset[] {
  const hash = 'f0f0f0f0f0f0f0f0';
  return [40, 900, 120].map((sharpness, i) => {
    const a = fakeAsset({ minute: minute + i, hash });
    return { ...a, analysis: { ...a.analysis!, sharpness } };
  });
}

describe('photo sets', () => {
  it('groups similar shots, the sharpest first and marked best', () => {
    const shots = burst(10);
    const single = fakeAsset({ minute: 300 });
    const sets = photoSets([...shots, single]);
    expect(sets.map((s) => s.photos.length).sort()).toEqual([1, 3]);
    const set = sets.find((s) => s.photos.length === 3)!;
    expect(set.best.id).toBe(shots[1].id);
    expect(set.photos[0]).toBe(set.best);
  });

  it('leaves sets you already decided as they are', () => {
    const shots = burst(10).map((a, i) => (i === 0 ? { ...a, excluded: true } : a));
    const picks = bestOfEach(photoSets(shots));
    expect(picks.size).toBe(0);
  });

  it('keeps the best of each set and every photo with no look-alike; excludes the rest', () => {
    const shots = burst(10);
    const single = fakeAsset({ minute: 300 });
    const picks = bestOfEach(photoSets([...shots, single]));
    expect(picks.get(shots[1].id)).toBe('keep');
    expect(picks.get(single.id)).toBe('keep');
    expect([picks.get(shots[0].id), picks.get(shots[2].id)]).toEqual(['exclude', 'exclude']);
  });

  it('cycles a photo: undecided, kept, excluded, undecided', () => {
    expect([nextPick('none'), nextPick('keep'), nextPick('exclude')]).toEqual(['keep', 'exclude', 'none']);
  });
});

describe('drafting from kept photos', () => {
  it('uses every photo when nothing is kept', () => {
    const assets = Array.from({ length: 10 }, () => fakeAsset());
    expect(isPicking(assets)).toBe(false);
    expect(draftablePhotos(assets)).toHaveLength(10);
  });

  it('uses only kept photos once any are kept, and all of them when the pages can hold them', () => {
    const assets = Array.from({ length: 40 }, (_, i) => ({ ...fakeAsset(), kept: i % 2 === 0 }));
    const kept = new Set(assets.filter((a) => a.kept).map((a) => a.id));
    const { doc, report } = generateDraft(createBook({ title: 'Trip' }), assets, settings(20));
    const used = placed(doc);
    expect([...used].every((id) => kept.has(id))).toBe(true);
    expect(used.size).toBe(kept.size);
    expect(report.notes.join(' ')).toMatch(/kept/);
  });

  it('keeps look-alikes you kept, instead of setting them aside as near-duplicates', () => {
    const shots = burst(10).map((a) => ({ ...a, kept: true }));
    const others = Array.from({ length: 6 }, () => ({ ...fakeAsset(), kept: true }));
    const { doc } = generateDraft(createBook({ title: 'Trip' }), [...shots, ...others], settings(8));
    for (const a of shots) expect(placed(doc).has(a.id)).toBe(true);
  });

  it('leaves empty frames on pages there are too few kept photos for', () => {
    const assets = [...Array.from({ length: 4 }, () => ({ ...fakeAsset(), kept: true })), ...Array.from({ length: 30 }, () => fakeAsset())];
    const { doc, report } = generateDraft(createBook({ title: 'Trip' }), assets, settings(20));
    expect(placed(doc).size).toBeLessThanOrEqual(4);
    expect(images(doc).filter((e) => !e.assetId).length).toBeGreaterThan(5);
    expect(report.notes.join(' ')).toMatch(/empty frame/);
  });

  it('suggests a length from the kept photos', () => {
    const book = createBook({ title: 'Trip' });
    const all = Array.from({ length: 120 }, () => fakeAsset());
    const few = all.map((a, i) => ({ ...a, kept: i < 12 }));
    const o = { stylePresetId: 'editorial', captions: 'none' as const };
    expect(suggestPageCount(book, few, o)).toBeLessThan(suggestPageCount(book, all, o));
  });

  it('book templates keep the length asked for, with empty frames, when few photos are kept', () => {
    const assets = Array.from({ length: 30 }, (_, i) => ({ ...fakeAsset(), kept: i < 4 }));
    const { doc } = applyBookTemplate(createBook({ title: 'Trip' }), assets, 'ed-monograph', { targetPages: 20 });
    expect(doc.spreads.length * 2 - 2).toBe(20);
    expect(images(doc).some((e) => !e.assetId)).toBe(true);
  });

  it('book templates draft from the kept photos too', () => {
    const assets = Array.from({ length: 30 }, (_, i) => ({ ...fakeAsset(), kept: i < 10 }));
    const { doc } = applyBookTemplate(createBook({ title: 'Trip' }), assets, 'ed-monograph', { targetPages: 20 });
    const kept = new Set(assets.filter((a) => a.kept).map((a) => a.id));
    expect([...placed(doc)].every((id) => kept.has(id))).toBe(true);
  });
});
