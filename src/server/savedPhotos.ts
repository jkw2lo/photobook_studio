import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import sharp from 'sharp';
import { elementPlacement, maskPath, photoSize, type ImageElement, type SavedPhoto } from '../core';
import type { Store } from './db';
import { renderPhoto, type ExportAsset } from './photo';

// Edited photos saved for other projects. A saved photo is a new picture of its own — the photo as
// cropped, cut out, mirrored and colour-adjusted on the page — kept as a file in the data folder,
// so any book can use it like a photo from a folder. The original is only read.

const KEY = 'saved_photos';
/** Longest side of a saved photo, in pixels. */
const MAX_PX = 12000;

export const savedDir = (store: Store) => join(store.dataDir, 'saved-photos');
export const savedPath = (store: Store, p: Pick<SavedPhoto, 'file'>) => join(savedDir(store), p.file);

interface StoredPhoto extends SavedPhoto {
  /** When the photo it was made from was taken, so the saved one sorts next to it. */
  capturedAt: string | null;
}

function all(store: Store): StoredPhoto[] {
  try {
    const raw: unknown = JSON.parse(store.getSetting(KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((p): p is StoredPhoto => !!p && typeof p.id === 'string' && typeof p.file === 'string') : [];
  } catch {
    return [];
  }
}

const put = (store: Store, list: StoredPhoto[]) => store.setSetting(KEY, JSON.stringify(list));

/** Newest first; ones whose file has been deleted by hand are left out. */
export const listSavedPhotos = (store: Store): StoredPhoto[] => all(store).filter((p) => existsSync(savedPath(store, p))).reverse();

export const savedPhoto = (store: Store, id: string) => listSavedPhotos(store).find((p) => p.id === id);

/** The photo as it looks in its frame, at the original's full resolution. */
export async function renderEditedPhoto(source: ImageElement, { asset, workPath }: ExportAsset): Promise<{ data: Buffer; width: number; height: number; cutout: boolean }> {
  const el: ImageElement = source.mask ? { ...source, borderMm: 0 } : source;
  const { box, placement } = elementPlacement(el, asset);
  // The original's own pixels, one for one.
  const made = await renderPhoto(el, { asset, workPath }, photoSize(asset, el).w / placement.w, [el.adjust]);
  if (!made) throw new Error('None of the photo is showing in its frame');
  let { img } = made;

  const cutout = made.alpha || !!el.mask;
  if (el.mask) {
    // Cut out: the whole frame at the photo's resolution, then only what's inside the outline.
    const perMm = Math.min(made.width / made.dest.w, MAX_PX / Math.max(el.widthMm, el.heightMm));
    const W = Math.max(1, Math.round(el.widthMm * perMm));
    const H = Math.max(1, Math.round(el.heightMm * perMm));
    const x = Math.min(W - 1, Math.max(0, Math.round((box.x + made.dest.x) * perMm)));
    const y = Math.min(H - 1, Math.max(0, Math.round((box.y + made.dest.y) * perMm)));
    const placed = await img
      .resize(Math.max(1, Math.min(W - x, Math.round(made.dest.w * perMm))), Math.max(1, Math.min(H - y, Math.round(made.dest.h * perMm))), { fit: 'fill' })
      .png()
      .toBuffer();
    const m = maskPath(el.mask, W, H);
    const outline = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><path d="${m.d}" fill="#fff" fill-rule="${m.evenOdd ? 'evenodd' : 'nonzero'}"/></svg>`);
    const whole = await sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: placed, left: x, top: y }])
      .png()
      .toBuffer();
    const cut = await sharp(whole).composite([{ input: outline, blend: 'dest-in' }]).png().toBuffer();
    const alpha = await sharp(cut).extractChannel('alpha').stats();
    if (!alpha.channels[0].max) throw new Error('The cut leaves nothing of the photo');
    // Trim the see-through edges, so the saved photo is as big as what's in it.
    const out = await sharp(cut).trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 0 }).png({ compressionLevel: 8 }).toBuffer({ resolveWithObject: true });
    return { data: out.data, width: out.info.width, height: out.info.height, cutout };
  }
  img = img.resize(MAX_PX, MAX_PX, { fit: 'inside', withoutEnlargement: true });
  const out = await (cutout ? img.png({ compressionLevel: 8 }) : img.jpeg({ quality: 95, chromaSubsampling: '4:4:4' })).toBuffer({ resolveWithObject: true });
  return { data: out.data, width: out.info.width, height: out.info.height, cutout };
}

/** Save a photo as edited. Its file carries no location or camera details. */
export async function saveEditedPhoto(store: Store, el: ImageElement, source: ExportAsset, from: string): Promise<StoredPhoto> {
  const made = await renderEditedPhoto(el, source);
  mkdirSync(savedDir(store), { recursive: true });
  const original = source.asset.fileName;
  // "IMG_1 edited" saved again doesn't become "IMG_1 edited edited".
  const stem = original.slice(0, original.length - extname(original).length).replace(/[/\\:\0]/g, '-').replace(/ edited( \d+)?$/, '').slice(0, 80) || 'Photo';
  const ext = made.cutout ? 'png' : 'jpg';
  let file = `${stem} edited.${ext}`;
  for (let n = 2; existsSync(join(savedDir(store), file)); n++) file = `${stem} edited ${n}.${ext}`;
  writeFileSync(join(savedDir(store), file), made.data, { flag: 'wx' });
  const saved: StoredPhoto = {
    id: randomUUID(), file, name: file, widthPx: made.width, heightPx: made.height, cutout: made.cutout, from, savedAt: new Date().toISOString(),
    bytes: made.data.length, capturedAt: source.asset.capturedAt,
  };
  put(store, [...all(store), saved]);
  return saved;
}

/** Small version for the library. */
export async function savedThumb(store: Store, p: StoredPhoto): Promise<string> {
  const out = join(store.dataDir, 'thumbs', `saved_${p.id}.webp`);
  if (!existsSync(out)) await sharp(savedPath(store, p), { failOn: 'none' }).resize(400, 400, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 80, alphaQuality: 90 }).toFile(out);
  return out;
}

/** Take a photo off the saved list. Its file goes too, unless a project uses it. */
export function deleteSavedPhoto(store: Store, id: string): boolean {
  const list = all(store);
  const p = list.find((x) => x.id === id);
  if (!p) return false;
  put(store, list.filter((x) => x.id !== id));
  rmSync(join(store.dataDir, 'thumbs', `saved_${p.id}.webp`), { force: true });
  if (!store.assetByPath(savedPath(store, p))) rmSync(savedPath(store, p), { force: true });
  return true;
}
