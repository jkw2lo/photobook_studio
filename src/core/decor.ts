import type { BookDocument, Element, ImageElement, ShapeElement, Spread } from './model';
import { isPrintable, pageBleedRect, pageTrimRect, type PageSide } from './book';
import { NO_GRADE, gradeFromPreset } from './grade';
import { makeShapeElement, pageOfElement } from './layout';
import { DEFAULT_ACCENT } from './styles';
import { newId } from './random';
import { artEffect, newArt } from './art';
import { mixColor } from './typography';

// Page decorations: what makes a book template look like itself beyond its colours — tape on the
// corners of prints, photos cut to arches, colour blocks, sprocket holes. They go on drafted photo
// pages only (never on text pages, locked spreads or photos that run off the page), and everything
// they add or change is marked `decor`, so it can be taken off again cleanly.
//
// Kinds: tape · prints · arches · rounded · circles · ovals · keyline · corners · block · film · bw · pattern:<id> · art:<id>

/** What can be done to the photos themselves (one at a time). */
export const PHOTO_FINISHES = ['tape', 'prints', 'arches', 'rounded', 'circles', 'ovals', 'corners'];
/** What can be added to the pages (any of them together), besides a pattern. */
export const PAGE_EXTRAS = ['keyline', 'block', 'film', 'bw'];
export const DECOR_KINDS = [...PHOTO_FINISHES, ...PAGE_EXTRAS];

const accentOf = (doc: BookDocument) => doc.style.accentColor ?? DEFAULT_ACCENT;

/** Offset a point given relative to an element's centre by that element's rotation. */
function fromCentre(el: Element, dx: number, dy: number): { x: number; y: number } {
  const a = (el.rotationDeg * Math.PI) / 180;
  return {
    x: el.xMm + el.widthMm / 2 + dx * Math.cos(a) - dy * Math.sin(a),
    y: el.yMm + el.heightMm / 2 + dx * Math.sin(a) + dy * Math.cos(a),
  };
}

const shape = (rect: { x: number; y: number; w: number; h: number }, fill: string, extra: Partial<ShapeElement> = {}): ShapeElement => ({ ...makeShapeElement(rect, fill), decor: true, ...extra });

/** Photo pages only: text pages and the title page keep their own design. */
const isPhotoPage = (spread: Spread, side: PageSide) => {
  const l = spread.layout?.[side] ?? '';
  return !spread.layout?.spread && !l.startsWith('addon:') && l !== 'chapter-divider' && !l.startsWith('title-');
};

/** Take a spread's decorations off: added shapes go, photos get their frame and shape back. */
export function undecorateSpread(doc: BookDocument, spread: Spread): Spread {
  if (spread.locked || (!spread.decor && !spread.elements.some((e) => e.decor))) return spread;
  const cards = new Map(spread.elements.filter((e) => e.decor && e.type === 'shape' && e.groupId).map((e) => [e.groupId!, e as ShapeElement]));
  const elements = spread.elements
    .filter((e) => !(e.decor && e.type === 'shape'))
    .map((e): Element => {
      if (!e.decor || e.type !== 'image') return e;
      const { decor: _d, mask, groupId, ...kept } = e;
      // An effect a template put on goes with it.
      const { adjust: _a, designed: _s, ...plain } = kept;
      const rest = e.designed ? plain : kept;
      const card = groupId ? cards.get(groupId) : undefined;
      // A print's card is where the whole frame was.
      const frame = card?.shadow ? { xMm: card.xMm, yMm: card.yMm, widthMm: card.widthMm, heightMm: card.heightMm, rotationDeg: card.rotationDeg } : {};
      return { ...rest, ...frame, ...(mask && mask.kind !== 'shape' ? { mask } : {}), ...(groupId && !card ? { groupId } : {}), borderMm: doc.style.imageBorderMm };
    });
  const { decor, ...rest } = spread;
  const next: Spread = { ...rest, elements };
  if (decor?.includes('pattern')) delete next.pattern;
  if (decor?.includes('grade')) delete next.grade;
  return next;
}

function decorateSpread(doc: BookDocument, spread: Spread, index: number, kinds: string[]): Spread {
  if (spread.locked || !kinds.length) return spread;
  const n = doc.spreads.length;
  const s = doc.settings;
  const bg = doc.style.background;
  const accent = accentOf(doc);
  const inside = (e: ImageElement) => {
    const t = pageTrimRect(pageOfElement(e, doc), s);
    return e.xMm >= t.x && e.yMm >= t.y && e.xMm + e.widthMm <= t.x + t.w && e.yMm + e.heightMm <= t.y + t.h;
  };
  const cut = ['arches', 'rounded', 'circles', 'ovals'].find((k) => kinds.includes(k));
  const behind: ShapeElement[] = [];
  const around = new Map<string, { before?: ShapeElement; el: ImageElement; after?: ShapeElement }>();
  const decorated: ('pattern' | 'grade')[] = [];
  const next: Spread = { ...spread };
  let allInside = true;
  let photoPage = false;
  let anyPhoto = false;

  for (const side of ['left', 'right'] as const) {
    if (!isPrintable(index, side, n) || !isPhotoPage(spread, side)) {
      allInside = false;
      continue;
    }
    const all = spread.elements.filter((e): e is ImageElement => e.type === 'image' && pageOfElement(e, doc) === side);
    const photos = all.filter((e) => e.assetId && !e.locked && !e.mask && !e.groupId && e.fit === 'cover' && inside(e));
    const bleeds = all.some((e) => !inside(e));
    if (bleeds || !all.length) allInside = false;

    if (photos.length) photoPage = true;
    if (all.some((e) => e.assetId)) anyPhoto = true;

    for (const el of photos) {
      const short = Math.min(el.widthMm, el.heightMm);
      if (kinds.includes('prints') && photos.length <= 6 && short >= 28) {
        const pad = Math.max(1.8, short * 0.045);
        const foot = pad * 3.2;
        const c = fromCentre(el, 0, (pad - foot) / 2);
        const w = el.widthMm - 2 * pad;
        const h = el.heightMm - pad - foot;
        const groupId = newId();
        around.set(el.id, {
          before: shape({ x: el.xMm, y: el.yMm, w: el.widthMm, h: el.heightMm }, '#fdfcf8', { rotationDeg: el.rotationDeg, groupId, shadow: { color: '#000000', dxMm: 0.5, dyMm: 0.8, opacity: 0.2 } }),
          el: { ...el, decor: true, groupId, borderMm: 0, xMm: c.x - w / 2, yMm: c.y - h / 2, widthMm: w, heightMm: h },
        });
      } else if (kinds.includes('tape') && photos.length <= 4 && short >= 28) {
        const w = Math.min(34, Math.max(14, el.widthMm * 0.28));
        const h = w * 0.3;
        const p = fromCentre(el, 0, -el.heightMm / 2);
        const groupId = newId();
        around.set(el.id, {
          el: { ...el, decor: true, groupId },
          after: shape({ x: p.x - w / 2, y: p.y - h / 2, w, h }, mixColor(accent, bg, 0.45), { rotationDeg: el.rotationDeg + (around.size % 2 ? 3 : -3), opacity: 0.82, groupId }),
        });
      } else if (cut && photos.length <= (cut === 'arches' ? 3 : 6)) {
        const ratio = el.widthMm / el.heightMm;
        // Arches and cameos suit upright photos, and circles square ones; the rest keep their corners, softened for circles.
        const shape = cut === 'arches' ? (ratio <= 1 / 0.55 ? 'arch' : 'rounded') : cut === 'ovals' ? (ratio > 0.55 && ratio < 0.95 ? 'circle' : null) : cut === 'circles' && ratio > 0.9 && ratio < 1.1 ? 'circle' : 'rounded';
        if (shape) around.set(el.id, { el: { ...el, decor: true, borderMm: 0, mask: { kind: 'shape', shape } } });
      } else if (kinds.includes('corners') && photos.length <= 2 && !el.rotationDeg) {
        const m = 3;
        around.set(el.id, { el, after: shape({ x: el.xMm - m, y: el.yMm - m, w: el.widthMm + 2 * m, h: el.heightMm + 2 * m }, accent, { shape: 'corners-fine' }) });
      }
    }

    if (kinds.includes('keyline') && photos.length && !bleeds) {
      const t = pageTrimRect(side, s);
      const outer = s.safeMarginMm + 1.5;
      const inner = Math.max(outer, s.bindingZoneMm);
      behind.push(shape({ x: t.x + (side === 'left' ? outer : inner), y: outer, w: t.w - outer - inner, h: t.h - 2 * outer }, 'none', { strokeColor: mixColor(doc.style.textColor, bg, 0.5), strokeWidthMm: 0.3 }));
    }
    // A colour panel behind one page of the spread, alternating between a side and the foot of it.
    if (kinds.includes('block') && photos.length && photos.length <= 3 && !bleeds && (side === 'left') === (index % 2 === 0)) {
      const b = pageBleedRect(side, s);
      const foot = index % 4 >= 2;
      const rect = foot ? { x: b.x, y: b.y + b.h * 0.55, w: b.w, h: b.h * 0.45 } : { x: side === 'left' ? b.x : b.x + b.w * 0.5, y: b.y, w: b.w * 0.5, h: b.h };
      behind.push(shape(rect, mixColor(accent, bg, index % 3 === 0 ? 0.15 : 0.6)));
    }
  }

  if (kinds.includes('film') && allInside) {
    const b = s.bleedMm;
    const depth = Math.max(4, Math.min(8, doc.style.marginTopMm - 3, doc.style.marginBottomMm - 3));
    const strip = (y: number) => shape({ x: -b, y, w: s.trimWidthMm * 2 + 2 * b, h: depth + b }, mixColor(doc.style.textColor, bg, 0.75), { shape: 'film' });
    behind.push(strip(-b), strip(s.trimHeightMm - depth));
  }
  // Every third spread, its biggest photo becomes art, facing the others as they were.
  const art = kinds.find((k) => k.startsWith('art:'))?.slice(4);
  if (artEffect(art) && index % 3 === 1 && anyPhoto) {
    const free = spread.elements.filter((e): e is ImageElement => e.type === 'image' && !!e.assetId && !e.locked && !e.adjust);
    const big = free.reduce<ImageElement | undefined>((b, e) => (!b || e.widthMm * e.heightMm > b.widthMm * b.heightMm ? e : b), undefined);
    const el = big && (around.get(big.id)?.el ?? big);
    if (big && el) around.set(big.id, { ...around.get(big.id), el: { ...el, decor: true, designed: true, adjust: { ...NO_GRADE, preset: 'custom', art: newArt(art!, doc.style) } } });
  }
  const pattern = kinds.find((k) => k.startsWith('pattern:'));
  if (pattern && photoPage && !spread.pattern) {
    next.pattern = { id: pattern.slice(8), color: accent, opacity: 0.16, sizeMm: 8 };
    decorated.push('pattern');
  }
  if (kinds.includes('bw') && index % 3 === 2 && !spread.grade) {
    next.grade = gradeFromPreset('bw');
    decorated.push('grade');
  }

  next.elements = [
    ...behind,
    ...spread.elements.flatMap((e): Element[] => {
      const a = around.get(e.id);
      return a ? [...(a.before ? [a.before] : []), a.el, ...(a.after ? [a.after] : [])] : [e];
    }),
  ];
  if (decorated.length) next.decor = decorated;
  return next;
}

/** Decorate every drafted photo page (replacing any decoration already there); no kinds = take it all off. */
export function decorateBook(doc: BookDocument, kinds: string[]): BookDocument {
  return { ...doc, spreads: doc.spreads.map((s, i) => decorateSpread(doc, undecorateSpread(doc, s), i, kinds)) };
}

/** After a page is laid out again: put the book's decorations back on its spread. */
export function redecorateSpread(doc: BookDocument, index: number): BookDocument {
  const kinds = doc.templateOptions?.decor;
  if (!kinds?.length) return doc;
  return { ...doc, spreads: doc.spreads.map((s, i) => (i === index ? decorateSpread(doc, undecorateSpread(doc, s), i, kinds) : s)) };
}
