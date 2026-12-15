// @ts-expect-error -- registerStdFonts exists only in PDFKit's browser build (not in @types/pdfkit)
import { registerStdFonts } from 'pdfkit';
import Helvetica from 'pdfkit/standard-fonts/Helvetica';
import { elementPlacement, gradeSteps, innerBox, isNeutralChain, type GradeStep, type BookDocument, type PhotoAsset, type PreflightIssue } from '../../../core';
import { renderCover, renderInterior, renderPoster, verifyPdf, type ExportOptions, type ExportQuality, type ExportVerification, type PdfEnv, type PdfOutput, type Rendered } from '../../../shared/pdfWriter';
import { decode, resized } from './canvas';
import { fontBytes } from './fonts';
import { serve } from './rpc';

// Print PDFs in a worker: the server's drawing code (src/shared/pdfWriter.ts) with the photos cut
// and scaled on an OffscreenCanvas instead of sharp. Each photo is decoded once, cut to its
// printed size at 300 DPI and encoded, then dropped, so memory stays near one photo at a time.

(registerStdFonts as (...f: object[]) => void)(Helvetica);

export interface WorkerAsset {
  asset: PhotoAsset;
  file: Blob;
}

export interface PdfFile {
  blob: Blob;
  bytes: number;
  verification: ExportVerification;
  textOverflow: PreflightIssue[];
}

/** The last decoded photo: a photo placed twice in a row (spread + detail) decodes once. */
let lastDecoded: { id: string; bitmap: ImageBitmap } | null = null;

async function bitmapFor(entry: WorkerAsset) {
  if (lastDecoded?.id === entry.asset.id) return lastDecoded.bitmap;
  lastDecoded?.bitmap.close();
  lastDecoded = null;
  const bitmap = await decode(entry.file, entry.asset.fileName);
  lastDecoded = { id: entry.asset.id, bitmap };
  return bitmap;
}

const env: PdfEnv<WorkerAsset> = {
  font: fontBytes,
  imageCacheLimit: 4,
  // The visible part of the photo, at the printed size, with its grades. The desktop's extra photo
  // treatments (art, soft edges, tilt, turns, hand-cut outlines) are drawn by its server; here the
  // photo prints as cropped and graded. (Shapes cut from photos still clip, in the shared writer.)
  async photo(el, entry, pxPerMm, chain, enc) {
    const { asset } = entry;
    const { box, visible } = elementPlacement(el, asset);
    if (!visible) return null;
    const left = Math.max(0, Math.floor(visible.src.x * asset.widthPx));
    const top = Math.max(0, Math.floor(visible.src.y * asset.heightPx));
    const width = Math.max(1, Math.min(asset.widthPx - left, Math.round(visible.src.w * asset.widthPx)));
    const height = Math.max(1, Math.min(asset.heightPx - top, Math.round(visible.src.h * asset.heightPx)));
    // Never upsample; downsample to the quality's resolution at the printed size.
    const outWidth = Math.max(1, Math.min(width, Math.round(visible.dest.w * pxPerMm)));
    const outHeight = Math.max(1, Math.min(height, Math.round(visible.dest.h * pxPerMm)));
    const cutout = !!asset.analysis?.transparent;
    const bitmap = await bitmapFor(entry);
    const c = resized(bitmap, outWidth, outHeight, { crop: { x: left, y: top, w: width, h: height }, background: cutout ? undefined : '#ffffff' });
    if (!isNeutralChain(chain)) applyGrade(c, gradeSteps(chain));
    const blob = await c.convertToBlob(cutout ? { type: 'image/png' } : { type: 'image/jpeg', quality: enc.jpeg / 100 });
    const inner = innerBox(el);
    return { bytes: new Uint8Array(await blob.arrayBuffer()), dest: { x: box.x - inner.x + visible.dest.x, y: box.y - inner.y + visible.dest.y, w: visible.dest.w, h: visible.dest.h } };
  },
};

/** A chain of grade steps (colour matrices and tone curves), as the server applies them (alpha untouched). */
function applyGrade(c: OffscreenCanvas, steps: GradeStep[]) {
  const ctx = c.getContext('2d')!;
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  for (const step of steps) {
    if (step.kind === 'curve') {
      const n = step.values.length - 1;
      const lut = Uint8ClampedArray.from({ length: 256 }, (_, v) => {
        const x = (v / 255) * n;
        const k = Math.min(n - 1, Math.floor(x));
        return Math.round(255 * (step.values[k] + (step.values[k + 1] - step.values[k]) * (x - k)));
      });
      for (let i = 0; i < d.length; i += 4) for (let ch = 0; ch < 3; ch++) d[i + ch] = lut[d[i + ch]];
      continue;
    }
    const { m } = step;
    const o = step.o.map((v) => v * 255);
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      d[i] = m[0] * r + m[1] * g + m[2] * b + o[0];
      d[i + 1] = m[3] * r + m[4] * g + m[5] * b + o[1];
      d[i + 2] = m[6] * r + m[7] * g + m[8] * b + o[2];
    }
  }
  ctx.putImageData(img, 0, 0);
}

function memoryOutput() {
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  const out: PdfOutput = {
    write(chunk) {
      chunks.push(chunk);
      bytes += chunk.byteLength;
    },
    close: async () => bytes,
  };
  const data = () => {
    const all = new Uint8Array(bytes);
    let at = 0;
    for (const c of chunks) {
      all.set(c, at);
      at += c.byteLength;
    }
    return all;
  };
  return { out, chunks, data };
}

async function file(render: (out: PdfOutput) => Promise<Rendered>): Promise<PdfFile & { rendered: Rendered }> {
  const mem = memoryOutput();
  const rendered = await render(mem.out);
  lastDecoded?.bitmap.close();
  lastDecoded = null;
  const verification = await verifyPdf(mem.data(), rendered.specs);
  return { blob: new Blob(mem.chunks as BlobPart[], { type: 'application/pdf' }), bytes: rendered.bytes, verification, textOverflow: rendered.textOverflow, rendered };
}

const assetMap = (assets: WorkerAsset[]) => new Map(assets.map((a) => [a.asset.id, a]));

async function interior(doc: BookDocument, assets: WorkerAsset[], options: ExportOptions = {}) {
  const map = assetMap(assets);
  const f = await file((out) => renderInterior(doc, map, env, out, options));
  const r = f.rendered as Awaited<ReturnType<typeof renderInterior>>;
  return { blob: f.blob, bytes: f.bytes, verification: f.verification, textOverflow: f.textOverflow, issues: r.issues, durationMs: r.durationMs, bleedMode: r.bleedMode };
}

async function cover(doc: BookDocument, assets: WorkerAsset[], quality?: ExportQuality) {
  const map = assetMap(assets);
  const f = await file((out) => renderCover(doc, map, env, out, quality));
  return { blob: f.blob, bytes: f.bytes, verification: f.verification, textOverflow: f.textOverflow, spineMm: (f.rendered as Rendered & { spineMm: number }).spineMm };
}

async function poster(doc: BookDocument, assets: WorkerAsset[], quality?: ExportQuality) {
  const map = assetMap(assets);
  const f = await file((out) => renderPoster(doc, map, env, out, quality));
  const r = f.rendered as Awaited<ReturnType<typeof renderPoster>>;
  return { blob: f.blob, bytes: f.bytes, verification: f.verification, textOverflow: f.textOverflow, issues: r.issues, durationMs: r.durationMs, bleedMode: r.bleedMode };
}

serve({ interior, cover, poster });
