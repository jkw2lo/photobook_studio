// Renders a resolved spread (plain data, millimetres) as HTML at true proportions.
// Every length is calc(var(--mm) * n), and --mm is derived from the spread's rendered width, so the
// page scales as a whole: type, margins and frames keep their print relationships at any size.

import { PAGE } from './data/identities.js';
import { PHOTOS, photoUrl, aspect } from './data/photos.js';

const W = PAGE.width, H = PAGE.height;
const mm = (n) => `calc(var(--mm) * ${+n.toFixed(3)})`;
const PT = 0.3528; // mm per point

/** Where a cropped photo sits in its frame so the focal point stays as central as the crop allows. */
function cropFor(photo, frame) {
  const ai = aspect(photo), af = frame.w / frame.h, [fx, fy] = PHOTOS[photo].focal;
  let px = 50, py = 50, kept = 1;
  if (ai > af) { // image wider than frame: crop the sides
    const sw = frame.h * ai, over = sw - frame.w;
    px = over > 0 ? Math.min(Math.max(fx * sw - frame.w / 2, 0), over) / over * 100 : 50;
    kept = af / ai;
  } else if (ai < af) { // image taller: crop top and bottom
    const sh = frame.w / ai, over = sh - frame.h;
    py = over > 0 ? Math.min(Math.max(fy * sh - frame.h / 2, 0), over) / over * 100 : 50;
    kept = ai / af;
  }
  return { position: `${px.toFixed(1)}% ${py.toFixed(1)}%`, kept, px, py };
}

/**
 * Explicit placement for a stored crop { zoom, cx, cy }: (cx, cy) is the image point at the frame
 * centre, zoom multiplies the smallest scale that fills the frame. Clamped so the frame stays filled.
 * Returns the image rectangle relative to the frame, in mm.
 */
function placeCrop(photo, frame, { zoom = 1, cx = 0.5, cy = 0.5 }) {
  const ai = aspect(photo);
  const base = Math.max(frame.w, frame.h * ai);
  const iw = base * zoom, ih = iw / ai;
  const left = Math.min(0, Math.max(frame.w - iw, frame.w / 2 - cx * iw));
  const top = Math.min(0, Math.max(frame.h - ih, frame.h / 2 - cy * ih));
  return { left, top, iw, ih, kept: (frame.w * frame.h) / (iw * ih) };
}

/** Spread-space x of the photo's focal point, for the gutter check. */
function focalX(photo, frame, crop) {
  const ai = aspect(photo), af = frame.w / frame.h, fx = PHOTOS[photo].focal[0];
  if (ai > af) { const sw = frame.h * ai; return frame.x + fx * sw - (crop.px / 100) * (sw - frame.w); }
  return frame.x + fx * frame.w;
}

function styleText(I, item) {
  const t = I.type[item.role] ?? I.type.display; // 'numeral' falls back to display
  const size = item.size ?? t.size;
  const css = [
    `font-family:${t.family}`, `font-weight:${t.weight}`, `font-style:${t.style ?? 'normal'}`,
    `font-size:${mm(size * PT)}`, `line-height:${t.leading}`, `letter-spacing:${t.tracking}em`,
    `color:${I.colors[item.color ?? 'ink']}`, `text-align:${item.align ?? 'left'}`,
  ];
  if (t.caps) css.push('text-transform:uppercase');
  if (item.opacity) css.push(`opacity:${item.opacity}`);
  if (item.vertical) css.push('writing-mode:vertical-rl', 'text-orientation:mixed', 'width:auto', 'white-space:nowrap');
  return css.join(';');
}

export function folioItems(I, spread, pages, section, bookTitle) {
  if (!I.folio.show || spread.folios === false || !pages) return [];
  const show = { L: spread.folios?.L ?? true, R: spread.folios?.R ?? true };
  const y = H - I.margins.bottom / 2 + 1.5, items = [];
  const running = I.folio.style === 'running';
  if (show.L) items.push({ kind: 'text', role: 'utility', x: I.margins.outer, y, w: 120, anchor: 'bottom', color: 'muted',
    content: running ? `${pages[0]}&emsp;${section ?? ''}` : `${pages[0]}` });
  if (show.R) items.push({ kind: 'text', role: 'utility', x: 2 * W - I.margins.outer - 120, y, w: 120, anchor: 'bottom', align: 'right', color: 'muted',
    content: running ? `${bookTitle ?? ''}&emsp;${pages[1]}` : `${pages[1]}` });
  return items;
}

/**
 * @param I identity, spread resolved spread, opts { guides, pages: [l, r], section, bookTitle }
 * @returns {{ el: HTMLElement, flags: string[] }}
 */
export function renderSpread(I, spread, opts = {}) {
  const flags = [];
  const el = document.createElement('div');
  el.className = 'spread';
  const sheet = document.createElement('div');
  sheet.className = 'sheet';
  el.append(sheet);

  for (const page of ['L', 'R']) {
    const bg = spread.background?.[page] ?? 'paper';
    const p = document.createElement('div');
    p.className = `page page-${page}`;
    p.style.background = I.colors[bg] ?? bg;
    sheet.append(p);
  }

  const items = [...spread.items, ...folioItems(I, spread, opts.pages, opts.section, opts.bookTitle)];
  for (const item of items) {
    if (item.kind === 'image') {
      const f = document.createElement('div');
      f.className = 'frame';
      f.style.cssText = `left:${mm(item.x)};top:${mm(item.y)};width:${mm(item.w)};height:${mm(item.h)}`;
      // Heritage: a white mat and a hairline around every photo that sits inside the page (not bled ones).
      const mat = I.behaviour?.mat;
      const inside = item.x >= 0 && item.y >= 0 && item.x + item.w <= 2 * W && item.y + item.h <= H;
      if (mat && inside) f.style.boxShadow = `0 0 0 ${mm(mat)} ${I.colors.mat}, 0 0 0 calc(${mm(mat)} + 0.6px) ${I.colors.rule}`;
      const img = document.createElement('img');
      img.src = photoUrl(item.photo);
      img.alt = PHOTOS[item.photo].note;
      img.decoding = 'async';
      let crop = cropFor(item.photo, item), fx;
      if (item.crop) {
        const c = placeCrop(item.photo, item, item.crop);
        img.style.cssText = `position:absolute;object-fit:fill;left:${(c.left / item.w * 100).toFixed(3)}%;top:${(c.top / item.h * 100).toFixed(3)}%;width:${(c.iw / item.w * 100).toFixed(3)}%;height:${(c.ih / item.h * 100).toFixed(3)}%`;
        crop = { kept: c.kept };
        fx = item.x + c.left + PHOTOS[item.photo].focal[0] * c.iw;
      } else {
        img.style.objectPosition = crop.position;
      }
      f.append(img);
      sheet.append(f);
      if (crop.kept < 0.62) flags.push(`${PHOTOS[item.photo].note}: ${Math.round((1 - crop.kept) * 100)}% of the photo is cropped away`);
      if (item.x < W - 2 && item.x + item.w > W + 2) {
        fx ??= focalX(item.photo, item, crop);
        if (Math.abs(fx - W) < 28) flags.push(`${PHOTOS[item.photo].note}: the subject sits ${Math.abs(fx - W).toFixed(0)} mm from the fold`);
      }
      if (opts.guides) {
        const tag = document.createElement('div');
        tag.className = 'guide-tag';
        tag.style.cssText = `left:${mm(Math.max(item.x, 0) + 1.5)};top:${mm(Math.max(item.y, 0) + 1.5)}`;
        tag.textContent = `${item.fill ? 'fill' : 'fit'} ${Math.round(item.w)}×${Math.round(item.h)} mm${item.crop ? ` · zoom ${item.crop.zoom}` : ''}`;
        sheet.append(tag);
      }
    } else if (item.kind === 'text') {
      const t = document.createElement('div');
      t.className = `text role-${item.role}`;
      const pos = item.anchor === 'bottom' ? `bottom:${mm(H - item.y)}` : `top:${mm(item.y)}`;
      t.style.cssText = `left:${mm(item.x)};${pos};width:${mm(item.w)};${styleText(I, item)}`; // vertical text overrides width
      t.innerHTML = item.content;
      sheet.append(t);
    }
  }

  if (opts.guides) sheet.append(guideLayer(I));
  const fold = document.createElement('div');
  fold.className = 'fold';
  sheet.append(fold);
  return { el, flags };
}

function guideLayer(I) {
  const g = document.createElement('div');
  g.className = 'guides';
  const m = I.margins;
  const box = (x, y, w, h, cls) => {
    const d = document.createElement('div');
    d.className = cls;
    d.style.cssText = `left:${mm(x)};top:${mm(y)};width:${mm(w)};height:${mm(h)}`;
    g.append(d);
  };
  box(m.outer, m.top, W - m.outer - m.inner, H - m.top - m.bottom, 'g-margin');
  box(W + m.inner, m.top, W - m.outer - m.inner, H - m.top - m.bottom, 'g-margin');
  box(W - 10, 0, 20, H, 'g-binding'); // content here may disappear into the binding
  return g;
}
