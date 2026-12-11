import { produce, type Draft } from 'immer';
import type { BookDocument, Cover, Element, ImageElement, PhotoAsset } from './model';
import { aspectOf, dateRangeOf } from './curation';
import { makeImageElement, makeShapeElement, makeTextElement, textSizeFor } from './layout';
import { pageCountOf, printer } from './printers';
import { newId } from './random';
import { DEFAULT_ACCENT } from './styles';
import { fitInside } from './templates';
import { coverDims, coverGeometry } from './surface';
import { areaFilledBy, coverAreas, coverFrame, type CoverFrame } from './areas';
import { MM_PER_PT } from './units';

// Cover layouts. Coordinates: x = 0 at the back cover's left trim edge; back | spine | front.

export interface CoverTemplate {
  id: string;
  name: string;
  description: string;
}

export const COVER_TEMPLATES: CoverTemplate[] = [
  { id: 'cover-band', name: 'Photo + title band', description: 'Photo bleeds off the top and outer edge of the front; title sits on the paper colour below.' },
  { id: 'cover-framed', name: 'Framed photo', description: 'Photo inside generous margins with the title beneath. Quiet and classic.' },
  { id: 'cover-wrap', name: 'Wraparound photo', description: 'One photo across back, spine and front. Best with a wide landscape; title on a paper-colour panel.' },
  { id: 'cover-plate', name: 'Bookplate', description: 'Photo fills the front, with the title on a framed plate in the middle.' },
  { id: 'cover-type', name: 'Just the title', description: 'No photo on the front: the title in large type on the book’s accent colour.' },
  { id: 'cover-gallery', name: 'Gallery', description: 'A small photo, whole and uncropped, on a lot of paper.' },
  { id: 'cover-keyline', name: 'Hairline frame', description: 'An upright photo and the title inside a fine line.' },
  { id: 'cover-headline', name: 'Headline', description: 'The title large at the top, the photo running off the bottom.' },
  { id: 'cover-horizon', name: 'Horizon', description: 'The photo in a band across the middle, the title above it.' },
  { id: 'cover-split', name: 'Split', description: 'Half photo, half paper, with the title at the foot.' },
  { id: 'cover-block', name: 'Colour block', description: 'A square photo set over a block of the accent colour.' },
  { id: 'cover-snapshot', name: 'Snapshot', description: 'A tilted print taped to the cover.' },
  { id: 'cover-prints', name: 'Instant prints', description: 'Three instant photos in a fan.' },
  { id: 'cover-circle', name: 'Circle', description: 'One round photo.' },
  { id: 'cover-oval', name: 'Cameo', description: 'An oval photo in a fine ring.' },
  { id: 'cover-arch', name: 'Arch', description: 'The photo cut to an arch, standing above the title.' },
  { id: 'cover-deco', name: 'Deco title', description: 'No photo: the title inside double lines of the accent colour.' },
  { id: 'cover-mosaic', name: 'Mosaic', description: 'Four photos edge to edge, the title on a square in the middle.' },
  { id: 'cover-yearbook', name: 'Yearbook', description: 'A grid of six photos over the title.' },
  { id: 'cover-film', name: 'Film strip', description: 'A strip of three frames across the front.' },
];

/** How many photos a cover can show on its front. */
const FRONT_PHOTOS: Record<string, number> = { 'cover-prints': 3, 'cover-mosaic': 4, 'cover-yearbook': 6, 'cover-film': 3 };

export interface CoverPhotos {
  front?: PhotoAsset | null;
  back?: PhotoAsset | null;
  /** Others to choose from, for covers that show several. */
  more?: PhotoAsset[];
}

/** White or near-black, whichever reads on this colour. */
function readableOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) || 0);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 140 ? '#1d1d1b' : '#ffffff';
}

/** Spine text only when the spine is wide enough and the printer allows it at this page count. */
export function spineTextAllowed(doc: BookDocument): boolean {
  const S = coverDims(doc).spine.mm;
  return S >= 6 && pageCountOf(doc) >= printer(doc.settings.printerId).spineTextMinPages;
}

/** The largest size (up to `most` pt) at which the title fits its box, and how tall it comes out, from a rough measure of the type. */
function fitTitle(doc: BookDocument, text: string, box: { w: number; h: number }, most: number): { pt: number; heightMm: number } {
  const st = doc.style.textStyles.title;
  const em = (st.uppercase ? 0.63 : 0.52) + Math.max(0, st.letterSpacingEm);
  for (let pt = most; pt > 8; pt -= 1) {
    const perLine = Math.floor(box.w / (pt * MM_PER_PT * em));
    let lines = 1;
    let used = 0;
    let ok = true;
    for (const word of text.split(/\s+/)) {
      if (word.length > perLine) ok = false;
      if (used && used + 1 + word.length > perLine) {
        lines++;
        used = word.length;
      } else used += (used ? 1 : 0) + word.length;
    }
    const heightMm = lines * pt * MM_PER_PT * Math.max(1, st.lineHeight);
    if (ok && heightMm <= box.h) return { pt: Math.round(pt * 2) / 2, heightMm };
  }
  return { pt: 8, heightMm: 8 * MM_PER_PT };
}

type Box = [x: number, y: number, w: number, h: number];

/** What the designed covers draw with. Boxes are fractions of the front cover; 0 and 1 run off the edge. */
interface FrontPainter {
  /** Front cover width ÷ height. */
  ratio: number;
  accent: string;
  paper: string;
  ink: string;
  /** Text colour that reads on the accent. */
  onAccent: string;
  photos: PhotoAsset[];
  photo: (i: number, box: Box, o?: { fit?: number | 'photo'; anchor?: [number, number]; rot?: number; mask?: string; border?: number; shadow?: boolean }) => Element;
  shape: (box: Box, fill: string, o?: { stroke?: string; strokeMm?: number; shape?: string; rot?: number; opacity?: number; fit?: number; shadow?: boolean }) => Element;
  /** Title and subtitle in one column. */
  words: (box: Box, o?: { align?: 'left' | 'center'; color?: string; most?: number; middle?: boolean }) => Element[];
}

function frontPainter(doc: BookDocument, templateId: string, photos: CoverPhotos): FrontPainter {
  const { panelW: W, panelH: H, wrap, safe, spine } = coverDims(doc);
  const X = W + spine.mm;
  const accent = doc.style.accentColor ?? DEFAULT_ACCENT;
  const list = [photos.front, ...(photos.more ?? []).filter((p) => p.id !== photos.back?.id), photos.back].filter((p, i, all): p is PhotoAsset => !!p && all.findIndex((q) => q?.id === p.id) === i);
  const want = FRONT_PHOTOS[templateId] ?? 1;
  // At an edge of the front, go on to the wrap; the spine side stops at the fold.
  const rect = ([x, y, w, h]: Box) => {
    const [x0, y0] = [X + x * W, y <= 0 ? -wrap : y * H];
    const [x1, y1] = [x + w >= 1 ? X + W + wrap : X + (x + w) * W, y + h >= 1 ? H + wrap : (y + h) * H];
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  };
  const onEdge = ([x, y, w, h]: Box) => y <= 0 || x + w >= 1 || y + h >= 1;
  return {
    ratio: W / H, accent, paper: doc.style.background, ink: doc.style.textColor, onAccent: readableOn(accent), photos: list.slice(0, want),
    photo: (i, box, o = {}) => {
      const p = list[i] ?? null;
      const shape = o.fit === 'photo' ? Math.max(0.66, Math.min(1.6, p ? aspectOf(p) : 1.25)) : o.fit;
      const el = makeImageElement(doc, p, shape ? fitInside(rect(box), shape, o.anchor) : rect(box), o.rot ?? 0, onEdge(box));
      return {
        ...el, borderMm: o.mask || onEdge(box) ? 0 : o.border ?? el.borderMm,
        ...(o.mask ? { mask: { kind: 'shape' as const, shape: o.mask } } : {}),
        ...(o.shadow ? { photoShadow: { color: '#000000', opacity: 0.28, dxMm: 0.6, dyMm: 1.2, blurMm: 2.5 } } : {}),
      };
    },
    shape: (box, fill, o = {}) => ({
      ...makeShapeElement(o.fit ? fitInside(rect(box), o.fit) : rect(box), fill, o.opacity ?? 1), rotationDeg: o.rot ?? 0,
      ...(o.stroke ? { strokeColor: o.stroke, strokeWidthMm: o.strokeMm ?? 0.35 } : {}), ...(o.shape ? { shape: o.shape } : {}),
      ...(o.shadow ? { shadow: { color: '#000000', dxMm: 0.5, dyMm: 0.9, opacity: 0.22 } } : {}),
    }),
    words: ([x, y, w, h], o = {}) => {
      const inset = Math.max(x * W, safe);
      const bx = { x: X + inset, y: y * H, w: Math.min((x + w) * W, W - safe) - inset, h: h * H };
      const sub = doc.subtitle || '';
      const subH = sub ? H * 0.06 : 0;
      const gap = sub ? H * 0.015 : 0;
      const title = doc.title || 'Untitled';
      const fit = fitTitle(doc, title, { w: bx.w, h: bx.h - subH - gap }, (o.most ?? 1.6) * textSizeFor('title', doc));
      const top = o.middle ? bx.y + (bx.h - fit.heightMm - subH - gap) / 2 : bx.y;
      const paint = o.color ? { color: o.color, styleLinked: false } : {};
      const t = { ...makeTextElement(doc, 'title', title, { ...bx, y: top, h: fit.heightMm }, { align: o.align }), fontSizePt: fit.pt, ...paint };
      return sub ? [t, { ...makeTextElement(doc, 'subtitle', sub, { ...bx, y: top + fit.heightMm + gap, h: subH }, { align: o.align }), ...paint }] : [t];
    },
  };
}

/** Covers drawn only on the front; the back and spine are the same for all of them. */
const DESIGNED_COVERS: Record<string, (p: FrontPainter) => Element[]> = {
  'cover-gallery': (p) => [p.photo(0, [0.2, 0.14, 0.6, 0.44], { fit: 'photo', anchor: [0.5, 1] }), ...p.words([0.1, 0.65, 0.8, 0.2], { most: 1.1 })],
  'cover-keyline': (p) => [p.shape([0.07, 0.07 * p.ratio, 0.86, 1 - 0.14 * p.ratio], 'none', { stroke: p.ink }), p.photo(0, [0.22, 0.15, 0.56, 0.5], { fit: 0.8 }), ...p.words([0.14, 0.7, 0.72, 0.18], { most: 1.3 })],
  'cover-headline': (p) => [p.photo(0, [0, 0.36, 1, 0.64]), p.shape([0.08, 0.1, 0.12, 0.006], p.accent), ...p.words([0.08, 0.13, 0.84, 0.2], { align: 'left', most: 1.9 })],
  'cover-horizon': (p) => [p.photo(0, [0, 0.36, 1, 0.4]), ...p.words([0.1, 0.12, 0.8, 0.2], { most: 1.5 })],
  'cover-split': (p) => [p.photo(0, [0.46, 0, 0.54, 1]), ...p.words([0.06, 0.62, 0.37, 0.3], { align: 'left', most: 1.6 })],
  'cover-block': (p) => [p.shape([0, 0.4, 1, 0.6], p.accent), p.photo(0, [0.14, 0.1, 0.72, 0.58], { fit: 1.15 }), ...p.words([0.1, 0.73, 0.8, 0.2], { color: p.onAccent, most: 1.7 })],
  'cover-snapshot': (p) => [p.photo(0, [0.1, 0.1, 0.8, 0.54], { fit: 1.3, rot: -3, border: 3, shadow: true }), p.shape([0.4, 0.055, 0.2, 0.045], p.accent, { rot: 2, opacity: 0.55 }), ...p.words([0.1, 0.7, 0.8, 0.2], { most: 1.9 })],
  'cover-prints': (p) => {
    // Cards with a wide foot; the front photo's goes on last, over the others.
    const card = (i: number, x0: number, y: number, w0: number, rot: number) => {
      // On a wide cover the cards shrink, so the title stays clear of them.
      const w = Math.min(w0, (w0 / 0.42) * (0.5 / (1.18 * p.ratio)));
      const x = x0 + (w0 - w) / 2 + (0.29 - x0) * (1 - w / w0) * 0.6;
      const h = w * p.ratio * 1.18;
      const pad = w * 0.06;
      return [p.shape([x, y, w, h], '#fdfcf8', { rot, shadow: true }), tilted(p.photo(i, [x + pad, y + pad * p.ratio, w - 2 * pad, (w - 2 * pad) * p.ratio], { border: 0 }), p.shape([x, y, w, h], ''), rot)];
    };
    const n = p.photos.length;
    return [...(n > 1 ? card(1, 0.07, 0.2, 0.4, -9) : []), ...(n > 2 ? card(2, 0.53, 0.2, 0.4, 8) : []), ...card(0, 0.29, 0.13, 0.42, -1), ...p.words([0.1, 0.72, 0.8, 0.18], { most: 1.6 })];
  },
  'cover-circle': (p) => [p.photo(0, [0.15, 0.1, 0.7, 0.56], { fit: 1, mask: 'circle' }), ...p.words([0.1, 0.72, 0.8, 0.18], { most: 1.5 })],
  'cover-oval': (p) => [p.shape([0.2, 0.08, 0.6, 0.6], 'none', { shape: 'circle', fit: 0.78, stroke: p.accent, strokeMm: 0.4 }), p.photo(0, [0.225, 0.105, 0.55, 0.55], { fit: 0.78, mask: 'circle' }), ...p.words([0.1, 0.74, 0.8, 0.18], { most: 1.5 })],
  'cover-arch': (p) => [p.photo(0, [0.2, 0.1, 0.6, 0.58], { fit: 0.78, anchor: [0.5, 1], mask: 'arch' }), ...p.words([0.1, 0.74, 0.8, 0.18], { most: 1.5 })],
  'cover-deco': (p) => {
    const frame = (m: number): Box => [m, m * p.ratio, 1 - 2 * m, 1 - 2 * m * p.ratio];
    return [p.shape(frame(0.07), 'none', { stroke: p.accent, strokeMm: 0.6 }), p.shape(frame(0.09), 'none', { stroke: p.accent, strokeMm: 0.25 }), p.shape([0.4, 0.3, 0.2, 0.004], p.accent), p.shape([0.4, 0.7, 0.2, 0.004], p.accent), ...p.words([0.15, 0.33, 0.7, 0.34], { most: 1.9, middle: true })];
  },
  'cover-mosaic': (p) => {
    const tiles: Box[] = p.photos.length >= 4 ? [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]] : p.photos.length >= 2 ? [[0, 0, 1, 0.5], [0, 0.5, 1, 0.5]] : [[0, 0, 1, 1]];
    return [...tiles.map((b, i) => p.photo(i, b)), p.shape([0.22, 0.5 - 0.28 * p.ratio, 0.56, 0.56 * p.ratio], p.paper), ...p.words([0.26, 0.5 - 0.24 * p.ratio, 0.48, 0.48 * p.ratio], { most: 1.6, middle: true })];
  },
  'cover-yearbook': (p) => {
    const n = p.photos.length >= 6 ? 6 : p.photos.length >= 3 ? 3 : 1;
    const [m, g] = [0.09, 0.02];
    const w = n === 1 ? 1 - 2 * m : (1 - 2 * m - 2 * g) / 3;
    const h = n === 6 ? 0.27 : 0.56;
    return [...Array.from({ length: n }, (_, i) => p.photo(i, [m + (i % 3) * (w + g), 0.09 + Math.floor(i / 3) * (h + g * p.ratio), w, h])), ...p.words([0.09, 0.72, 0.82, 0.18], { most: 1.6 })];
  },
  'cover-film': (p) => {
    const n = p.photos.length >= 3 ? 3 : 1;
    const [y, h, hole] = [0.16, 0.4, 0.045];
    const frames = n === 3 ? [0, 1, 2].map((i) => p.photo(i, [i === 0 ? 0 : i * 0.34, y + hole + 0.012, i === 2 ? 0.32 : 0.32, h - 2 * hole - 0.024])) : [p.photo(0, [0, y + hole + 0.012, 1, h - 2 * hole - 0.024])];
    return [p.shape([0, y, 1, hole], p.accent, { shape: 'film', opacity: 0.7 }), p.shape([0, y + h - hole, 1, hole], p.accent, { shape: 'film', opacity: 0.7 }), ...frames, ...p.words([0.1, 0.66, 0.8, 0.22], { most: 1.6 })];
  },
};

/** Turn something about the middle of the card it lies on. */
function tilted(el: Element, card: Element, deg: number): Element {
  const [cx, cy] = [card.xMm + card.widthMm / 2, card.yMm + card.heightMm / 2];
  const [dx, dy] = [el.xMm + el.widthMm / 2 - cx, el.yMm + el.heightMm / 2 - cy];
  const a = (deg * Math.PI) / 180;
  return { ...el, rotationDeg: deg, xMm: cx + dx * Math.cos(a) - dy * Math.sin(a) - el.widthMm / 2, yMm: cy + dx * Math.sin(a) + dy * Math.cos(a) - el.heightMm / 2 };
}

export function layoutCover(doc: BookDocument, templateId: string, photos: CoverPhotos): Element[] {
  const g = coverGeometry(doc);
  const { panelW: W, panelH: H, wrap, safe } = coverDims(doc);
  const S = g.spine?.mm ?? 0;
  const frontX = W + S;
  const els: Element[] = [];
  const title = doc.title || 'Untitled';
  const subtitle = doc.subtitle || '';
  const titleSize = textSizeFor('title', doc) * 1.15;

  const titleBlock = (top: number, color?: string) => {
    const t = makeTextElement(doc, 'title', title, { x: frontX + safe, y: top, w: W - 2 * safe, h: H * 0.12 });
    t.fontSizePt = Math.round(titleSize * 2) / 2;
    if (color) t.color = color;
    els.push(t);
    if (subtitle) {
      const st = makeTextElement(doc, 'subtitle', subtitle, { x: frontX + safe, y: top + H * 0.13, w: W - 2 * safe, h: H * 0.06 });
      if (color) st.color = color;
      els.push(st);
    }
  };

  if (templateId === 'cover-wrap') {
    const p = photos.front ?? photos.back ?? null;
    els.push(makeImageElement(doc, p, { x: -wrap, y: -wrap, w: 2 * W + S + 2 * wrap, h: H + 2 * wrap }, 0, true));
    // A paper-colour panel keeps the title legible over any photo.
    els.push(makeShapeElement({ x: frontX + safe * 0.6, y: H * 0.68, w: W - safe * 1.2, h: H * 0.24 }, doc.style.background, 0.94));
    titleBlock(H * 0.71);
  } else if (templateId === 'cover-framed') {
    const p = photos.front ?? null;
    const m = safe * 1.4;
    els.push(makeImageElement(doc, p, { x: frontX + m, y: m, w: W - 2 * m, h: Math.min(H * 0.6, H * 0.67 - m) }, 0, false));
    titleBlock(H * 0.7);
  } else if (templateId === 'cover-plate') {
    els.push(makeImageElement(doc, photos.front ?? null, { x: frontX, y: -wrap, w: W + wrap, h: H + 2 * wrap }, 0, true));
    const plate = { x: frontX + W * 0.19, y: H * 0.36, w: W * 0.62, h: H * 0.28 };
    const inset = Math.min(plate.w, plate.h) * 0.06;
    els.push(makeShapeElement(plate, doc.style.background));
    els.push({ ...makeShapeElement({ x: plate.x + inset, y: plate.y + inset, w: plate.w - 2 * inset, h: plate.h - 2 * inset }, 'none'), strokeColor: doc.style.textColor, strokeWidthMm: 0.3 });
    const room = { w: plate.w - inset * 4, h: plate.h * (subtitle ? 0.5 : 0.66) };
    const fit = fitTitle(doc, title, room, titleSize * 1.3);
    const top = plate.y + (plate.h - fit.heightMm - (subtitle ? plate.h * 0.2 : 0)) / 2;
    els.push({ ...makeTextElement(doc, 'title', title, { x: plate.x + inset * 2, y: top, w: room.w, h: fit.heightMm }), fontSizePt: fit.pt });
    if (subtitle) els.push(makeTextElement(doc, 'subtitle', subtitle, { x: plate.x + inset * 2, y: top + fit.heightMm + plate.h * 0.06, w: plate.w - inset * 4, h: plate.h * 0.14 }));
  } else if (DESIGNED_COVERS[templateId]) {
    els.push(...DESIGNED_COVERS[templateId](frontPainter(doc, templateId, photos)));
  } else if (templateId === 'cover-type') {
    els.push(makeShapeElement({ x: frontX, y: -wrap, w: W + wrap, h: H + 2 * wrap }, doc.style.accentColor ?? doc.style.textColor));
    const ink = readableOn(doc.style.accentColor ?? doc.style.textColor);
    const box = { x: frontX + safe, y: H * 0.3, w: W - 2 * safe, h: H * 0.32 };
    const t = makeTextElement(doc, 'title', title, box);
    const fit = fitTitle(doc, title, box, titleSize * 2);
    const top = H * 0.46 - fit.heightMm / 2;
    els.push({ ...t, yMm: top, heightMm: fit.heightMm, fontSizePt: fit.pt, color: ink, styleLinked: false });
    if (subtitle) els.push({ ...makeTextElement(doc, 'subtitle', subtitle, { x: frontX + safe, y: top + fit.heightMm + H * 0.03, w: W - 2 * safe, h: H * 0.06 }), color: ink, styleLinked: false });
  } else {
    // cover-band (default): front photo bleeds off top and outer edge, stops at the spine fold.
    const p = photos.front ?? null;
    els.push(makeImageElement(doc, p, { x: frontX, y: -wrap, w: W + wrap, h: H * 0.66 + wrap }, 0, true));
    titleBlock(H * 0.72);
  }

  // Back cover: a smaller photo and the date range (not on the wraparound, where the photo is the back).
  if (templateId !== 'cover-wrap') {
    if (photos.back) {
      const ar = aspectOf(photos.back);
      const w = W * 0.5;
      const h = Math.min(H * 0.42, w / ar);
      els.push(makeImageElement(doc, photos.back, { x: (W - (ar >= 1 ? w : h * ar)) / 2, y: H * 0.2, w: ar >= 1 ? w : h * ar, h }, 0, false));
    }
    const range = dateRangeOf([photos.front, photos.back].filter((x): x is PhotoAsset => !!x));
    if (range) els.push(makeTextElement(doc, 'caption', range, { x: safe, y: H * 0.7, w: W - 2 * safe, h: H * 0.05 }));
  }

  // Spine: title reading top-to-bottom (rotated 90°), sized to the spine width.
  if (spineTextAllowed(doc)) {
    const len = H - 2 * safe;
    const thick = S * 0.7;
    const t = makeTextElement(doc, 'heading', title, { x: W + S / 2 - len / 2, y: H / 2 - thick / 2, w: len, h: thick }, { rotationDeg: 90 });
    t.fontSizePt = Math.max(5, Math.min(t.fontSizePt, Math.floor(((S * 0.42) / MM_PER_PT) * 2) / 2));
    t.lineHeight = 1.1;
    if (templateId === 'cover-wrap') t.color = '#ffffff';
    els.push(t);
  }
  return els;
}

// ---- back cover and spine text ------------------------------------------------------------------

/** The spine title on the cover, if any (rotated text centred on the spine). */
export function spineTextElement(doc: BookDocument): Element | undefined {
  if (!doc.cover) return undefined;
  const { panelW, spine } = coverDims(doc);
  return doc.cover.elements.find((e) => e.type === 'text' && Math.abs(Math.abs(e.rotationDeg) - 90) < 1 && Math.abs(e.xMm + e.widthMm / 2 - (panelW + spine.mm / 2)) < Math.max(1, spine.mm / 2));
}

/** Put a title on the spine, reading top to bottom, sized to the spine — or update its words. */
export function setSpineText(doc: BookDocument, text: string): BookDocument {
  if (!doc.cover) return doc;
  const { panelW: W, panelH: H, safe, spine } = coverDims(doc);
  const S = spine.mm;
  const existing = spineTextElement(doc);
  return produce(doc, (d) => {
    const c = d.cover!;
    if (existing) {
      const el = c.elements.find((e) => e.id === existing.id)!;
      if (el.type === 'text') el.text = text;
      return;
    }
    const len = H - 2 * safe;
    const thick = Math.max(2, S * 0.7);
    const t = makeTextElement(doc, 'heading', text, { x: W + S / 2 - len / 2, y: H / 2 - thick / 2, w: len, h: thick }, { rotationDeg: 90 });
    t.fontSizePt = Math.max(5, Math.min(t.fontSizePt, Math.floor(((S * 0.42) / MM_PER_PT) * 2) / 2));
    t.lineHeight = 1.1;
    c.elements.push(t as Draft<Element>);
  });
}

export function removeSpineText(doc: BookDocument): BookDocument {
  const el = spineTextElement(doc);
  if (!el || !doc.cover) return doc;
  return produce(doc, (d) => {
    d.cover!.elements = d.cover!.elements.filter((e) => e.id !== el.id);
  });
}

/** The back-cover blurb (body text on the back panel), if any. */
export function backBlurbElement(doc: BookDocument): Element | undefined {
  if (!doc.cover) return undefined;
  const { panelW } = coverDims(doc);
  return doc.cover.elements.find((e) => e.type === 'text' && e.role === 'body' && e.xMm + e.widthMm / 2 < panelW);
}

/**
 * Add a few lines of text to the back cover, below the back photo; over a wraparound photo it
 * sits on a paper-colour panel so it stays readable.
 */
export function addBackBlurb(doc: BookDocument, text = 'A few words about this book — where it all happened, and who was there.'): { doc: BookDocument; newId: string } {
  if (!doc.cover) return { doc, newId: '' };
  const { panelW: W, panelH: H, safe } = coverDims(doc);
  const wrap = doc.cover.layout?.spread === 'cover-wrap';
  const box = { x: safe * 1.6, y: H * (wrap ? 0.66 : 0.77), w: W - safe * 3.2, h: H * 0.14 };
  const t = makeTextElement(doc, 'body', text, box, { align: 'center' });
  const els: Element[] = [];
  if (wrap) els.push(makeShapeElement({ x: box.x - safe * 0.6, y: box.y - safe * 0.6, w: box.w + safe * 1.2, h: box.h + safe * 1.2 }, doc.style.background, 0.92));
  els.push(t);
  return {
    doc: produce(doc, (d) => {
      d.cover!.elements.push(...(els as Draft<Element>[]));
    }),
    newId: t.id,
  };
}

/** Photos currently on the cover: the frame mostly on the front, and one mostly on the back. */
export function coverPhotos(doc: BookDocument, assets: Map<string, PhotoAsset>): CoverPhotos {
  const cover = doc.cover;
  if (!cover) return {};
  const { panelW, spine } = coverDims(doc);
  const imgs = cover.elements.filter((e): e is ImageElement => e.type === 'image' && !!e.assetId);
  const center = (e: ImageElement) => e.xMm + e.widthMm / 2;
  const onFront = imgs.filter((e) => center(e) >= panelW + spine.mm);
  // A fan of prints has its main photo on top.
  if (cover.layout?.spread === 'cover-prints' && onFront.length) onFront.unshift(onFront.pop()!);
  const front = onFront[0] ?? imgs.find((e) => e.widthMm > panelW * 1.5);
  const back = imgs.find((e) => center(e) < panelW && e !== front);
  const photo = (e: ImageElement | undefined) => (e ? assets.get(e.assetId!) : undefined);
  return { front: photo(front), back: photo(back), more: onFront.slice(1).map(photo).filter((a): a is PhotoAsset => !!a) };
}

export function makeCover(doc: BookDocument, templateId: string, photos: CoverPhotos, keepId?: string): Cover {
  const { spineMm, panelW, panelH, wrap } = coverFrame(doc);
  return { id: keepId ?? newId(), locked: false, spineMm, frame: { panelW, panelH, wrap }, layout: { spread: templateId }, elements: layoutCover(doc, templateId, photos) };
}

/** Pick cover photos from a set: best landscape for the front, next best for the back. */
export function chooseCoverPhotos(candidates: PhotoAsset[], score: (a: PhotoAsset) => number, front?: PhotoAsset): CoverPhotos {
  const ranked = [...candidates].sort((a, b) => score(b) - score(a));
  const f = front ?? ranked.find((a) => aspectOf(a) >= 1.1) ?? ranked[0];
  const back = ranked.find((a) => a !== f);
  return { front: f ?? null, back: back ?? null, more: ranked.filter((a) => a !== f && a !== back).slice(0, 6) };
}

/**
 * Keep the cover aligned when its spine or boards change size (pages added or removed, binding or
 * override changed): whatever fills an area exactly still does, front-cover elements move by the
 * change, spine elements stay on the spine, and elements spanning the whole cover grow with it.
 */
export function reconcileCover(doc: BookDocument): BookDocument {
  const cover = doc.cover;
  if (!cover) return doc;
  const now = coverFrame(doc);
  const then: CoverFrame = { ...now, ...cover.frame, spineMm: cover.spineMm };
  const moved = (['panelW', 'panelH', 'wrap', 'spineMm'] as const).some((k) => Math.abs(now[k] - then[k]) >= 0.01);
  if (!moved) return doc;
  const before = coverAreas(then);
  const after = coverAreas(now);
  const front = now.panelW + now.spineMm - (then.panelW + then.spineMm);
  const middle = now.panelW + now.spineMm / 2 - (then.panelW + then.spineMm / 2);
  return produce(doc, (draft) => {
    const c = draft.cover!;
    for (const el of c.elements as Draft<Element>[]) {
      // Something filling an area exactly goes on filling it.
      const filled = areaFilledBy(before, el);
      const area = filled && after.find((a) => a.id === filled.id);
      if (area) {
        Object.assign(el, { xMm: area.rect.x, yMm: area.rect.y, widthMm: area.rect.w, heightMm: area.rect.h });
        continue;
      }
      const cx = el.xMm + el.widthMm / 2;
      if (el.xMm < then.panelW && el.xMm + el.widthMm > then.panelW + then.spineMm) el.widthMm = Math.max(1, el.widthMm + front);
      else if (cx >= then.panelW + then.spineMm) el.xMm += front;
      else if (cx >= then.panelW) el.xMm += middle;
    }
    c.spineMm = now.spineMm;
    c.frame = { panelW: now.panelW, panelH: now.panelH, wrap: now.wrap };
  });
}
