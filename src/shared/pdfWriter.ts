import PDFDocument from 'pdfkit';
import { PDFDocument as PdfLibDocument, PDFName, PDFArray, PDFNumber } from 'pdf-lib';
import {
  COVER_INDEX, archGeometry, displayText, textLayers, gradeHex, gradeSurfaceColours, pageGrades, patternPath, type SurfacePattern, calendarLayout, calendarMark, elementOpacity, mapPath, backgroundFrame, coverGeometry, geometryFor, gradeChainKey, gradientLine, gradientStops, innerBox, maskPath, pointOnArch, shapePath, posterGeometry, elementBounds, fontFilePath, intersects, mmToPt, nearestWeight,
  pageNumberRect, preflight, printablePages, roleStyle, type BleedMode, type BookDocument, type Element, type ImageElement,
  type CalendarElement, type ColorGrade, type PhotoAsset, type Gradient, type PreflightIssue, type Rect, type ShapeElement, type Spread, type TextElement,
} from '../core';

// Print export. Geometry comes from core (same functions the editor preview uses); this module only
// translates millimetres to points and pixels. Every export is re-opened and verified afterwards.
//
// Shared by the local server (src/server/pdf.ts: sharp + files) and the web version (a worker:
// canvas + memory). Each side supplies a `PdfEnv`: how to read font files, how to make a frame's
// photo at the printed resolution (and, where it can, a photo's soft shadow), and where the bytes go.
// Imports nothing from Node: `pdfkit` resolves to its Node build on the server and its browser build
// in the web bundle.

/** How photos are embedded. 'best' (the default): up to 300 DPI, near-lossless; 'good': 220 DPI;
 * 'share': 150 DPI and stronger compression — a small file for sending, still fine on screen. */
export type ExportQuality = 'share' | 'good' | 'best';
const QUALITY: Record<ExportQuality, { dpi: number; jpeg: number; subsampling: '4:4:4' | '4:2:0' }> = {
  share: { dpi: 150, jpeg: 74, subsampling: '4:2:0' },
  good: { dpi: 220, jpeg: 86, subsampling: '4:2:0' },
  best: { dpi: 300, jpeg: 95, subsampling: '4:4:4' },
};

export interface ExportOptions {
  /** Overrides the book's printer setting. 'all': bleed on all four sides; 'outer': none at the spine. */
  bleedMode?: BleedMode;
  /** Photo resolution and compression (default 'best'). */
  quality?: ExportQuality;
}

export interface ExportVerification {
  ok: boolean;
  pageCount: number;
  expectedPageCount: number;
  pageSizeMm: { width: number; height: number };
  trimSizeMm: { width: number; height: number };
  problems: string[];
}

/** What a render produced, before verification (the caller re-opens the bytes it stored). */
export interface Rendered {
  bytes: number;
  specs: PageSpec[];
  textOverflow: PreflightIssue[];
}

export interface RenderedBook extends Rendered {
  issues: PreflightIssue[];
  durationMs: number;
  bleedMode: BleedMode;
}

/** How a photo is encoded: JPEG quality and chroma subsampling, from the export's quality preset. */
export interface PhotoEncoding {
  jpeg: number;
  subsampling: '4:4:4' | '4:2:0';
}

export interface PdfEnv<A extends { asset: PhotoAsset }> {
  /** Bytes of a bundled font file (a path from core's fontFilePath). */
  font(file: string): Promise<Uint8Array>;
  /**
   * A frame's photo, ready to place: JPEG, or PNG when parts of it are see-through (a PDF soft mask).
   * `pxPerMm` is the target resolution (never upsample); `chain` the grades to apply, in order.
   * `dest` is where it goes in the frame's inner box (mm). Null when there is nothing to draw.
   */
  photo(el: ImageElement, entry: A, pxPerMm: number, chain: (ColorGrade | undefined)[], enc: PhotoEncoding): Promise<{ bytes: Uint8Array; dest: Rect } | null>;
  /**
   * A photo's soft shadow as a PNG (PDF has no blur), and where it goes in the frame's own
   * coordinates (mm, may extend beyond the frame). Optional: without it, shadows are left out.
   */
  photoShadow?(el: ImageElement, entry: A | undefined): Promise<{ bytes: Uint8Array; rect: Rect } | null>;
  /** Most images kept for reuse within one file (default: all). */
  imageCacheLimit?: number;
}

/** Where a PDF's bytes go. `close` resolves with the byte count once everything is written. */
export interface PdfOutput {
  write(chunk: Uint8Array): void;
  close(): Promise<number>;
}

/** Expected box geometry of one PDF page, in mm, for verification. */
export interface PageSpec {
  pageW: number;
  pageH: number;
  trim: Rect;
}

class PdfWriter<A extends { asset: PhotoAsset }> {
  readonly pdf: PDFKit.PDFDocument;
  private readonly done: Promise<void>;
  private readonly fonts = new Set<string>();
  private readonly imageCache = new Map<string, { buf: Uint8Array; dest: Rect }>();
  readonly overflow: { elementId: string; label: string; spreadIndex: number }[] = [];
  /** Opacity of the element being drawn. */
  private alpha = 1;
  /** Grade of the page / spread / cover being drawn (between each photo's own and the document's). */
  private surfaceGrade?: ColorGrade;
  /** The grades that colour the whole page being drawn — the only ones its background photo takes. */
  private wholePage: ColorGrade[] = [];

  private readonly q: (typeof QUALITY)[ExportQuality];

  constructor(title: string, private readonly assets: Map<string, A>, private readonly env: PdfEnv<A>, private readonly out: PdfOutput, private readonly grade?: ColorGrade, quality: ExportQuality = 'best') {
    this.q = QUALITY[quality];
    this.pdf = new PDFDocument({ autoFirstPage: false, compress: true, info: { Title: title, Creator: 'Photobook Studio', Producer: 'Photobook Studio (PDFKit)' } });
    this.done = new Promise((res, rej) => {
      this.pdf.on('data', (chunk: Uint8Array) => out.write(chunk));
      this.pdf.on('end', () => res());
      this.pdf.on('error', rej);
    });
  }

  async useFont(family: string, weight: number, italic = false) {
    const w = nearestWeight(family, weight);
    const file = fontFilePath(family, w, italic);
    const name = `${family}-${w}${file.includes('-italic.') ? '-italic' : ''}`;
    if (!this.fonts.has(name)) {
      this.pdf.registerFont(name, (await this.env.font(file)) as Buffer);
      this.fonts.add(name);
    }
    this.pdf.font(name);
  }

  /** Start a page whose top-left corner is at (originX, originY) in surface coordinates. */
  page(spec: PageSpec, background: string) {
    const { pdf } = this;
    pdf.addPage({ size: [mmToPt(spec.pageW), mmToPt(spec.pageH)], margin: 0 });
    // PDF boxes use a bottom-left origin.
    const H = mmToPt(spec.pageH);
    const t = spec.trim;
    const page = pdf.page as unknown as { dictionary: { data: Record<string, number[]> } };
    page.dictionary.data.TrimBox = [mmToPt(t.x), H - mmToPt(t.y + t.h), mmToPt(t.x + t.w), H - mmToPt(t.y)].map(r3);
    page.dictionary.data.BleedBox = [0, 0, mmToPt(spec.pageW), H].map(r3);
    pdf.rect(0, 0, mmToPt(spec.pageW), H).fill(background);
  }

  /**
   * A whole surface in `area`: its background photo, then its pattern, then its elements (so the
   * pattern accents the background and never covers the photos or type).
   */
  async surface(surface: Spread, g: { width: number; height: number; bleed: number }, area: Rect, spreadIndex: number, label: string) {
    const bg = backgroundFrame(surface, g);
    if (bg) await this.elements([bg], area, spreadIndex, label, surface.grade);
    if (surface.pattern) this.pattern(surface.pattern, { x: -g.bleed, y: -g.bleed, w: g.width + 2 * g.bleed, h: g.height + 2 * g.bleed }, area);
    await this.elements(surface.elements, area, spreadIndex, label, surface.grade);
  }

  /** A background pattern: core's path (surface-local mm), filled with its colour or gradient. */
  private pattern(p: SurfacePattern, s: Rect, area: Rect) {
    const { pdf } = this;
    const d = mapPath(patternPath(p, s, area), (x, y) => [mmToPt(x), mmToPt(y)]);
    if (!d) return;
    pdf.save();
    pdf.translate(mmToPt(s.x - area.x), mmToPt(s.y - area.y));
    pdf.fillOpacity(p.opacity);
    pdf.path(d).fill(p.gradient ? this.gradient(p.gradient, mmToPt(s.w), mmToPt(s.h)) : p.color, 'non-zero');
    pdf.restore();
  }

  /** Draw the elements of a surface that touch `area` (surface coordinates), offset by its origin. */
  async elements(elements: Element[], area: Rect, spreadIndex: number, label: string, surfaceGrade?: ColorGrade) {
    const { pdf } = this;
    this.surfaceGrade = surfaceGrade;
    this.wholePage = pageGrades([surfaceGrade, this.grade]);
    for (const el of elements) {
      if (!intersects(elementBounds(el), area)) continue;
      // Words the layout suggested, not yet typed over.
      if (el.type === 'text' && el.placeholder) continue;
      pdf.save();
      // Element frame: translate to its centre, rotate, then work in element-local mm (top-left origin).
      pdf.translate(mmToPt(el.xMm + el.widthMm / 2 - area.x), mmToPt(el.yMm + el.heightMm / 2 - area.y));
      if (el.rotationDeg) pdf.rotate(el.rotationDeg);
      pdf.translate(-mmToPt(el.widthMm / 2), -mmToPt(el.heightMm / 2));
      // Element opacity: the base alpha for everything drawn below; parts with their own alpha
      // (text backgrounds, shadows, calendar marks) multiply it in.
      this.alpha = elementOpacity(el);
      if (el.type !== 'shape' && this.alpha < 1) pdf.opacity(this.alpha);
      if (el.type === 'image') await this.image(el);
      else if (el.type === 'shape') this.shape(el);
      else if (el.type === 'calendar') await this.calendar(el);
      else if ((await this.text(el)) && !this.overflow.some((o) => o.elementId === el.id)) {
        this.overflow.push({ elementId: el.id, label, spreadIndex });
      }
      pdf.restore();
    }
  }

  /** A gradient fill across a w × h box (points) at (x, y), as CSS draws it. */
  private gradient(g: Gradient, w: number, h: number, x = 0, y = 0) {
    const l = gradientLine(g.angleDeg, w, h);
    const fill = g.radial
      // A circle stretched to the ellipse through the box's corners.
      ? (this.pdf.radialGradient(0, 0, 0, 0, 0, 1) as unknown as PDFKit.PDFGradient & { setTransform(...m: number[]): PDFKit.PDFGradient }).setTransform(w * Math.SQRT1_2, 0, 0, h * Math.SQRT1_2, x + w / 2, y + h / 2)
      : this.pdf.linearGradient(x + l.x1, y + l.y1, x + l.x2, y + l.y2);
    for (const s of gradientStops(g)) fill.stop(s.at, s.color);
    return fill;
  }

  /** Same layout and marks as the editor; text baseline at centre + 0.35 × size, as there. */
  private async calendar(el: CalendarElement) {
    const { pdf } = this;
    const lay = calendarLayout(el);
    await this.useFont(el.fontFamily, el.fontWeight);
    const ascent = (pdf as unknown as { _font: { ascender: number } })._font.ascender / 1000;
    for (const c of lay.cells) {
      const cx = mmToPt(c.x + c.w / 2);
      const cy = mmToPt(c.y + c.h / 2);
      const sizeMm = c.kind === 'title' ? lay.titleMm : c.kind === 'weekday' ? lay.weekdayMm : lay.dayMm;
      const size = mmToPt(c.text.length > 3 && c.kind === 'day' ? sizeMm * 0.72 : sizeMm);
      const alpha = (c.faint ? 0.32 : c.kind === 'weekday' ? 0.6 : 1) * this.alpha;
      pdf.save();
      const mark = c.marked ? calendarMark(el.markStyle, c, lay.dayMm) : null;
      if (mark) {
        const d = mapPath(mark.d, (x, y) => [mmToPt(x), mmToPt(y)]);
        const a = alpha * (mark.opacity ?? 1);
        if (mark.fill) pdf.fillOpacity(a).path(d).fill(el.accent);
        else pdf.strokeOpacity(a).lineWidth(mmToPt(mark.strokeMm ?? 0.3)).lineCap('round').path(d).stroke(el.accent);
      }
      pdf.fillColor(mark?.knockout ? '#ffffff' : el.color).fillOpacity(alpha).fontSize(size);
      const w = mmToPt(c.w);
      pdf.text(c.text, cx - w / 2, cy + mmToPt(sizeMm) * 0.35 - ascent * size, { width: w, align: 'center', lineBreak: false });
      pdf.restore();
    }
  }

  private shape(el: ShapeElement) {
    const { pdf } = this;
    const w = mmToPt(el.widthMm);
    const h = mmToPt(el.heightMm);
    const p = shapePath(el, w, h);
    const rule = p.evenOdd ? 'even-odd' : 'non-zero';
    const d = p.d;
    // Sticker effects behind the shape (core's textLayers, as for text and in the editor).
    for (const layer of textLayers(el)) {
      pdf.save();
      pdf.translate(mmToPt(layer.dxMm), mmToPt(layer.dyMm));
      const a = layer.opacity * el.opacity;
      pdf.lineJoin('round');
      if (layer.blurMm > 0) {
        for (const k of [1, 0.75, 0.5, 0.3]) pdf.path(d).lineWidth(mmToPt(Math.max(0.05, layer.strokeMm * k))).strokeOpacity(a * 0.22).stroke(layer.color);
      } else {
        if (layer.strokeMm > 0) pdf.path(d).lineWidth(mmToPt(layer.strokeMm)).strokeOpacity(a).stroke(layer.color);
        pdf.path(d).fillOpacity(a).fill(layer.color, rule);
      }
      pdf.restore();
    }
    pdf.fillOpacity(el.opacity).strokeOpacity(el.opacity);
    if (el.gradient || el.fill !== 'none') pdf.path(d).fill(el.gradient ? this.gradient(el.gradient, w, h) : el.fill, rule);
    if (el.strokeWidthMm) pdf.path(d).lineWidth(mmToPt(el.strokeWidthMm)).lineJoin('round').stroke(el.strokeColor ?? '#000000');
  }

  private async image(el: ImageElement) {
    const { pdf } = this;
    await this.photoShadow(el);
    // Cut to a shape or to text: clip to the outline; borders don't apply.
    if (el.mask) {
      const m = maskPath(el.mask, mmToPt(el.widthMm), mmToPt(el.heightMm));
      pdf.path(m.d).clip(m.evenOdd ? 'even-odd' : 'non-zero');
      el = { ...el, borderMm: 0 };
    }
    if (el.borderMm > 0) pdf.rect(0, 0, mmToPt(el.widthMm), mmToPt(el.heightMm)).fill(el.borderColor);
    const entry = el.assetId ? this.assets.get(el.assetId) : undefined;
    if (!entry) return; // empty frame or missing photo: preflight reports it; nothing is printed
    const made = await this.photo(el, entry);
    if (!made) return;
    const { x, y } = innerBox(el);
    pdf.image(made.buf as Buffer, mmToPt(x + made.dest.x), mmToPt(y + made.dest.y), { width: mmToPt(made.dest.w), height: mmToPt(made.dest.h) });
  }

  /** A frame's photo, ready to place: a JPEG, or a PNG when parts of it are see-through (a PDF soft
   * mask, so whatever is behind it shows). Never upsampled; downsampled to the quality's DPI. */
  private async photo(el: ImageElement, entry: A): Promise<{ buf: Uint8Array; dest: Rect } | null> {
    // The photo's own adjustment, the page's grade, then the document's — as in the editor.
    const chain = el.id.endsWith(':bg') ? [el.adjust, ...this.wholePage] : [el.adjust, this.surfaceGrade, this.grade];
    const key = JSON.stringify([entry.asset.id, el.widthMm, el.heightMm, el.borderMm, el.crop, el.fit, el.flipX, el.flipY, el.turn, el.tiltDeg, el.softEdge, el.mask, gradeChainKey(chain)]);
    const cached = this.imageCache.get(key);
    if (cached) return cached;
    const made = await this.env.photo(el, entry, this.q.dpi / 25.4, chain, { jpeg: this.q.jpeg, subsampling: this.q.subsampling });
    if (!made) return null;
    const out = { buf: made.bytes, dest: made.dest };
    const limit = this.env.imageCacheLimit ?? Infinity;
    if (limit > 0) {
      if (this.imageCache.size >= limit) this.imageCache.delete(this.imageCache.keys().next().value!);
      this.imageCache.set(key, out);
    }
    return out;
  }

  /** A photo's soft shadow, from the environment (PDF has no blur). Left out where it can't make one. */
  private async photoShadow(el: ImageElement) {
    const s = el.photoShadow;
    if (!s || s.opacity <= 0 || !this.env.photoShadow) return;
    const made = await this.env.photoShadow(el, el.assetId ? this.assets.get(el.assetId) : undefined);
    if (!made) return;
    this.pdf.image(made.bytes as Buffer, mmToPt(made.rect.x), mmToPt(made.rect.y), { width: mmToPt(made.rect.w), height: mmToPt(made.rect.h) });
  }

  /** Returns true if the text overflows its box. */
  private async text(el: TextElement): Promise<boolean> {
    const { pdf } = this;
    const W = mmToPt(el.widthMm);
    const H = mmToPt(el.heightMm);
    // Fill behind the text: the whole box (rounded if asked), like the editor's CSS background.
    if (el.backgroundColor) {
      pdf.save();
      const r = mmToPt(el.backgroundRadiusMm ?? 0);
      (r > 0 ? pdf.roundedRect(0, 0, W, H, Math.min(r, W / 2, H / 2)) : pdf.rect(0, 0, W, H)).fillOpacity((el.backgroundOpacity ?? 1) * this.alpha).fill(el.backgroundColor);
      pdf.restore();
    }
    const pad = mmToPt(el.paddingMm ?? 0);
    await this.useFont(el.fontFamily, el.fontWeight, !!el.italic);
    pdf.fontSize(el.fontSizePt);
    // Slanted letters: the same skew as the editor's CSS, about the box centre.
    if (el.skewDeg) pdf.translate(W / 2, H / 2).transform(1, 0, -Math.tan((el.skewDeg * Math.PI) / 180), 1, 0, 0).translate(-W / 2, -H / 2);
    // Same transforms as the editor's CSS (upper case, letter-spacing in em); vertical text is one letter per line.
    const text = displayText(el);
    const characterSpacing = (el.letterSpacingEm ?? 0) * el.fontSizePt;
    let fill = el.gradient ? this.gradient(el.gradient, W, H) : el.color;
    const stroke = el.strokeWidthMm ? { width: mmToPt(el.strokeWidthMm), color: el.strokeColor ?? '#000000' } : null;

    // Each pass draws the same glyphs: the effect layers behind (glow, shadow, 3D extrusion, second
    // outline — core's textLayers, as in the editor), the outline (under), then the fill.
    const passes = (draw: (mode: 'fill' | 'stroke') => void) => {
      for (const layer of textLayers(el)) {
        pdf.save();
        pdf.translate(mmToPt(layer.dxMm), mmToPt(layer.dyMm));
        const a = layer.opacity * this.alpha;
        pdf.fillColor(layer.color).fillOpacity(a).strokeColor(layer.color).strokeOpacity(a).lineJoin('round');
        if (layer.blurMm > 0) {
          // PDF has no blur: a soft halo from widening, fading outlines.
          for (const k of [1, 0.75, 0.5, 0.3]) {
            pdf.lineWidth(mmToPt(Math.max(0.05, layer.strokeMm * k))).strokeOpacity(a * 0.22);
            draw('stroke');
          }
        } else {
          if (layer.strokeMm > 0) {
            pdf.lineWidth(mmToPt(layer.strokeMm));
            draw('stroke');
          }
          draw('fill');
        }
        pdf.restore();
      }
      if (stroke) {
        pdf.save();
        pdf.lineWidth(stroke.width).lineJoin('round').strokeColor(stroke.color);
        draw('stroke');
        pdf.restore();
      }
      pdf.save();
      pdf.fillColor(fill);
      draw('fill');
      pdf.restore();
    };

    const arch = archGeometry(W, H, el.arch ?? 0, el.fontSizePt);
    if (arch) {
      // One line along the arc: each glyph centred on its arc position and turned to the tangent.
      const line = text.replace(/\n/g, ' ');
      const chars = [...line];
      const widths = chars.map((c) => pdf.widthOfString(c) + characterSpacing);
      const total = widths.reduce((a, b) => a + b, 0) - characterSpacing;
      const ascent = ((pdf as unknown as { _font: { ascender: number } })._font.ascender / 1000) * el.fontSizePt;
      passes((mode) => {
        let t = (arch.length - total) / 2;
        chars.forEach((c, i) => {
          const adv = widths[i] - characterSpacing;
          const p = pointOnArch(arch, t + adv / 2);
          pdf.save();
          pdf.translate(p.x, p.y).rotate(p.rotDeg);
          pdf.text(c, -adv / 2, -ascent, { lineBreak: false, fill: mode === 'fill', stroke: mode === 'stroke' });
          pdf.restore();
          t += widths[i];
        });
      });
      return false;
    }

    // Match CSS line-height: line box = lineHeight × size, with half-leading above the first line.
    const natural = pdf.currentLineHeight(false);
    const lineBox = el.lineHeight * el.fontSizePt;
    const lineGap = lineBox - natural;
    const opts = { width: Math.max(1, W - 2 * pad), align: el.vertical ? 'center' : el.align, lineGap, characterSpacing } as const;
    const boxH = H - 2 * pad;
    // A gradient runs across the words, not the box around them: the longest line, unless it wraps.
    if (el.gradient) {
      const longest = Math.max(1, ...text.split('\n').map((line) => pdf.widthOfString(line, { characterSpacing })));
      const gw = Math.min(longest, opts.width);
      fill = this.gradient(el.gradient, gw, Math.max(1, pdf.heightOfString(text, opts)), pad + (opts.align === 'left' ? 0 : opts.align === 'right' ? opts.width - gw : (opts.width - gw) / 2), pad);
    }
    const overflow = pdf.heightOfString(text, opts) > boxH + 1;
    // A bounded height also stops PDFKit from ever starting a new page for long text.
    passes((mode) => pdf.text(text, pad, pad + lineGap / 2, { ...opts, height: boxH * 1.5 + lineBox, fill: mode === 'fill', stroke: mode === 'stroke' }));
    return overflow;
  }

  async finish(): Promise<number> {
    this.pdf.end();
    await this.done;
    return this.out.close();
  }

}

/** A surface as printed: under grades for the whole page its background and colours change too. */
function asGraded(doc: BookDocument, surface: Spread): { surface: Spread; background: string; textColor: string } {
  const whole = pageGrades([surface.grade, doc.grade]);
  const shown = gradeSurfaceColours(surface, doc.style.background, whole);
  return { surface: shown, background: shown.background ?? doc.style.background, textColor: gradeHex(doc.style.textColor, whole) };
}

/** Interior: one PDF page per printed page, trim + bleed, TrimBox/BleedBox set. */
export async function renderInterior<A extends { asset: PhotoAsset }>(doc: BookDocument, assets: Map<string, A>, env: PdfEnv<A>, out: PdfOutput, options: ExportOptions = {}): Promise<RenderedBook> {
  const started = Date.now();
  const s = doc.settings;
  const W = s.trimWidthMm;
  const H = s.trimHeightMm;
  const b = s.bleedMm;
  const bleedMode = options.bleedMode ?? s.bleedMode ?? 'all';
  const spineBleed = bleedMode === 'all' ? b : 0;
  const pageW = W + b + spineBleed;
  const pageH = H + 2 * b;
  const issues = preflight(doc, new Map([...assets].map(([id, a]) => [id, a.asset])));
  const w = new PdfWriter(doc.title, assets, env, out, doc.grade, options.quality);
  const specs: PageSpec[] = [];

  for (const page of printablePages(doc)) {
    const spread = doc.spreads[page.spreadIndex];
    // Spread-space x of this PDF page's left edge (its bleed edge).
    const originX = page.side === 'left' ? -b : W - spineBleed;
    const spec: PageSpec = { pageW, pageH, trim: { x: page.side === 'left' ? b : spineBleed, y: b, w: W, h: H } };
    specs.push(spec);
    const shown = asGraded(doc, spread);
    w.page(spec, shown.background);
    await w.surface(shown.surface, geometryFor(s, doc.spreads.length, page.spreadIndex), { x: originX, y: -b, w: pageW, h: pageH }, page.spreadIndex, `Page ${page.pageNumber}`);
    if (s.pageNumbers && page.pageNumber > 1) {
      const r = pageNumberRect(page.side, s);
      await w.useFont(roleStyle(doc.style, 'caption').family, 400);
      w.pdf.fontSize(8).fillColor(shown.textColor);
      w.pdf.text(String(page.pageNumber), mmToPt(r.x - originX), mmToPt(r.y + b), { width: mmToPt(r.w), align: page.side === 'left' ? 'left' : 'right', lineBreak: false });
    }
  }

  const bytes = await w.finish();
  return { bytes, specs, issues, textOverflow: overflowIssues(w), durationMs: Date.now() - started, bleedMode };
}

/** Cover: a single page — back, spine and front — with the wrap/bleed around it. */
export async function renderCover<A extends { asset: PhotoAsset }>(doc: BookDocument, assets: Map<string, A>, env: PdfEnv<A>, out: PdfOutput, quality?: ExportQuality): Promise<Rendered & { spineMm: number }> {
  if (!doc.cover) throw new Error('This book has no cover');
  const g = coverGeometry(doc);
  const spec: PageSpec = { pageW: g.width + 2 * g.bleed, pageH: g.height + 2 * g.bleed, trim: { x: g.bleed, y: g.bleed, w: g.width, h: g.height } };
  const w = new PdfWriter(`${doc.title} — cover`, assets, env, out, doc.grade, quality);
  const shown = asGraded(doc, doc.cover);
  w.page(spec, shown.background);
  await w.surface(shown.surface, g, { x: -g.bleed, y: -g.bleed, w: spec.pageW, h: spec.pageH }, COVER_INDEX, 'Cover');
  const bytes = await w.finish();
  return { bytes, specs: [spec], textOverflow: overflowIssues(w), spineMm: g.spine?.mm ?? 0 };
}

/** Poster: one page, the sheet plus bleed on every side. */
export async function renderPoster<A extends { asset: PhotoAsset }>(doc: BookDocument, assets: Map<string, A>, env: PdfEnv<A>, out: PdfOutput, quality?: ExportQuality): Promise<RenderedBook> {
  const started = Date.now();
  const sheet = doc.spreads[0];
  if (!sheet) throw new Error('This poster has no sheet');
  const g = posterGeometry(doc);
  const issues = preflight(doc, new Map([...assets].map(([id, a]) => [id, a.asset])));
  const spec: PageSpec = { pageW: g.width + 2 * g.bleed, pageH: g.height + 2 * g.bleed, trim: { x: g.bleed, y: g.bleed, w: g.width, h: g.height } };
  const w = new PdfWriter(doc.title, assets, env, out, doc.grade, quality);
  const shown = asGraded(doc, sheet);
  w.page(spec, shown.background);
  await w.surface(shown.surface, g, { x: -g.bleed, y: -g.bleed, w: spec.pageW, h: spec.pageH }, 0, 'Poster');
  const bytes = await w.finish();
  return { bytes, specs: [spec], issues, textOverflow: overflowIssues(w), durationMs: Date.now() - started, bleedMode: 'all' };
}

function overflowIssues(w: PdfWriter<{ asset: PhotoAsset }>): PreflightIssue[] {
  return w.overflow.map((o) => ({
    id: `overflow:${o.elementId}`, severity: 'warning', code: 'near-trim', spreadIndex: o.spreadIndex, elementId: o.elementId,
    message: `${o.label}: text does not fit its box and continues below it.`,
  }));
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const round2 = (v: number) => Math.round(v * 100) / 100;

/** Re-open the written file and check page count, MediaBox and TrimBox against what was intended. */
export async function verifyPdf(data: Uint8Array, expected: PageSpec[]): Promise<ExportVerification> {
  const problems: string[] = [];
  const pdf = await PdfLibDocument.load(data);
  const pages = pdf.getPages();
  if (pages.length !== expected.length) problems.push(`PDF has ${pages.length} pages; expected ${expected.length}.`);
  const tol = 0.05; // pt
  pages.forEach((p, i) => {
    const e = expected[i];
    if (!e) return;
    const { width, height } = p.getSize();
    if (Math.abs(width - mmToPt(e.pageW)) > tol || Math.abs(height - mmToPt(e.pageH)) > tol) {
      problems.push(`Page ${i + 1} is ${width.toFixed(2)}×${height.toFixed(2)} pt; expected ${mmToPt(e.pageW).toFixed(2)}×${mmToPt(e.pageH).toFixed(2)}.`);
    }
    const trim = p.node.get(PDFName.of('TrimBox'));
    if (!(trim instanceof PDFArray)) return void problems.push(`Page ${i + 1} has no TrimBox.`);
    const [x0, y0, x1, y1] = trim.asArray().map((n) => (n as PDFNumber).asNumber());
    if (Math.abs(x1 - x0 - mmToPt(e.trim.w)) > tol || Math.abs(y1 - y0 - mmToPt(e.trim.h)) > tol) problems.push(`Page ${i + 1} trim is ${(x1 - x0).toFixed(2)}×${(y1 - y0).toFixed(2)} pt.`);
    if (Math.abs(x0 - mmToPt(e.trim.x)) > tol || Math.abs(height - y1 - mmToPt(e.trim.y)) > tol) problems.push(`Page ${i + 1} trim box is offset incorrectly.`);
  });
  const first = expected[0];
  return {
    ok: problems.length === 0,
    pageCount: pages.length,
    expectedPageCount: expected.length,
    pageSizeMm: { width: round2(first?.pageW ?? 0), height: round2(first?.pageH ?? 0) },
    trimSizeMm: { width: round2(first?.trim.w ?? 0), height: round2(first?.trim.h ?? 0) },
    problems,
  };
}

export { printablePages };
