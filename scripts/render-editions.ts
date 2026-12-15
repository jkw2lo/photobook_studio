// Render each edition as a real book through the app's own pipeline (draft → PDF export), for visual
// review against the Design Lab. Uses the lab's sample photos (design-lab/photos, git-ignored).
//   npx tsx scripts/render-editions.ts <out-dir> [edition-id ...]
// Then: swift scripts/render-pdf.swift <out-dir>/<id>.pdf <out-dir>/<id> 40 --spreads
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { applyBookTemplate, createBook, suggestPageCount, templateOptions, type BookDocument, type PhotoAsset } from '../src/core';
import { EDITION_TEMPLATES } from '../src/core/editions';
import { exportPdf } from '../src/server/pdf';
import type { ExportAsset } from '../src/server/photo';
// @ts-expect-error plain JS module shared with the lab
import { PHOTOS } from '../design-lab/data/photos.js';

const [out = 'test-results/editions', ...only] = process.argv.slice(2);
mkdirSync(out, { recursive: true });

const assets: PhotoAsset[] = [];
const files = new Map<string, ExportAsset>();
let n = 0;
for (const [id, p] of Object.entries(PHOTOS as Record<string, { note: string; taken: string; focal: [number, number] }>)) {
  const path = join('design-lab/photos', `${id}.jpg`);
  const meta = await sharp(path).metadata();
  const a: PhotoAsset = {
    id, fileName: `${id}.jpg`, format: 'jpeg', fileSizeBytes: 1, widthPx: meta.width!, heightPx: meta.height!,
    capturedAt: `${p.taken}:00`, gpsLat: null, gpsLon: null, rating: 0, favorite: false, tags: [], contentHash: `h${n}`, exactDuplicateOf: null,
    analysis: { sharpness: 300, meanLuma: 0.45, clippedShadows: 0.01, clippedHighlights: 0.01, dHash: (n * 2654435761 >>> 0).toString(16).padStart(16, '0'), saliencyX: p.focal[0], saliencyY: p.focal[1] },
    excluded: false, missing: false,
  };
  n++;
  assets.push(a);
  files.set(id, { asset: a, workPath: path });
}

for (const t of EDITION_TEMPLATES.filter((x) => !only.length || only.includes(x.id))) {
  const book = createBook({ title: 'Beijing', printerId: 'blurb', sizeId: 'blurb-port', pages: 30 });
  const pages = suggestPageCount(book, assets, templateOptions(t), t.id);
  const drafted = applyBookTemplate({ ...book, subtitle: 'Photographs, November 2026' }, assets, t.id, { targetPages: pages }).doc;
  // For review only: print the suggested words, as if written, so the typography can be judged.
  const doc: BookDocument = { ...drafted, spreads: drafted.spreads.map((s) => ({ ...s, elements: s.elements.map((e) => (e.type === 'text' && e.placeholder ? { ...e, placeholder: false } : e)) })) };
  const res = await exportPdf(doc, files, join(out, `${t.id}.pdf`));
  console.log(t.id, doc.spreads.length, 'spreads', res.verification?.ok === false ? 'VERIFY FAILED' : 'ok');
}
