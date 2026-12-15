import { createWriteStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import sharp, { type OverlayOptions } from 'sharp';
import { hexRgb, innerBox, maskPath, printablePages, type BookDocument, type ImageElement, type PreflightIssue } from '../core';
import {
  renderCover, renderInterior, renderPoster, verifyPdf as verifyBytes,
  type ExportOptions, type ExportQuality, type ExportVerification, type PageSpec, type PdfEnv, type PdfOutput,
} from '../shared/pdfWriter';
import { blurred, renderPhoto, type ExportAsset } from './photo';

// Print export on the local server. The drawing lives in src/shared/pdfWriter.ts (shared with the
// web version); this module supplies the photos (src/server/photo.ts: crops, cut-outs, art, soft
// edges, grades, all with sharp), photo shadows, the font files from disk, and writes each PDF to a
// file. Every export is re-opened from disk and verified.

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

export type { ExportAsset, ExportOptions, ExportQuality, ExportVerification };

export interface FileResult {
  path: string;
  bytes: number;
  verification: ExportVerification;
}

export interface ExportResult extends FileResult {
  issues: PreflightIssue[];
  textOverflow: PreflightIssue[];
  durationMs: number;
  bleedMode: import('../core').BleedMode;
}

const env: PdfEnv<ExportAsset> = {
  font: (file) => readFile(join(ROOT, file)),
  async photo(el, entry, pxPerMm, chain, enc) {
    const made = await renderPhoto(el, entry, pxPerMm, chain);
    if (!made) return null;
    const bytes = made.alpha ? await made.img.png({ compressionLevel: 6 }).toBuffer() : await made.img.jpeg({ quality: enc.jpeg, chromaSubsampling: enc.subsampling }).toBuffer();
    return { bytes, dest: made.dest };
  },
  photoShadow,
};

/**
 * A photo's soft shadow. PDF has no blur, so it's drawn as a picture: the frame's outline (or a
 * cut-out's), blurred. Soft things need few pixels.
 */
async function photoShadow(el: ImageElement, entry: ExportAsset | undefined): Promise<{ bytes: Uint8Array; rect: { x: number; y: number; w: number; h: number } } | null> {
    const s = el.photoShadow;
    if (!s || s.opacity <= 0) return null;
    // CSS's blur radius is twice the spread of the blur; leave room for it all round.
    const sigma = s.blurMm / 2;
    const room = Math.max(0.5, sigma * 3);
    const perMm = Math.min(150 / 25.4, Math.max(2, 8 / Math.max(0.5, sigma)), 3000 / Math.max(el.widthMm, el.heightMm));
    const px = (mm: number) => Math.max(1, Math.round(mm * perMm));
    const W = px(el.widthMm + 2 * room);
    const H = px(el.heightMm + 2 * room);
    const w = px(el.widthMm);
    const h = px(el.heightMm);
    const at = px(room);
    // What casts it: the frame with its border; or, without one, what shows of a see-through photo.
    let shape = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#000"/></svg>`);
    const solid = !el.mask && (el.borderMm > 0 || (!!entry && el.fit === 'cover' && !el.softEdge && !entry.asset.analysis?.transparent));
    if (!solid) {
      const made = entry ? await renderPhoto(el, entry, perMm, []) : null;
      if (!made) return null;
      const box = innerBox(el);
      const iw = Math.min(w, px(made.dest.w));
      const ih = Math.min(h, px(made.dest.h));
      const photo = await made.img.resize(iw, ih, { fit: 'fill' }).png().toBuffer();
      const layers: OverlayOptions[] = [{ input: photo, left: Math.max(0, Math.min(w - iw, Math.round((box.x + made.dest.x) * perMm))), top: Math.max(0, Math.min(h - ih, Math.round((box.y + made.dest.y) * perMm))) }];
      if (el.mask) {
        const m = maskPath(el.mask, w, h);
        layers.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><path d="${m.d}" fill="#fff" fill-rule="${m.evenOdd ? 'evenodd' : 'nonzero'}"/></svg>`), blend: 'dest-in' });
      }
      shape = await sharp({ create: { width: w, height: h, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(layers).png().toBuffer();
    }
    const canvas = { width: W, height: H, channels: 4 as const, background: { r: 0, g: 0, b: 0, alpha: 0 } };
    const placed = await sharp({ create: canvas }).composite([{ input: shape, left: Math.min(at, W - w), top: Math.min(at, H - h) }]).png().toBuffer();
    let alpha = sharp(placed).extractChannel('alpha');
    if (sigma * perMm >= 0.3) alpha = blurred(alpha, sigma * perMm);
    const a = await alpha.raw().toBuffer();
    const [r, g, b] = hexRgb(s.color);
    const out = Buffer.alloc(W * H * 4);
    for (let i = 0; i < a.length; i++) out.set([r, g, b, Math.round(a[i] * s.opacity)], i * 4);
    const buf = await sharp(out, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer();
    return { bytes: buf, rect: { x: s.dxMm - room, y: s.dyMm - room, w: el.widthMm + 2 * room, h: el.heightMm + 2 * room } };
  }

function fileOutput(path: string): PdfOutput {
  const stream = createWriteStream(path);
  const finished = new Promise<void>((res, rej) => {
    stream.on('finish', () => res());
    stream.on('error', rej);
  });
  return {
    write: (chunk) => void stream.write(chunk),
    async close() {
      stream.end();
      await finished;
      return (await stat(path)).size;
    },
  };
}

/** Re-open the written file and check page count, MediaBox and TrimBox against what was intended. */
export async function verifyPdf(path: string, expected: PageSpec[]): Promise<ExportVerification> {
  return verifyBytes(await readFile(path), expected);
}

/** Interior: one PDF page per printed page, trim + bleed, TrimBox/BleedBox set. */
export async function exportPdf(doc: BookDocument, assets: Map<string, ExportAsset>, outPath: string, options: ExportOptions = {}): Promise<ExportResult> {
  const r = await renderInterior(doc, assets, env, fileOutput(outPath), options);
  return { path: outPath, bytes: r.bytes, issues: r.issues, textOverflow: r.textOverflow, verification: await verifyPdf(outPath, r.specs), durationMs: r.durationMs, bleedMode: r.bleedMode };
}

/** Cover: a single page — back, spine and front — with the wrap/bleed around it. */
export async function exportCoverPdf(doc: BookDocument, assets: Map<string, ExportAsset>, outPath: string, quality?: ExportQuality): Promise<FileResult & { textOverflow: PreflightIssue[]; spineMm: number }> {
  const r = await renderCover(doc, assets, env, fileOutput(outPath), quality);
  return { path: outPath, bytes: r.bytes, verification: await verifyPdf(outPath, r.specs), textOverflow: r.textOverflow, spineMm: r.spineMm };
}

/** Poster: one page, the sheet plus bleed on every side. */
export async function exportPosterPdf(doc: BookDocument, assets: Map<string, ExportAsset>, outPath: string, quality?: ExportQuality): Promise<ExportResult> {
  const r = await renderPoster(doc, assets, env, fileOutput(outPath), quality);
  return { path: outPath, bytes: r.bytes, issues: r.issues, textOverflow: r.textOverflow, verification: await verifyPdf(outPath, r.specs), durationMs: r.durationMs, bleedMode: r.bleedMode };
}

export { printablePages };
