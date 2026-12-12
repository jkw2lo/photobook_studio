// Prepare the Design Lab's sample photos from a local folder of originals.
//   node scripts/design-lab-photos.mjs "<folder of originals>"
// Writes auto-oriented, downsized copies to design-lab/photos/ (git-ignored: personal photos are
// never committed or sent anywhere). Originals are only read.
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const src = process.argv[2];
if (!src) { console.error('usage: node scripts/design-lab-photos.mjs <folder>'); process.exit(1); }
const out = new URL('../design-lab/photos/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });

// id → source file, plus an optional square crop (fractions of the oriented image) to simulate
// square originals, which the layouts must also handle.
const PHOTOS = {
  wallDusk:    { file: '20261125_155646.jpg' },
  wallRidge:   { file: '20261125_133729.jpg' },
  archWindow:  { file: '20261125_134208.jpg' },
  cat:         { file: '20261125_135927.jpg' },
  wallBlue:    { file: '20261125_151325.jpg' },
  wallClimb:   { file: '20261125_154331.jpg' },
  hall:        { file: '20261126_125843.jpg' },
  plaza:       { file: '20261126_155355.jpg' },
  tiananmen:   { file: '20261126_122423.jpg' },
  duskGate:    { file: '20261126_165123.jpg' },
  lakeDusk:    { file: '20261127_171113.jpg' },
  templeP:     { file: '20261128_104020.jpg' },
  templeL:     { file: '20261128_104031.jpg' },
  tilesSq:     { file: '20261128_105855.jpg', square: { left: 0, top: 0 } },
  marble:      { file: '20261128_113338.jpg' },
  lamp:        { file: '20261128_165709.jpg' },
  ducks:       { file: '20261130_141830.jpg' },
  duckSq:      { file: '20261126_182423.jpg', square: { left: 0, top: 0.14 } },
  gateNight:   { file: '20261124_193910.jpg' },
  willow:      { file: '20261129_112127.jpg' },
  // Second batch: enough photos for a realistic book (dense spreads, ~16 spreads).
  arrival:     { file: '20261120_175434.jpg' },
  paifang:     { file: '20261123_112757.jpg' },
  station:     { file: '20261124_131145.jpg' },
  wallFirst:   { file: '20261125_130628.jpg' },
  ridgeHaze:   { file: '20261125_133233.jpg' },
  ridgeSun:    { file: '20261125_141148.jpg' },
  ridgeWalk:   { file: '20261125_142123.jpg' },
  ridgePine:   { file: '20261125_145344.jpg' },
  cliffWall:   { file: '20261125_150748.jpg' },
  rockPath:    { file: '20261125_151105.jpg' },
  stone:       { file: '20261125_163213.jpg' },
  lampPost:    { file: '20261126_121820.jpg' },
  tiananmen2:  { file: '20261126_122418.jpg' },
  alley:       { file: '20261127_145352.jpg' },
  crowdTemple: { file: '20261128_111045.jpg' },
  tilesP:      { file: '20261128_105914.jpg' },
  lampDusk:    { file: '20261128_165800.jpg' },
  pond:        { file: '20261129_153459.jpg' },
  ducks2:      { file: '20261130_141946.jpg' },
  ducks3:      { file: '20261130_142022.jpg' },
  archGate:    { file: '20261130_150200.jpg' },
};

for (const [id, p] of Object.entries(PHOTOS)) {
  let img = sharp(join(src, p.file)).rotate();
  if (p.square) {
    const buf = await img.toBuffer({ resolveWithObject: true });
    const { width: w, height: h } = buf.info;
    const s = Math.min(w, h);
    img = sharp(buf.data).extract({ left: Math.round(p.square.left * w), top: Math.round(p.square.top * h), width: s, height: s });
  }
  const info = await img.resize(2000, 2000, { fit: 'inside' }).jpeg({ quality: 84, mozjpeg: true }).toFile(join(out, `${id}.jpg`));
  console.log(id.padEnd(12), info.width, info.height);
}
