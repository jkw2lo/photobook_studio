import { produce, type Draft } from 'immer';
import type { BookDocument, Cover, Element, ImageElement, PhotoArt, PhotoAsset, SurfacePattern } from './model';
import { aspectOf, dateRangeOf } from './curation';
import { makeImageElement, makeShapeElement, makeTextElement, textSizeFor } from './layout';
import { pageCountOf, printer } from './printers';
import { newId } from './random';
import { NO_GRADE } from './grade';
import { DEFAULT_ACCENT } from './styles';
import { fitInside } from './templates';
import { coverDims, coverGeometry } from './surface';
import { areaFilledBy, coverAreas, coverFrame, type CoverFrame } from './areas';
import { bookInks, newArt } from './art';
import { initials } from './pageAddons';
import { accentColor, fitText, mixColor, readableOn, styleFields } from './typography';
import { MM_PER_PT } from './units';

// Cover layouts. Coordinates: x = 0 at the back cover's left trim edge; back | spine | front.

export interface CoverTemplate {
  id: string;
  name: string;
  description: string;
  /** Designed over the whole case, back and spine included, like a coffee-table book. */
  group?: 'coffee';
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
  { id: 'cover-masthead', name: 'Magazine', description: 'A full photo with the title across the top like a masthead.' },
  { id: 'cover-feature', name: 'Feature', description: 'A full photo with the title set large in its lower corner.' },
  { id: 'cover-journal', name: 'Quarterly', description: 'The title over a framed photo, like an independent magazine.' },
  { id: 'cover-corner', name: 'Corner photo', description: 'The title top left, the photo running off the bottom corner.' },
  { id: 'cover-offset', name: 'Offset panel', description: 'The photo set over a panel of the accent colour.' },
  { id: 'cover-polaroid', name: 'One instant print', description: 'A single instant photo with the title written on it.' },
  { id: 'cover-yearbook', name: 'Yearbook', description: 'A grid of six photos over the title.' },
  { id: 'cover-film', name: 'Film strip', description: 'A strip of three frames across the front.' },
];

COVER_TEMPLATES.unshift(
  ...([
    ['swiss', 'Swiss', 'An enormous title over one block of colour and one of photo.'],
    ['tabloid', 'Tabloid', 'A front page: black bar, shouting headline, framed photo.'],
    ['riviera', 'Riviera', 'A striped awning around the book, over a photo on colour.'],
    ['cinema', 'Cinema', 'One widescreen photo around a black book, like a film poster.'],
    ['tokyo', 'Tokyo', 'A huge red sun, with the title standing beside it.'],
    ['xxl', 'XXL', 'A photo to every edge under the largest title there’s room for.'],
    ['modular', 'Modular', 'Bauhaus squares of photo, colour and circle.'],
    ['catalogue', 'Catalogue', 'A fine line, a light serif title and one photo, low in the corner.'],
    ['cloth', 'Cloth & plate', 'Bound in coloured cloth, with one photo set into the front.'],
    ['title', 'Monument', 'Nothing but the title, as large as it goes, on a solid colour.'],
    ['quarter', 'Quarter bound', 'A cloth spine wrapping onto a full photo, the title running up it.'],
    ['obi', 'Belly band', 'One photo around the whole book, with a paper band across it.'],
    ['screenprint', 'Screen print', 'Your photo in three flat inks around the whole book, under a huge title.'],
    ['cut', 'Cut paper', 'Your photo as a paper collage, over a bold title.'],
    ['halftone', 'Halftone', 'Your photo in giant dots on solid colour.'],
    ['lines', 'Engraved', 'Your photo drawn in swelling lines, like a banknote.'],
    ['lino', 'Linocut', 'Your photo as a two-colour block print, framed in cloth.'],
    ['field', 'Colour field', 'Only the colours of your photo, swept into an abstract.'],
    ['study', 'Colour study', 'A chart of colours taken from your photos.'],
    ['sliced', 'Sliced', 'Your photo cut into strips and shifted, with a band for the title.'],
    ['kaleido', 'Kaleidoscope', 'Your photo mirrored into a pattern, on black.'],
    ['monogram', 'Monogram', 'The first letter of the title, enormous.'],
  ] as const).map(([id, name, description]): CoverTemplate => ({ id: `ct-${id}`, name, description, group: 'coffee' })),
);

/** How many photos a cover can show on its front. */
const FRONT_PHOTOS: Record<string, number> = { 'ct-study': 6, 'cover-prints': 3, 'cover-mosaic': 4, 'cover-yearbook': 6, 'cover-film': 3 };

export interface CoverPhotos {
  front?: PhotoAsset | null;
  back?: PhotoAsset | null;
  /** Others to choose from, for covers that show several. */
  more?: PhotoAsset[];
}

/** Spine text only when the spine is wide enough and the printer allows it at this page count. */
export function spineTextAllowed(doc: BookDocument): boolean {
  const S = coverDims(doc).spine.mm;
  return S >= 6 && pageCountOf(doc) >= printer(doc.settings.printerId).spineTextMinPages;
}

const fitTitle = (doc: BookDocument, text: string, box: { w: number; h: number }, most: number) => fitText(doc.style.textStyles.title, text, box, most);

/** How dark designed covers shade a photo under white words. */
const COVER_SHADE = 0.5;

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
  photo: (i: number, box: Box, o?: { fit?: number | 'photo'; anchor?: [number, number]; rot?: number; mask?: string; border?: number; shadow?: boolean; shade?: 'top' | 'bottom' }) => Element;
  shape: (box: Box, fill: string, o?: { stroke?: string; strokeMm?: number; shape?: string; rot?: number; opacity?: number; fit?: number; shadow?: boolean }) => Element;
  /** Title and subtitle in one column. */
  words: (box: Box, o?: { align?: 'left' | 'center'; color?: string; most?: number; middle?: boolean; foot?: boolean }) => Element[];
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
        ...(o.shade || o.shadow ? { designed: true } : {}),
        ...(o.shade ? { adjust: { ...NO_GRADE, preset: 'custom', wash: { gradient: { from: '#000000', to: '#000000', angleDeg: o.shade === 'top' ? 180 : 0 }, blend: 'normal' as const, opacity: COVER_SHADE, clear: true } } } : {}),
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
      const gap = sub ? H * 0.028 : 0;
      const title = doc.title || 'Untitled';
      const fit = fitTitle(doc, title, { w: bx.w, h: bx.h - subH - gap }, (o.most ?? 1.6) * textSizeFor('title', doc));
      const top = o.foot ? bx.y + bx.h - fit.heightMm - subH - gap : o.middle ? bx.y + (bx.h - fit.heightMm - subH - gap) / 2 : bx.y;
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
  'cover-masthead': (p) => [p.photo(0, [0, 0, 1, 1], { shade: 'top' }), ...p.words([0.06, 0.06, 0.88, 0.3], { color: '#ffffff', most: 3 })],
  'cover-feature': (p) => [p.photo(0, [0, 0, 1, 1], { shade: 'bottom' }), ...p.words([0.08, 0.56, 0.84, 0.37], { align: 'left', color: '#ffffff', most: 2, foot: true })],
  'cover-journal': (p) => [...p.words([0.1, 0.08, 0.8, 0.2], { most: 2 }), p.photo(0, [0.18, 0.31, 0.64, 0.6], { fit: 0.82 })],
  'cover-corner': (p) => [...p.words([0.08, 0.08, 0.84, 0.26], { align: 'left', most: 2 }), p.photo(0, [0.3, 0.38, 0.7, 0.62])],
  'cover-offset': (p) => [p.shape([0, 0, 0.42, 0.62], p.accent), p.photo(0, [0.16, 0.12, 0.84, 0.5]), ...p.words([0.16, 0.68, 0.76, 0.24], { align: 'left', most: 1.8 })],
  'cover-polaroid': (p) => {
    const w = Math.min(0.68, 0.84 / (1.2 * p.ratio));
    const [x, y, pad] = [(1 - w) / 2, (1 - w * 1.2 * p.ratio) / 2, w * 0.06];
    const side = w - 2 * pad;
    const foot = y + (pad + side) * p.ratio;
    return [p.shape([x, y, w, w * 1.2 * p.ratio], '#fefdfb', { shadow: true }), p.photo(0, [x + pad, y + pad * p.ratio, side, side * p.ratio], { border: 0 }), ...p.words([x + pad, foot, side, y + w * 1.2 * p.ratio - foot], { color: '#2b2b2b', most: 0.8, middle: true })];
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

// ---- coffee-table covers -------------------------------------------------------------------------

/** What a coffee-table cover is bound in: the colour of the whole case, and its weave. */
export function coverGround(doc: Pick<BookDocument, 'style'>, templateId: string): Pick<Cover, 'background' | 'pattern'> {
  const accent = doc.style.accentColor ?? DEFAULT_ACCENT;
  // The darker of the book's ink and paper.
  const [ink, paper] = [doc.style.textColor, doc.style.background];
  const dark = readableOn(ink) === '#ffffff' ? ink : paper;
  const weave = (color: string): SurfacePattern => ({ id: 'grid', color, opacity: 0.07, sizeMm: 0.8 });
  switch (templateId) {
    case 'ct-cloth': case 'ct-lino': case 'ct-monogram': case 'ct-title':
      return { background: accent, pattern: weave(readableOn(accent)) };
    case 'ct-halftone': case 'ct-riviera': return { background: templateId === 'ct-riviera' ? accentColor(doc.style, 2) : accent };
    case 'ct-cinema': case 'ct-xxl': return { background: dark };
    case 'ct-modular': return { background: ink };
    case 'ct-kaleido': return { background: dark, pattern: weave('#ffffff') };
    default: return {};
  }
}

/** The colour behind the spine, for words on it. */
const spineGround = (doc: BookDocument, templateId: string, photos: CoverPhotos): string => {
  if (templateId === 'ct-quarter') return doc.style.accentColor ?? DEFAULT_ACCENT;
  if (['ct-obi', 'ct-field'].includes(templateId)) return photoColour(photos) ?? '#555555';
  if (templateId === 'ct-xxl') return photoColour(photos) ?? '#555555';
  if (templateId === 'ct-halftone') return doc.style.accentColor ?? DEFAULT_ACCENT;
  return coverGround(doc, templateId).background ?? doc.style.background;
};

const toHex = (c: number[]) => `#${c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;

/** The overall colour of the front photo. */
function photoColour(photos: CoverPhotos): string | undefined {
  const c = (photos.front ?? photos.back)?.analysis?.avgColor;
  return c && toHex(c);
}

/** Colours taken from some photos, from light to dark within each family of hues. */
function photoColours(photos: PhotoAsset[], n: number, fallback: string[]): string[] {
  const all = photos.flatMap((p) => {
    const g = p.analysis?.colorGrid ?? p.analysis?.avgColor ?? [];
    return Array.from({ length: Math.floor(g.length / 3) }, (_, i) => g.slice(i * 3, i * 3 + 3));
  });
  if (all.length < 4) return Array.from({ length: n }, (_, i) => fallback[i % fallback.length]);
  // Spread over what there is, from light to dark.
  const light = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const ranked = [...all].sort((a, b) => light(b) - light(a));
  return Array.from({ length: n }, (_, i) => toHex(ranked[Math.round((i * (ranked.length - 1)) / (n - 1))]));
}

/** Coffee-table covers: drawn with the same brush as the others, plus what reaches round the back. */
function coffeeCover(doc: BookDocument, templateId: string, photos: CoverPhotos): Element[] {
  const p = frontPainter(doc, templateId, photos);
  const { panelW: W, panelH: H, wrap, safe, spine } = coverDims(doc);
  const X = W + spine.mm;
  const inks = bookInks(doc.style);
  const [darkest, lightest] = [inks[0], inks[inks.length - 1]];
  const art = (id: string, over: Partial<PhotoArt> = {}) => ({ adjust: { ...NO_GRADE, preset: 'custom', art: { ...newArt(id, doc.style), ...over } }, designed: true });
  const photo = (i: number, box: Box, look: Partial<ImageElement> = {}, o: Parameters<FrontPainter['photo']>[2] = {}): Element => ({ ...(p.photo(i, box, { border: 0, ...o }) as ImageElement), ...look });
  /** A strip of the whole case, from one wrap to the other. */
  const around = (y: number, h: number) => {
    const y0 = y <= 0 ? -wrap : y * H;
    return { x: -wrap, y: y0, w: 2 * W + spine.mm + 2 * wrap, h: (y + h >= 1 ? H + wrap : (y + h) * H) - y0 };
  };
  const wrapPhoto = (y: number, h: number, look: Partial<ImageElement> = {}): Element => ({ ...makeImageElement(doc, photos.front ?? photos.back ?? null, around(y, h), 0, true), ...look });
  const wrapShape = (y: number, h: number, fill: string): Element => makeShapeElement(around(y, h), fill);
  const title = doc.title || 'Untitled';

  const st = doc.style;
  switch (templateId) {
    case 'ct-swiss':
      return [...p.words([0.06, 0.05, 0.88, 0.43], { align: 'left', most: 4 }), p.shape([0, 0.52, 0.5, 0.48], p.accent), photo(0, [0.5, 0.52, 0.5, 0.48])];
    case 'ct-tabloid':
      return [wrapShape(0, 0.1, p.ink), ...p.words([0.06, 0.13, 0.88, 0.42], { align: 'left', most: 5, foot: true }), photo(0, [0.06, 0.59, 0.88, 0.35], { borderMm: 2.2, borderColor: p.ink })];
    case 'ct-riviera': {
      const ground = accentColor(st, 2);
      const whole = around(0, 0.2);
      const n = 24;
      return [
        // Across the case's trim; the first and last stripes run on round the edges.
        ...Array.from({ length: n }, (_, i) => {
          const span = whole.w - 2 * wrap;
          const x0 = i === 0 ? whole.x : whole.x + wrap + (i * span) / n;
          const x1 = i === n - 1 ? whole.x + whole.w : whole.x + wrap + ((i + 1) * span) / n;
          return makeShapeElement({ x: x0, y: whole.y, w: x1 - x0, h: whole.h }, i % 2 ? p.paper : p.accent);
        }),
        photo(0, [0.14, 0.28, 0.72, 0.4]), ...p.words([0.08, 0.72, 0.84, 0.22], { color: readableOn(ground), most: 2 }),
      ];
    }
    case 'ct-cinema':
      return [wrapPhoto(0.2, 0.44), ...p.words([0.08, 0.7, 0.84, 0.22], { color: p.ink === coverGround(doc, templateId).background ? p.paper : p.ink, most: 2.2 })];
    case 'ct-tokyo': {
      // Washi with an indigo spine band, a small photo set high, the title down the right, and a seal.
      const len = 0.7 * H;
      const fit = fitTitle(doc, title, { w: len, h: 0.16 * W }, 1.5 * textSizeFor('title', doc));
      const t = makeTextElement(doc, 'title', title, { x: X + 0.84 * W - len / 2 - fit.heightMm / 2 + fit.heightMm / 2, y: 0.08 * H + len / 2 - fit.heightMm / 2, w: len, h: fit.heightMm }, { rotationDeg: 90, align: 'left' });
      const sealW = 0.1 * W;
      return [
        makeShapeElement({ x: W - 0.06 * W, y: -wrap, w: spine.mm + 0.12 * W, h: H + 2 * wrap }, accentColor(st, 2)),
        photo(0, [0.12, 0.12, 0.5, 0.42], {}, { fit: 'photo', anchor: [0, 0] }),
        { ...t, xMm: X + 0.84 * W - len / 2, fontSizePt: fit.pt, styleLinked: false },
        p.shape([0.79, 0.84, 0.1, 0.1 * p.ratio], p.accent, { shape: 'rounded' }),
        { ...makeTextElement(doc, 'label', initials(title), { x: X + 0.79 * W, y: 0.84 * H + sealW * 0.28, w: sealW, h: sealW * 0.5 }, { tone: 'onAccent', sizePt: textSizeFor('label', doc) * 1.6 }), lineHeight: 1 },
        ...(doc.subtitle ? [makeTextElement(doc, 'subtitle', doc.subtitle, { x: X + 0.12 * W, y: 0.6 * H, w: 0.5 * W, h: 0.05 * H }, { align: 'left' })] : []),
      ];
    }
    case 'ct-xxl':
      return [{ ...wrapPhoto(0, 1), ...({ designed: true, adjust: { ...NO_GRADE, preset: 'custom', wash: { gradient: { from: '#000000', to: '#000000', angleDeg: 0 }, blend: 'normal', opacity: 0.5, clear: true } } } as Partial<ImageElement>) } as Element, ...p.words([0.06, 0.3, 0.88, 0.65], { align: 'left', color: '#ffffff', most: 6, foot: true })];
    case 'ct-modular':
      return [
        photo(0, [0, 0, 0.75, 0.5]), p.shape([0.75, 0, 0.25, 0.25], accentColor(st, 3)), p.shape([0.775, 0.275, 0.2, 0.2], p.accent, { shape: 'circle', fit: 1 }),
        p.shape([0, 0.5, 0.25, 0.25], p.accent), p.shape([0, 0.75, 0.25, 0.25], accentColor(st, 2)), p.shape([0.025, 0.775, 0.2, 0.2], p.paper, { shape: 'circle', fit: 1 }),
        ...p.words([0.3, 0.56, 0.64, 0.38], { align: 'left', color: readableOn(p.ink), most: 2.2 }),
      ];
    case 'ct-catalogue':
      return [p.shape([0.08, 0.08, 0.84, 0.002], p.ink), ...p.words([0.08, 0.11, 0.84, 0.3], { align: 'left', most: 2.4 }), photo(0, [0.08, 0.44, 0.84, 0.48], {}, { fit: 'photo', anchor: [0, 1] })];
    case 'ct-cloth':
      return [photo(0, [0.25, 0.16, 0.5, 0.42], { photoShadow: { color: '#000000', opacity: 0.35, dxMm: 0, dyMm: 0.3, blurMm: 0.9 }, designed: true }, { fit: 'photo' }), ...p.words([0.12, 0.66, 0.76, 0.2], { color: p.onAccent, most: 1 })];
    case 'ct-title':
      // The subtitle goes to the foot, as far from the title as it can.
      return p.words([0.08, 0.07, 0.84, 0.8], { align: 'left', color: p.onAccent, most: 5 }).map((e, i) => (i ? { ...e, yMm: H * 0.93 - e.heightMm } : e));
    case 'ct-quarter': {
      const t = makeTextElement(doc, 'title', title, { x: X + 0.12 * W - 0.4 * H, y: H / 2 - 0.045 * H, w: 0.8 * H, h: 0.09 * H }, { rotationDeg: -90 });
      const fit = fitTitle(doc, title, { w: 0.8 * H, h: 0.12 * W }, 1.6 * textSizeFor('title', doc));
      return [
        photo(0, [0.24, 0, 0.76, 1]),
        makeShapeElement({ x: W * 0.76, y: -wrap, w: W * 0.24 + spine.mm + W * 0.24, h: H + 2 * wrap }, p.accent),
        { ...t, fontSizePt: fit.pt, heightMm: fit.heightMm, yMm: H / 2 - fit.heightMm / 2, color: p.onAccent, styleLinked: false },
      ];
    }
    case 'ct-obi':
      return [wrapPhoto(0, 1), wrapShape(0.66, 0.2, p.paper), ...p.words([0.08, 0.67, 0.84, 0.18], { align: 'left', most: 1.3, middle: true })];
    case 'ct-screenprint':
      return [wrapPhoto(0.36, 0.64, art('screenprint', { size: 45 })), ...p.words([0.07, 0.06, 0.86, 0.27], { align: 'left', most: 3.4, foot: true })];
    case 'ct-cut':
      return [photo(0, [0.14, 0, 0.86, 0.66], art('cutpaper', { size: 55, colors: 6 })), ...p.words([0.14, 0.71, 0.8, 0.22], { align: 'left', most: 2.4 })];
    case 'ct-halftone':
      return [wrapPhoto(0, 0.72, art('halftone', { size: 60, inks: [darkest === p.accent ? lightest : darkest, p.accent] })), ...p.words([0.07, 0.75, 0.86, 0.19], { align: 'left', color: p.onAccent, most: 2.6 })];
    case 'ct-lines':
      return [photo(0, [0, 0, 1, 0.68], art('lines', { size: 35, inks: [darkest, lightest] })), ...p.words([0.08, 0.73, 0.84, 0.2], { most: 2 })];
    case 'ct-lino':
      return [photo(0, [0.13, 0.1, 0.74, 0.58], art('stamp', { size: 45, inks: [darkest === p.accent ? '#141414' : darkest, lightest] })), ...p.words([0.13, 0.73, 0.74, 0.18], { align: 'left', color: p.onAccent, most: 1.7 })];
    case 'ct-field':
      return [wrapPhoto(0, 1, art('colorfield', { size: 90 })), ...p.words([0.14, 0.36, 0.72, 0.28], { color: readableOn(photoColour(photos) ?? '#555555'), most: 1.3, middle: true })];
    case 'ct-study': {
      const [cols, rows] = [5, 4];
      const g = 0.012;
      const m = 0.12;
      // Square, and clear of the title on a wide cover too.
      const h = Math.min(((1 - 2 * m - (cols - 1) * g) / cols) * p.ratio, 0.6 / rows - g * p.ratio);
      const w = h / p.ratio;
      const colours = photoColours(p.photos, cols * rows, [p.accent, mixColor(p.accent, p.paper, 0.35), mixColor(p.accent, p.paper, 0.65), mixColor(p.accent, p.ink, 0.4)]);
      const top = Math.max(0.09, 0.7 - rows * (h + g * p.ratio));
      return [...colours.map((c, i) => p.shape([m + (i % cols) * (w + g), top + Math.floor(i / cols) * (h + g * p.ratio), w, h], c)), ...p.words([m, 0.76, 1 - 2 * m, 0.17], { align: 'left', most: 1.4 })];
    }
    case 'ct-sliced':
      return [photo(0, [0, 0, 1, 1], art('sliced', { size: 55 })), p.shape([0, 0.68, 1, 0.18], p.paper), ...p.words([0.08, 0.685, 0.84, 0.17], { most: 1.6, middle: true })];
    case 'ct-kaleido':
      return [photo(0, [0.12, 0.1, 0.76, 0.6], art('kaleido', { size: 45 }), { fit: 1 }), ...p.words([0.12, 0.75, 0.76, 0.16], { color: readableOn(coverGround(doc, templateId).background!), most: 1.3 })];
    case 'ct-monogram': {
      const letter = [...title.trim()][0]?.toUpperCase() ?? 'A';
      const pt = Math.min(H * 0.82, W) / MM_PER_PT;
      const box = makeTextElement(doc, 'heading', letter, { x: X + safe, y: H * 0.42 - (pt * MM_PER_PT) / 2, w: W - 2 * safe, h: pt * MM_PER_PT }, { sizePt: pt });
      return [{ ...box, ...styleFields(doc.style, 'title', pt), lineHeight: 1, letterSpacingEm: 0, color: mixColor(p.accent, p.onAccent, 0.3), styleLinked: false }, ...p.words([0.1, 0.8, 0.8, 0.12], { color: p.onAccent, most: 0.8, middle: true })];
    }
  }
  return [];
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
  } else if (templateId.startsWith('ct-')) {
    els.push(...coffeeCover(doc, templateId, photos));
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
  if (templateId !== 'cover-wrap' && !templateId.startsWith('ct-')) {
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
    if (templateId.startsWith('ct-')) t.color = readableOn(spineGround(doc, templateId, photos));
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
  return { id: keepId ?? newId(), locked: false, spineMm, frame: { panelW, panelH, wrap }, layout: { spread: templateId }, ...coverGround(doc, templateId), elements: layoutCover(doc, templateId, photos) };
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
