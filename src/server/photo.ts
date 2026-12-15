import sharp, { type Sharp } from 'sharp';
import { artFile } from './art';
import {
  artOf, cleanArt, elementPlacement, gradeSteps, gradientAt, isNeutralChain, photoDetail, softEdgeMm, sourceRegion, stopAt, vignetteStops, washStops, washesOf,
  type ColorGrade, type GradeStep, type GradientStop, type ImageElement, type PhotoAsset, type Rect, type WashBlend,
} from '../core';

// A photo as it looks in its frame, as pixels: cropped, mirrored, turned, levelled, coloured, with
// whatever is drawn over it. The print export and saved edits both use this, from the same numbers
// the page view draws with.

export interface ExportAsset {
  asset: PhotoAsset;
  /** File sharp can decode (original, or the HEIC→JPEG conversion). */
  workPath: string;
}

export interface RenderedPhoto {
  img: Sharp;
  width: number;
  height: number;
  /** Where it goes in the frame's photo area (mm). */
  dest: Rect;
  /** Has see-through parts. */
  alpha: boolean;
}

/** Pixels of a step being worked on. */
interface Pixels {
  data: Buffer;
  width: number;
  height: number;
  channels: number;
}

const open = (p: Pixels) => sharp(p.data, { raw: { width: p.width, height: p.height, channels: p.channels as 3 | 4 } });

async function pixels(img: Sharp): Promise<Pixels> {
  const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height, channels: info.channels };
}

/** A Gaussian blur as a browser draws it. (Left to itself sharp cuts the tails off, which looks less soft.) */
export const blurred = (img: Sharp, sigma: number): Sharp => img.blur({ sigma: Math.min(1000, sigma), minAmplitude: 0.02, precision: sigma > 40 ? 'approximate' : 'integer' });

const byte = (v: number) => (v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v));

/**
 * A grade's steps applied to 8-bit pixels; alpha is left alone. Done here, each step clamped once,
 * rather than as sharp's recomb + linear: the negative values an invert produces get clamped
 * between those two after a resize, and inverted photos print white.
 */
export function applyGrade(p: Pixels, steps: GradeStep[]): void {
  const { data, channels: ch } = p;
  for (const step of steps) {
    if (step.kind === 'curve') {
      const n = step.values.length - 1;
      const lut = Uint8Array.from({ length: 256 }, (_, v) => {
        const x = (v / 255) * n;
        const k = Math.min(n - 1, Math.floor(x));
        return byte(255 * (step.values[k] + (step.values[k + 1] - step.values[k]) * (x - k)));
      });
      for (let i = 0; i < data.length; i += ch) for (let c = 0; c < 3; c++) data[i + c] = lut[data[i + c]];
      continue;
    }
    const m = step.m;
    const o = step.o.map((v) => v * 255);
    for (let i = 0; i < data.length; i += ch) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      data[i] = byte(m[0] * r + m[1] * g + m[2] * b + o[0]);
      data[i + 1] = byte(m[3] * r + m[4] * g + m[5] * b + o[1]);
      data[i + 2] = byte(m[6] * r + m[7] * g + m[8] * b + o[2]);
    }
  }
}

/** CSS's blend modes, one channel (0–1): `b` underneath, `s` on top. */
const BLEND: Record<WashBlend, (b: number, s: number) => number> = {
  normal: (_b, s) => s,
  multiply: (b, s) => b * s,
  screen: (b, s) => b + s - b * s,
  overlay: (b, s) => (b <= 0.5 ? 2 * b * s : 1 - 2 * (1 - b) * (1 - s)),
  'soft-light': (b, s) => {
    if (s <= 0.5) return b - (1 - 2 * s) * b * (1 - b);
    const d = b <= 0.25 ? ((16 * b - 12) * b + 4) * b : Math.sqrt(b);
    return b + (2 * s - 1) * (d - b);
  },
};

/** A gradient over a photo. */
function paint(p: Pixels, stops: GradientStop[], shape: { radial?: boolean; angleDeg: number }, opacity: number, blend: WashBlend): void {
  const { data, width, height, channels: ch } = p;
  const at = gradientAt(shape, width, height);
  const mix = BLEND[blend] ?? BLEND.normal;
  // Along the gradient in fine steps, rather than worked out again for every pixel.
  const N = 1024;
  const ramp = Array.from({ length: N + 1 }, (_, i) => stopAt(stops, i / N));
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i += ch) {
      const s = ramp[Math.round(at(x + 0.5, y + 0.5) * N)];
      const a = s[3] * opacity;
      if (a <= 0) continue;
      for (let c = 0; c < 3; c++) {
        const b = data[i + c];
        data[i + c] = byte(b + ((blend === 'normal' ? s[c] : 255 * mix(b / 255, s[c] / 255)) - b) * a);
      }
    }
  }
}

/** Edges fading to nothing over `px` pixels. */
function fadeEdges(p: Pixels, px: number): void {
  const { data, width, height, channels: ch } = p;
  const along = (len: number) => Float64Array.from({ length: len }, (_, i) => Math.min(1, Math.min(i + 0.5, len - i - 0.5) / px));
  const fx = along(width);
  const fy = along(height);
  for (let y = 0, i = ch - 1; y < height; y++) for (let x = 0; x < width; x++, i += ch) data[i] = Math.round(data[i] * fx[x] * fy[y]);
}

/**
 * Draw a frame's photo at up to `perMm` pixels to the millimetre (never more than the original
 * has). `grades`: the colour grades on it, in order. Null when none of the photo shows.
 */
export async function renderPhoto(el: ImageElement, entry: ExportAsset, perMm: number, grades: (ColorGrade | undefined)[]): Promise<RenderedPhoto | null> {
  let { asset, workPath } = entry;
  // Redrawn first, whole; everything else happens to that picture instead.
  const art = cleanArt(artOf(grades));
  if (art && elementPlacement(el, asset).visible) {
    const made = await artFile(workPath, art, 'print', !!asset.analysis?.transparent);
    asset = { ...asset, widthPx: made.width, heightPx: made.height };
    workPath = made.path;
  }
  const { box, placement, visible } = elementPlacement(el, asset);
  if (!visible) return null;
  // The part of the original that's needed, in its own pixels.
  const src = sourceRegion(visible.src, el);
  const left = Math.max(0, Math.min(asset.widthPx - 1, Math.floor(src.x * asset.widthPx)));
  const top = Math.max(0, Math.min(asset.heightPx - 1, Math.floor(src.y * asset.heightPx)));
  const width = Math.max(1, Math.min(asset.widthPx - left, Math.round(src.w * asset.widthPx)));
  const height = Math.max(1, Math.min(asset.heightPx - top, Math.round(src.h * asset.heightPx)));
  // Its size on the page (mm), and so in the picture being made.
  const turns = (((el.turn ?? 0) % 4) + 4) % 4;
  const tilt = el.tiltDeg ?? 0;
  const mmW = visible.src.w * placement.w;
  const mmH = visible.src.h * placement.h;
  const side = turns % 2 === 1;
  const tw = Math.max(1, Math.min(width, Math.round((side ? mmH : mmW) * perMm)));
  const th = Math.max(1, Math.min(height, Math.round((side ? mmW : mmH) * perMm)));
  const cutout = !!asset.analysis?.transparent;
  let img = sharp(workPath, { failOn: 'none' })
    .rotate() // EXIF orientation first, so extract() works in the same oriented space as the preview
    .extract({ left, top, width, height });
  if (tw !== width || th !== height) img = img.resize(tw, th, { fit: 'fill' });
  img = (cutout ? img.ensureAlpha() : img.flatten({ background: '#ffffff' })).toColourspace('srgb');
  let p = await pixels(img);

  applyGrade(p, gradeSteps(grades));

  // Mirrored, then turned. Finished to pixels in between: sharp runs its steps in its own order.
  if (el.flipX || el.flipY) {
    let f = open(p);
    if (el.flipX) f = f.flop();
    if (el.flipY) f = f.flip();
    p = await pixels(f);
  }
  if (turns) p = await pixels(open(p).rotate(turns * 90));
  // Pixels to the millimetre, as made.
  const density = p.width / mmW;

  const detail = isNeutralChain(grades) ? null : photoDetail(grades);
  if (detail) {
    const sigma = ('blurMm' in detail ? detail.blurMm : detail.radiusMm) * density;
    if (sigma >= 0.3) {
      const soft = await pixels(blurred(open(p), sigma));
      if ('blurMm' in detail) p = soft;
      else for (let i = 0; i < p.data.length; i++) if (p.channels === 3 || i % 4 !== 3) p.data[i] = byte(p.data[i] + detail.amount * (p.data[i] - soft.data[i]));
    }
  }

  let alpha = cutout;
  if (tilt) {
    // Turned about its own centre into a bigger picture; then the part of that in the box.
    const turned = await pixels(open(p).ensureAlpha().rotate(tilt, { background: { r: 0, g: 0, b: 0, alpha: 0 } }));
    const rad = (tilt * Math.PI) / 180;
    const dx = placement.x + (visible.src.x + visible.src.w / 2) * placement.w - box.w / 2;
    const dy = placement.y + (visible.src.y + visible.src.h / 2) * placement.h - box.h / 2;
    const cx = box.w / 2 + dx * Math.cos(rad) - dy * Math.sin(rad);
    const cy = box.h / 2 + dx * Math.sin(rad) + dy * Math.cos(rad);
    const w = Math.max(1, Math.min(turned.width, Math.round(visible.dest.w * density)));
    const h = Math.max(1, Math.min(turned.height, Math.round(visible.dest.h * density)));
    const x = Math.max(0, Math.min(turned.width - w, Math.round(turned.width / 2 + (visible.dest.x - cx) * density)));
    const y = Math.max(0, Math.min(turned.height - h, Math.round(turned.height / 2 + (visible.dest.y - cy) * density)));
    let cut = open(turned).extract({ left: x, top: y, width: w, height: h });
    // Filling its frame, a photo has no gaps at the corners (bar rounding): back to a plain picture.
    if (el.fit === 'contain') alpha = true;
    else if (!cutout) {
      const rgb = await pixels(cut.clone().removeAlpha());
      const full = await pixels(cut);
      mendEdges(full, rgb);
      cut = open(rgb);
    }
    p = await pixels(cut);
  }

  for (const w of washesOf(grades)) paint(p, washStops(w), w.gradient, w.opacity, w.blend);
  const corners = vignetteStops(grades);
  if (corners) paint(p, corners, { radial: true, angleDeg: 0 }, 1, 'normal');

  const fade = softEdgeMm(el, visible.dest);
  if (fade > 0) {
    if (p.channels === 3) p = await pixels(open(p).ensureAlpha());
    fadeEdges(p, fade * (p.width / visible.dest.w));
    alpha = true;
  }
  return { img: open(p), width: p.width, height: p.height, dest: visible.dest, alpha };
}

/** After turning, a pixel at the very edge can be part see-through: take its colour from its neighbour inside. */
function mendEdges(full: Pixels, rgb: Pixels): void {
  const { width, height } = full;
  const solid = (x: number, y: number) => full.data[(y * width + x) * 4 + 3] > 250;
  const copy = (x: number, y: number, fx: number, fy: number) => {
    for (let c = 0; c < 3; c++) rgb.data[(y * width + x) * 3 + c] = rgb.data[(fy * width + fx) * 3 + c];
  };
  const reach = (n: number, max: number) => Math.max(0, Math.min(max, n));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x === 4 && y >= 4 && y < height - 4 && width > 8) x = width - 4; // only a thin rim can be affected
      if (solid(x, y)) continue;
      for (let d = 1; d <= 6; d++) {
        const fx = x < width / 2 ? reach(x + d, width - 1) : reach(x - d, width - 1);
        const fy = y < height / 2 ? reach(y + d, height - 1) : reach(y - d, height - 1);
        const from = solid(fx, y) ? [fx, y] : solid(x, fy) ? [x, fy] : solid(fx, fy) ? [fx, fy] : null;
        if (from) {
          copy(x, y, from[0], from[1]);
          break;
        }
      }
    }
  }
}
