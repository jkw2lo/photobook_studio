import { chronological, groupSimilar, scorePhotos } from './curation';
import type { PhotoAsset } from './model';

// Choosing photos before a book is drafted. Each photo in a project is undecided, kept (it may be
// used) or excluded (it stays in the library, out of drafts). Once anything is kept, drafts use
// only the kept photos; with nothing kept, every photo not excluded is a candidate, as before.

/** Photos a draft may use at all: not excluded, not missing, not an exact copy of another. */
export const isUsable = (a: PhotoAsset) => !a.excluded && !a.missing && !a.exactDuplicateOf;

/** Some photos have been kept, so drafts use only those. */
export const isPicking = (assets: PhotoAsset[]) => assets.some((a) => a.kept && isUsable(a));

/** The photos a draft chooses from. */
export const draftablePhotos = (assets: PhotoAsset[]) => {
  const usable = assets.filter(isUsable);
  return usable.some((a) => a.kept) ? usable.filter((a) => a.kept) : usable;
};

export type PhotoPick = 'keep' | 'exclude' | 'none';
export const pickOf = (a: PhotoAsset): PhotoPick => (a.excluded ? 'exclude' : a.kept ? 'keep' : 'none');
/** One click moves a photo on: undecided → keep → exclude → undecided. */
export const nextPick = (p: PhotoPick): PhotoPick => (p === 'none' ? 'keep' : p === 'keep' ? 'exclude' : 'none');
export const pickPatch = (p: PhotoPick) => ({ kept: p === 'keep', excluded: p === 'exclude' });

/** Shots of one moment: the best first, then the rest from better to worse. */
export interface PhotoSet {
  id: string;
  photos: PhotoAsset[];
  best: PhotoAsset;
}

/**
 * Every photo, in shooting order, gathered into sets of similar shots (burst shots, re-takes); a
 * photo with no look-alike is a set of one. Excluded photos are included, so they can be brought back.
 */
export function photoSets(assets: PhotoAsset[]): PhotoSet[] {
  const photos = chronological(assets.filter((a) => !a.missing && !a.exactDuplicateOf));
  const scores = scorePhotos(photos);
  // The recommendation is about the picture, not what was already decided: rating and favourite count, picks don't.
  const score = (a: PhotoAsset) => scores.get(a.id)!.total;
  const groupOf = groupSimilar(photos);
  const sets = new Map<string, PhotoAsset[]>();
  for (const a of photos) {
    const g = groupOf.get(a.id)!;
    sets.set(g, [...(sets.get(g) ?? []), a]);
  }
  return [...sets.entries()].map(([id, members]) => {
    const ranked = [...members].sort((a, b) => score(b) - score(a));
    return { id, photos: ranked, best: ranked[0] };
  });
}

/**
 * For "keep the best of each set": the best kept, its look-alikes excluded; photos with no
 * look-alike kept. Sets you have already decided anything in are left as you made them.
 */
export function bestOfEach(sets: PhotoSet[]): Map<string, PhotoPick> {
  const out = new Map<string, PhotoPick>();
  for (const s of sets) {
    if (s.photos.some((a) => pickOf(a) !== 'none')) continue;
    for (const a of s.photos) out.set(a.id, a === s.best ? 'keep' : 'exclude');
  }
  return out;
}
