import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { rename, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { stylize, type ArtImage, type PhotoArt } from '../core';

// Photos redrawn as cut paper, halftones and so on (core/art), kept as files: the page view and
// print each ask for the size they need. Made again if the files are cleared away.

/** Long side, in pixels, of the copy an effect works its shapes out on… */
const WORK = 900;
/** …and of one for print. Flat shapes and dots stay crisp at any size, so no more is needed. */
const PRINT = 3000;

export interface ArtFile {
  path: string;
  width: number;
  height: number;
}

const dir = join(tmpdir(), 'photobook-studio-art');
const making = new Map<string, Promise<ArtFile>>();

async function read(path: string, long: number): Promise<ArtImage> {
  const { data, info } = await sharp(path, { failOn: 'none' }).rotate().resize(long, long, { fit: 'inside' }).ensureAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

/** A photo with an effect on it. `size`: the long side in pixels, or 'print'. */
export async function artFile(source: string, art: PhotoArt, size: number | 'print', transparent: boolean): Promise<ArtFile> {
  const from = await stat(source);
  const key = createHash('sha1').update(JSON.stringify([3, source, from.mtimeMs, from.size, art, size, transparent])).digest('hex');
  const busy = making.get(key);
  if (busy) return busy;
  const job = (async () => {
    const path = join(dir, `${key}.${size === 'print' ? 'png' : 'webp'}`);
    const done = await sharp(path).metadata().catch(() => null);
    if (done?.width && done.height) return { path, width: done.width, height: done.height };
    mkdirSync(dir, { recursive: true });
    const full = await read(source, size === 'print' ? PRINT : size);
    // Painting keeps some of the photo's detail, so it works at a finer size.
    const small = await read(source, Math.min(art.id === 'paint' ? 1600 : WORK, Math.max(full.width, full.height)));
    const made = stylize(small, full, art);
    let img = sharp(made.data, { raw: { width: made.width, height: made.height, channels: 4 } });
    if (!transparent) img = img.removeAlpha();
    const part = `${path}.${process.pid}.part`;
    await (size === 'print' ? img.png({ compressionLevel: 3 }) : img.webp({ quality: 88, smartSubsample: true })).toFile(part);
    await rename(part, path);
    return { path, width: made.width, height: made.height };
  })();
  making.set(key, job);
  return job.finally(() => making.delete(key));
}
