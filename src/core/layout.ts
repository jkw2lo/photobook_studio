import type { BookDocument, Element, ImageElement, PhotoAsset, Rect, ShapeElement, TextElement, TextRole, TextTone } from './model';
import { pageTrimRect, type PageSide } from './book';
import { aspectOf } from './curation';
import { defaultCrop, imagePlacement, innerBox } from './geometry';
import { newId, type Rng } from './random';
import type { StylePreset } from './styles';
import { COUNTED, fitInside, pageTemplatesFor, resolveTemplate, template, type LayoutTemplate, type ResolvedSlot } from './templates';
import { clamp, MM_PER_PT } from './units';
import { NO_GRADE } from './grade';
import { accentColor, fitText, roleSizePt, roleStyle, styleFields } from './typography';

// Turning (template + photos) into concrete page elements. Shared by the generator and by
// manual "apply layout" / "shuffle layout" commands so both produce identical results.

/** Point size for a role on this page (from the book's type styles). */
export function textSizeFor(role: TextRole, doc: Pick<BookDocument, 'settings' | 'style'>): number {
  return roleSizePt(doc, role);
}

export function makeTextElement(
  doc: Pick<BookDocument, 'settings' | 'style'>,
  role: TextRole,
  text: string,
  rect: { x: number; y: number; w: number; h: number },
  opts: { align?: 'left' | 'center' | 'right'; rotationDeg?: number; tone?: TextTone; sizePt?: number } = {},
): TextElement {
  return {
    id: newId(), type: 'text', text, role,
    xMm: rect.x, yMm: rect.y, widthMm: rect.w, heightMm: rect.h,
    rotationDeg: opts.rotationDeg ?? 0, locked: false,
    ...styleFields(doc.style, role, opts.sizePt ?? roleSizePt(doc, role), opts.tone),
    align: opts.align ?? 'center',
    styleLinked: true,
    ...(opts.tone ? { tone: opts.tone } : {}),
  };
}

/** A photo with see-through areas (a cutout or sticker). */
export const isCutout = (asset: PhotoAsset | null | undefined) => !!asset?.analysis?.transparent;

export function makeImageElement(
  doc: Pick<BookDocument, 'style'>,
  asset: PhotoAsset | null,
  rect: { x: number; y: number; w: number; h: number },
  rotationDeg = 0,
  fullBleed = false,
): ImageElement {
  return {
    id: newId(), type: 'image', assetId: asset?.id ?? null,
    xMm: rect.x, yMm: rect.y, widthMm: rect.w, heightMm: rect.h, rotationDeg, locked: false,
    // Cutouts (photos with transparency) are shown whole, never cropped, and never get a border —
    // it would print as a box around the shape.
    crop: defaultCrop(asset), fit: isCutout(asset) ? 'contain' : 'cover',
    // Bleed photos never get a border: it would print as a white frame at the trim edge.
    borderMm: fullBleed || isCutout(asset) ? 0 : doc.style.imageBorderMm,
    borderColor: doc.style.imageBorderColor,
  };
}

/** How opaque an element is drawn (0–1): every kind of element has an optional opacity. */
export function elementOpacity(el: Element): number {
  const o = el.type === 'shape' ? el.opacity : el.opacity ?? 1;
  return Math.max(0, Math.min(1, o));
}

export function makeShapeElement(rect: { x: number; y: number; w: number; h: number }, fill: string, opacity = 1): ShapeElement {
  return { id: newId(), type: 'shape', xMm: rect.x, yMm: rect.y, widthMm: rect.w, heightMm: rect.h, rotationDeg: 0, locked: false, fill, opacity };
}

/** DPI a photo would print at if it filled (cover) a slot of this size. */
export function coverDpi(slot: { w: number; h: number }, photo: Pick<PhotoAsset, 'widthPx' | 'heightPx'>): number {
  const mmPerPx = Math.max(slot.w / photo.widthPx, slot.h / photo.heightPx);
  return 25.4 / mmPerPx;
}

export interface SlotSize {
  w: number;
  h: number;
  /** The frame takes the photo's own shape, so a mismatch costs size rather than picture. */
  whole?: boolean;
}

/** A template slot as the photo-to-frame matching sees it. */
export const slotSize = (r: ResolvedSlot): SlotSize => ({ w: r.rect.w, h: r.rect.h, whole: r.slot.fit === 'photo' });

/** How badly a photo suits a frame. */
function placeCost(slot: SlotSize, photo: PhotoAsset, minDpi: number): number {
  let cost = Math.abs(Math.log(slot.w / slot.h / aspectOf(photo))) * (slot.whole ? 0.3 : 1);
  if (minDpi > 0) {
    const dpi = coverDpi(slot, photo);
    if (dpi < minDpi) cost += 0.6 + 1.5 * (1 - dpi / minDpi);
  }
  return cost;
}

/** Too many photos to try every order: start in reading order and swap pairs while that helps. */
function swapAssignment(slots: SlotSize[], photos: PhotoAsset[], minDpi: number): { cost: number; order: number[] } {
  const n = photos.length;
  const table = slots.slice(0, n).map((s) => photos.map((p) => placeCost(s, p, minDpi)));
  const order = photos.map((_, i) => i);
  for (let better = true, pass = 0; better && pass < 20; pass++) {
    better = false;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        if (table[i][order[j]] + table[j][order[i]] + 0.01 < table[i][order[i]] + table[j][order[j]]) {
          [order[i], order[j]] = [order[j], order[i]];
          better = true;
        }
      }
    }
  }
  return { cost: order.reduce((c, p, i) => c + table[i][p], 0) / Math.max(1, n), order };
}

/**
 * Best slot↔photo assignment. Cost per photo = |ln(slotAspect / photoAspect)| (how much gets cropped)
 * plus a penalty when the photo would print below `minDpi` in that slot, so low-resolution photos
 * gravitate to small frames. Returns the mean cost and the assignment (order[slot] = photo index).
 */
export function bestAssignment(slots: SlotSize[], photos: PhotoAsset[], minDpi = 0): { cost: number; order: number[] } {
  const n = photos.length;
  const idx = photos.map((_, i) => i);
  if (n > 5) return swapAssignment(slots, photos, minDpi);
  let best = { cost: Infinity, order: idx };
  const permute = (arr: number[], k: number) => {
    if (k === arr.length) {
      let cost = 0;
      let inversions = 0;
      for (let i = 0; i < n; i++) {
        cost += placeCost(slots[i], photos[arr[i]], minDpi);
        for (let j = i + 1; j < n; j++) if (arr[i] > arr[j]) inversions++;
      }
      // Tiny tie-breaker keeps chronological reading order when fit is equal.
      cost = cost / Math.max(1, n) + inversions * 0.002;
      if (cost < best.cost) best = { cost, order: [...arr] };
      return;
    }
    for (let i = k; i < arr.length; i++) {
      [arr[k], arr[i]] = [arr[i], arr[k]];
      permute(arr, k + 1);
      [arr[k], arr[i]] = [arr[i], arr[k]];
    }
  };
  permute(idx, 0);
  return best;
}

export interface CaptionSource {
  caption?: string;
  title?: string;
  subtitle?: string;
  heading?: string;
  /** A paragraph, and the small line above it. */
  body?: string;
  label?: string;
  /** Words for a layout's other places, by key. */
  slots?: Record<string, string>;
  /** Fill what is left with the layout's own suggestions, as placeholders. */
  placeholders?: boolean;
  /** Which of several suggestions to make. */
  nth?: number;
  /** For places that count through the book (plate numbers, months): how many there have been, by key. */
  counts?: Record<string, number>;
}

/** An instant print: a white card with the photo inset and, when it is big enough to write on, a caption on its foot. */
function instantPrint(doc: Pick<BookDocument, 'settings' | 'style'>, asset: PhotoAsset | null, r: Rect, text: CaptionSource): Element[] {
  const groupId = newId();
  const pad = r.w * 0.06;
  const side = r.w - 2 * pad;
  const foot = { x: r.x + pad, y: r.y + pad + side, w: side, h: r.h - pad - side };
  const out: Element[] = [
    { ...makeShapeElement(r, '#fefdfb'), groupId, layoutPart: true, shadow: { color: '#000000', dxMm: 0.4, dyMm: 0.9, opacity: 0.16 } },
    { ...makeImageElement(doc, asset, { x: r.x + pad, y: r.y + pad, w: side, h: side }), borderMm: 0, groupId },
  ];
  const words = text.caption ?? (text.placeholders ? 'Where, when' : undefined);
  if (words && r.w >= 48) {
    const pt = Math.min(roleSizePt(doc, 'caption') * 1.5, (foot.h * 0.5) / MM_PER_PT);
    const h = pt * MM_PER_PT * 1.3;
    out.push({ ...makeTextElement({ ...doc, style: { ...doc.style, textColor: '#2b2b2b', background: '#fefdfb' } }, 'caption', words, { x: foot.x, y: foot.y + (foot.h - h) / 2, w: foot.w, h }, { sizePt: pt }), color: '#2b2b2b', slot: 'caption', groupId, ...(text.caption ? {} : { placeholder: true }) });
  }
  return out;
}

/** Build the elements of one page from a template. */
export function layoutPage(
  doc: Pick<BookDocument, 'settings' | 'style'>,
  t: LayoutTemplate,
  side: PageSide | 'spread',
  photos: PhotoAsset[],
  text: CaptionSource,
): Element[] {
  const resolved = resolveTemplate(t, side, doc.settings, doc.style);
  const imageSlots = resolved.filter((r) => r.slot.kind === 'image');
  const { order } = bestAssignment(imageSlots.map(slotSize), photos.slice(0, imageSlots.length), minDpiFor(doc));
  const elements: Element[] = [];
  let imageIndex = 0;
  for (const r of resolved) {
    if (r.slot.kind === 'image') {
      const asset = photos[order[imageIndex]] ?? null;
      imageIndex++;
      // Frames that take the photo's own shape (long panoramas and slivers are reined in a little).
      const rect = r.slot.fit === 'photo' ? fitInside(r.rect, clamp(asset ? aspectOf(asset) : 1.25, 0.66, 1.9), r.anchor) : r.rect;
      if (r.slot.card) {
        elements.push(...instantPrint(doc, asset, rect, text));
        continue;
      }
      const el = makeImageElement(doc, asset, rect, r.rotationDeg, r.slot.box === 'bleed' || !!r.slot.to?.length);
      const shaded = r.slot.shade && (text.placeholders || text.slots?.headline);
      elements.push({
        ...el, ...(r.slot.inkMm && !isCutout(asset) ? { borderMm: r.slot.inkMm, borderColor: doc.style.textColor } : {}),
        ...(r.slot.mask ? { mask: { kind: 'shape' as const, shape: r.slot.mask }, borderMm: 0 } : {}),
        ...(r.slot.look === 'bw' ? { designed: true, adjust: { ...NO_GRADE, preset: 'custom', mono: 'bw' as const, contrast: 45, brightness: -6, fade: 4 } } : {}),
        ...(shaded ? { designed: true, adjust: { ...NO_GRADE, preset: 'custom', wash: { gradient: { from: '#000000', to: '#000000', angleDeg: r.slot.shade === 'top' ? 180 : 0 }, blend: 'normal' as const, opacity: 0.55, clear: true } } } : {}),
      });
    } else if (r.slot.kind === 'panel') {
      const accent = r.slot.fill === 'accent2' ? accentColor(doc.style, 2) : r.slot.fill === 'accent3' ? accentColor(doc.style, 3) : r.slot.fill === 'ink' ? doc.style.textColor : r.slot.fill === 'paper' ? doc.style.background : accentColor(doc.style);
      const line = r.slot.fill === 'outline';
      elements.push({
        ...makeShapeElement(r.rect, line ? 'none' : accent, r.slot.fill === 'soft' ? 0.4 : 1), layoutPart: true,
        ...(line ? { strokeColor: accent, strokeWidthMm: 0.35 } : {}), ...(r.slot.shape ? { shape: r.slot.shape } : {}),
      });
    } else {
      const role = r.slot.role ?? 'body';
      if (r.slot.fixed || r.slot.auto) {
        const sizePt = Math.round(roleSizePt(doc, role) * (r.slot.size ?? 1) * 2) / 2;
        elements.push({ ...makeTextElement(doc, role, r.slot.fixed ?? '·', r.rect, { align: r.slot.align, rotationDeg: r.rotationDeg, tone: r.slot.tone, sizePt }), lineHeight: 1, ...(r.slot.auto ? { auto: r.slot.auto } : {}) });
        continue;
      }
      const typed = r.slot.key ? text.slots?.[r.slot.key] : undefined;
      const own = r.slot.key && r.slot.key !== 'caption' ? undefined : role === 'caption' ? text.caption : role === 'title' ? text.title : role === 'heading' ? text.heading : role === 'body' ? text.body : role === 'label' ? text.label : text.subtitle;
      const prompts = text.placeholders && r.slot.prompt ? [r.slot.prompt].flat() : [];
      // Numbers that count through the book (01, Fig. 3, Plate II) are part of the design, not words to write: they print.
      const suggested = !typed && !own && prompts.length > 0 && !(r.slot.key && COUNTED.includes(r.slot.key));
      const value = typed ?? own ?? prompts[((r.slot.key ? text.counts?.[r.slot.key] : undefined) ?? text.nth ?? 0) % Math.max(1, prompts.length)];
      if (!value) continue; // nothing to say, nothing suggested: leave the space
      const base = roleSizePt(doc, role) * (r.slot.size ?? 1);
      const st = roleStyle(doc.style, role);
      // Stacked letters: each line's a column, so it's their number and height that has to fit.
      const fitted = r.slot.vertical ? { pt: Math.min(base, r.rect.h / Math.max(...value.split('\n').map((l) => [...l].length)) / (MM_PER_PT * st.lineHeight)), heightMm: r.rect.h } : r.slot.size && role !== 'caption' && role !== 'body' ? fitText(st, value, r.rect, base) : null;
      const sizePt = fitted ? Math.round(fitted.pt * 2) / 2 : Math.round(base * 2) / 2;
      const rect = r.slot.foot && fitted ? { ...r.rect, y: r.rect.y + r.rect.h - fitted.heightMm, h: fitted.heightMm } : r.rect;
      elements.push({
        ...makeTextElement(doc, role, value, rect, { align: r.slot.align, rotationDeg: r.rotationDeg, tone: r.slot.tone, sizePt }),
        ...(r.slot.key || r.slot.prompt ? { slot: r.slot.key ?? role } : {}), ...(suggested ? { placeholder: true } : {}), ...(r.slot.italic ? { italic: true } : {}), ...(r.slot.vertical ? { vertical: true } : {}),
      });
    }
  }
  return elements;
}

/**
 * Choose the best template for a page holding `photos`.
 * Weighs style preference, aspect-ratio fit, and avoids repeating the previous or facing page.
 */
export function chooseTemplate(
  preset: StylePreset,
  photos: PhotoAsset[],
  avoid: string[],
  rng: Rng,
  doc: Pick<BookDocument, 'settings' | 'style'>,
  side: PageSide,
  /** 0.5 = mild randomness (the default "best" draft); larger values explore more for variations. */
  explore = 0.5,
): LayoutTemplate {
  let candidates = pageTemplatesFor(photos.length).filter((t) => (preset.templateWeights[t.id] ?? 0) > 0);
  // Layouts with a paragraph are only used when asked for: there may be no words for it.
  if (!candidates.length) candidates = pageTemplatesFor(photos.length).filter((t) => !t.slots.some((s) => s.role === 'body' || s.kind === 'panel'));
  if (!candidates.length) throw new Error(`No template holds ${photos.length} photos`);
  let best = candidates[0];
  let bestScore = -Infinity;
  for (const t of candidates) {
    const weight = preset.templateWeights[t.id] ?? 0.1;
    const slots = resolveTemplate(t, side, doc.settings, doc.style).filter((r) => r.slot.kind === 'image');
    const { cost } = bestAssignment(slots.map(slotSize), photos, minDpiFor(doc));
    const fit = Math.exp(-2.2 * cost);
    const repeat = avoid.includes(t.id) ? 0.3 : 1;
    const score = weight * fit * repeat * (1 - explore / 2 + explore * rng());
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best;
}

/**
 * For an image spanning the spine, shift the crop so the photo's saliency point does not land
 * inside the binding zone (where it would disappear into the fold). If panning alone has no room
 * (photo barely wider than the spread), zoom in slightly — up to 1.35× — to create room.
 */
export function keepSubjectOutOfGutter(el: ImageElement, asset: PhotoAsset, doc: Pick<BookDocument, 'settings'>): ImageElement {
  return placeSubjectOffSpine(el, asset, doc).el;
}

export function placeSubjectOffSpine(el: ImageElement, asset: PhotoAsset, doc: Pick<BookDocument, 'settings'>): { el: ImageElement; ok: boolean } {
  const spine = doc.settings.trimWidthMm;
  if (!(el.xMm < spine && el.xMm + el.widthMm > spine)) return { el, ok: true };
  const box = innerBox(el);
  const img = { w: asset.widthPx, h: asset.heightPx };
  const sal = asset.analysis?.saliencyX ?? 0.5;
  const salXFor = (crop: ImageElement['crop']) => {
    const p = imagePlacement(box, img, crop, el.fit);
    return { x: el.xMm + box.x + p.x + sal * p.w, p };
  };
  const band = doc.settings.bindingZoneMm * 1.5;
  const start = salXFor(el.crop);
  if (Math.abs(start.x - spine) >= band) return { el, ok: true };
  const toLeft = start.x < spine; // move the subject to the side it is already on
  for (let zoom = Math.max(1, el.crop.zoom); zoom <= 1.351; zoom += 0.05) {
    const cur = salXFor({ ...el.crop, zoom });
    const targetX = toLeft ? spine - band : spine + band;
    const cx = clamp(el.crop.cx - (targetX - cur.x) / cur.p.w, 0, 1);
    const crop = { ...el.crop, cx, zoom: Math.round(zoom * 100) / 100 };
    if (Math.abs(salXFor(crop).x - spine) >= doc.settings.bindingZoneMm) return { el: { ...el, crop }, ok: true };
  }
  return { el, ok: false };
}

export const minDpiFor = (doc: Pick<BookDocument, 'settings'>) => doc.settings?.minDpiWarning ?? 200;

export function templateOrThrow(id: string): LayoutTemplate {
  const t = template(id);
  if (!t) throw new Error(`Unknown template ${id}`);
  return t;
}

export function pageOfElement(el: Element, doc: Pick<BookDocument, 'settings'>): PageSide {
  const cx = el.xMm + el.widthMm / 2;
  return cx < pageTrimRect('right', doc.settings).x ? 'left' : 'right';
}
