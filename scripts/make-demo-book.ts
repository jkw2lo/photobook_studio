// Makes the web version's demo book from a book in the desktop app: web-sized copies of its photos
// in src/web/public/demo/china/ and the book itself, with each photo named by its file, in
// src/web/demo/china-book.json (rebuilt in the browser by src/web/demo/sample.ts).
//
//   npm run demo-book -- <project id> [--leave-out a.png,b.png] [--size lulu-port] [--data <PHOTOBOOK_DATA_DIR>]
//
// Reads the app's library (data/photobook.sqlite by default) without changing it. Photos keep their
// capture date and nothing else: no location, no camera details. Photos are at most 2000 px, as
// JPEG; ones with see-through areas (cut-outs) are WebP, at most 1500 px. Photos left out are taken
// off their pages too. The side table isn't included: the web version doesn't have one yet.

import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import exifr from 'exifr';
import sharp from 'sharp';

const args = process.argv.slice(2);
const flag = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args.splice(i, 2)[1] : undefined; };
// The size only sets up the empty project in the browser; the recipe then brings the book's own settings.
const sizeId = flag('--size') ?? 'lulu-port';
const leaveOut = new Set((flag('--leave-out') ?? '').split(',').filter(Boolean));
const dataDir = resolve(flag('--data') ?? process.env.PHOTOBOOK_DATA_DIR ?? 'data');
const projectId = args[0];
if (!projectId) throw new Error('usage: npm run demo-book -- <project id> [--leave-out a.png,b.png] [--data <dir>]');

const OUT = 'src/web/public/demo/china';
const db = new DatabaseSync(join(dataDir, 'photobook.sqlite'), { readOnly: true });
const row = db.prepare('SELECT title, doc FROM projects WHERE id = ?').get(projectId) as { title: string; doc: string } | undefined;
if (!row) throw new Error(`No project ${projectId} in ${dataDir}`);
const doc = JSON.parse(row.doc);
const assets = db.prepare('SELECT a.id, a.file_name, a.original_path FROM assets a JOIN project_assets p ON p.asset_id = a.id WHERE p.project_id = ?').all(projectId) as { id: string; file_name: string; original_path: string }[];

const p2 = (n: number) => String(n).padStart(2, '0');
const stamp = (d: Date) => `${d.getFullYear()}:${p2(d.getMonth() + 1)}:${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const ref = new Map<string, string>();
const dropped = new Set<string>();
for (const a of assets) {
  if (leaveOut.has(a.file_name)) { dropped.add(a.id); continue; }
  const resized = (px: number) => sharp(a.original_path).rotate().resize({ width: px, height: px, fit: 'inside', withoutEnlargement: true });
  let name: string;
  if (/\.jpe?g$/i.test(a.file_name)) {
    const ex = await exifr.parse(a.original_path, { pick: ['DateTimeOriginal', 'CreateDate'] }).catch(() => null);
    const d: Date | undefined = ex?.DateTimeOriginal ?? ex?.CreateDate;
    let img = resized(2000).jpeg({ quality: 72, mozjpeg: true });
    if (d) img = img.withExif({ IFD0: { DateTime: stamp(d) }, IFD2: { DateTimeOriginal: stamp(d), CreateDate: stamp(d) } } as never);
    name = a.file_name;
    await img.toFile(join(OUT, name));
  } else if ((await sharp(a.original_path).stats()).isOpaque) {
    name = a.file_name.replace(/\.\w+$/, '.jpg');
    await resized(2000).flatten({ background: '#ffffff' }).jpeg({ quality: 78, mozjpeg: true }).toFile(join(OUT, name));
  } else {
    name = a.file_name.replace(/\.\w+$/, '.webp');
    await resized(1500).webp({ quality: 72, alphaQuality: 85 }).toFile(join(OUT, name));
  }
  ref.set(a.id, `file:${name}`);
}

for (const s of doc.spreads) s.elements = s.elements.filter((e: { assetId?: string }) => !dropped.has(e.assetId ?? ''));
delete doc.sideTable;
delete doc.id;
const walk = (v: unknown): unknown => {
  if (typeof v === 'string') return ref.get(v) ?? v;
  if (Array.isArray(v)) return v.map(walk);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
  return v;
};
const recipe = {
  title: row.title,
  sizeId,
  printerId: doc.settings.printerId,
  bindingId: doc.settings.bindingId,
  photos: [...ref.values()].map((r) => r.slice(5)).sort(),
  doc: walk(doc),
};
writeFileSync('src/web/demo/china-book.json', JSON.stringify(recipe));
console.log(`${recipe.photos.length} photos, ${dropped.size} left out → ${OUT} and src/web/demo/china-book.json`);
