import type { BookDocument, Element, ImageElement, PhotoAsset, Spread } from './model';
import { evenPageCount, isPrintable, pageNumberOf, type PageSide } from './book';
import { BACK_PAGES } from './bookTemplates';
import { photoDays } from './calendar';
import { dateRangeOf, timeOf } from './curation';
import { redecorateSpread, undecorateSpread } from './decor';
import { curatePool } from './generator';
import { chooseTemplate, layoutPage, pageOfElement } from './layout';
import { applyPageAddon, chapterDateRanges, insertAddonSpread, pageAddon, refreshContents } from './pageAddons';
import { binding } from './printers';
import { bookPreset } from './mix';
import { mulberry32 } from './random';

// Pages of words: contents, dedications, chapter pages, notes… wherever they came from (a template,
// the draft, a page design). They can be taken out one by one or all together without redrafting the
// book: the space goes back to photos, and every other page stays as it is.

export interface TextPage {
  spreadId: string;
  spreadIndex: number;
  side: PageSide;
  pageNumber: number;
  name: string;
  /** Page design id, when it is one. */
  addonId?: string;
  locked: boolean;
}

const elementsOn = (doc: BookDocument, s: Spread, side: PageSide) => s.elements.filter((e) => pageOfElement(e, doc) === side);

/** Every page of words in the book (not the title page, and not pages with photos on them). */
export function textPages(doc: BookDocument): TextPage[] {
  if (doc.settings.product === 'poster') return [];
  const n = doc.spreads.length;
  return doc.spreads.flatMap((s, spreadIndex) =>
    (['left', 'right'] as const).flatMap((side): TextPage[] => {
      const pageNumber = pageNumberOf(spreadIndex, side, n);
      if (pageNumber === null || pageNumber === 1 || s.layout?.spread) return [];
      const els = elementsOn(doc, s, side);
      if (!els.length || els.some((e) => e.type === 'image' && e.assetId)) return [];
      const layout = s.layout?.[side] ?? '';
      const addonId = layout.startsWith('addon:') ? layout.slice(6) : undefined;
      if (!addonId && !els.some((e) => e.type === 'text')) return [];
      const heading = els.find((e) => e.type === 'text' && e.role === 'heading');
      const design = addonId ? pageAddon(addonId) : undefined;
      const chapter = layout === 'chapter-divider' || addonId === 'opener' || addonId === 'opener-icon';
      const name = chapter ? `Chapter page${heading?.type === 'text' ? ` · ${heading.text}` : ''}` : design?.name ?? 'Text page';
      return [{ spreadId: s.id, spreadIndex, side, pageNumber, name, addonId, locked: s.locked }];
    }),
  );
}

export interface RemovalReport {
  removed: number;
  /** Pages that now hold photos. */
  filled: number;
  /** Pages left empty (no spare photos). */
  blank: number;
  /** Pages the book lost. */
  dropped: number;
  locked: number;
}

const isPhoto = (e: Element): e is ImageElement => e.type === 'image' && !!e.assetId;

/** Put photos on an empty page: one not in the book yet from about the same time, or half of the facing page's. */
function fillPage(doc: BookDocument, index: number, side: PageSide, assets: PhotoAsset[]): BookDocument | null {
  const byId = new Map(assets.map((a) => [a.id, a]));
  const preset = bookPreset(doc.style);
  const spread = doc.spreads[index];
  const captions = doc.generation?.settings.includeCaptions !== false && doc.style.captionMode === 'date' && (doc.generation?.settings.captionText ?? 'date') === 'date';
  const build = (photos: PhotoAsset[], to: PageSide, avoid: string[]) => {
    const t = chooseTemplate(preset, photos, avoid, mulberry32(1), doc, to);
    return { layout: t.id, elements: layoutPage(doc, t, to, photos, { caption: captions ? dateRangeOf(photos) || undefined : undefined }) };
  };
  const put = (els: Element[], layout: NonNullable<Spread['layout']>): BookDocument => {
    const next = { ...doc, spreads: doc.spreads.map((s, i) => (i === index ? { ...s, elements: els, layout } : s)) };
    return redecorateSpread(next, index);
  };

  const used = new Set(doc.spreads.flatMap((s) => s.elements).filter(isPhoto).map((e) => e.assetId!));
  const nearby = [spread, doc.spreads[index + 1], doc.spreads[index - 1]].flatMap((s) => s?.elements ?? []).filter(isPhoto).map((e) => byId.get(e.assetId!)).find((a) => a && !Number.isNaN(timeOf(a)));
  // The best frame of each burst first; a similar shot rather than an empty page.
  const { reps, alternates } = curatePool(assets);
  const unused = reps.filter((a) => !used.has(a.id));
  const spare = unused.length ? unused : alternates.filter((a) => !used.has(a.id));
  const when = nearby ? timeOf(nearby) : NaN;
  const distance = (a: PhotoAsset) => (Number.isNaN(when) || Number.isNaN(timeOf(a)) ? 1e15 : Math.abs(timeOf(a) - when));
  const pick = [...spare].sort((a, b) => distance(a) - distance(b))[0];
  const other: PageSide = side === 'left' ? 'right' : 'left';
  if (pick) {
    const page = build([pick], side, [spread.layout?.[other] ?? '']);
    return put([...spread.elements, ...page.elements], { ...spread.layout, [side]: page.layout });
  }

  // Share the facing page's photos (those that are free to move) over both pages.
  const plain = undecorateSpread(doc, spread);
  const facing = elementsOn(doc, plain, other);
  const photos = facing.filter(isPhoto).filter((e) => !e.locked).map((e) => byId.get(e.assetId!)).filter((a): a is PhotoAsset => !!a);
  if (photos.length < 2 || plain.layout?.spread) return null;
  const half = Math.ceil(photos.length / 2);
  const [first, second] = [photos.slice(0, Math.min(6, half)), photos.slice(half, half + 6)];
  if (first.length + second.length < photos.length) return null;
  const gone = new Set(facing.filter((e) => !e.locked && (isPhoto(e) || e.layoutPart || (e.type === 'text' && e.role === 'caption'))).map((e) => e.id));
  const l = build(first, 'left', []);
  const r = build(second, 'right', [l.layout]);
  return put([...plain.elements.filter((e) => !gone.has(e.id)), ...l.elements, ...r.elements], { left: l.layout, right: r.layout });
}

/** Take pages of words out of the book. Their space goes to photos; a spread left with nothing is dropped if the binding allows. */
export function removeTextPages(doc: BookDocument, assets: PhotoAsset[], pages: Pick<TextPage, 'spreadId' | 'side'>[]): { doc: BookDocument; report: RemovalReport } {
  const report: RemovalReport = { removed: 0, filled: 0, blank: 0, dropped: 0, locked: 0 };
  const floor = evenPageCount(Math.max(binding(doc.settings).minPages ?? 0, 4));
  let book = doc;
  const gone = new Set<string>();

  for (const spreadId of new Set(pages.map((p) => p.spreadId))) {
    let index = book.spreads.findIndex((s) => s.id === spreadId);
    const spread = book.spreads[index];
    if (!spread) continue;
    const sides = pages.filter((p) => p.spreadId === spreadId).map((p) => p.side);
    if (spread.locked) {
      report.locked += sides.length;
      continue;
    }
    const layout = { ...spread.layout };
    for (const side of sides) {
      const id = layout[side]?.startsWith('addon:') ? layout[side]!.slice(6) : undefined;
      if (id) gone.add(id);
      delete layout[side];
    }
    const elements = spread.elements.filter((e) => e.locked || !sides.includes(pageOfElement(e, book)));
    book = { ...book, spreads: book.spreads.map((s, i) => (i === index ? { ...s, elements, layout } : s)) };
    report.removed += sides.length;
    const inner = index > 0 && index < book.spreads.length - 1;
    if (inner && !elements.length && book.spreads.length * 2 - 2 - 2 >= floor) {
      book = { ...book, spreads: book.spreads.filter((s) => s.id !== spreadId) };
      report.dropped += 2;
      continue;
    }
    for (const side of sides) {
      if (elements.some((e) => pageOfElement(e, book) === side)) continue;
      index = book.spreads.findIndex((s) => s.id === spreadId);
      const next = fillPage(book, index, side, assets);
      if (next) {
        book = next;
        report.filled++;
      } else report.blank++;
    }
  }

  // Remember the choice, so redrafting does not bring them back.
  const left = textPages(book);
  const still = (id: string) => left.some((p) => p.addonId === id);
  const keep = (ids: string[] | undefined) => (ids ?? []).filter((id) => !gone.has(id) || still(id));
  const chapters = left.some((p) => p.name.startsWith('Chapter page'));
  const o = book.templateOptions;
  const g = book.generation;
  book = {
    ...book,
    ...(o ? { templateOptions: { ...o, frontPages: keep(o.frontPages), backPages: keep(o.backPages), chapterPages: o.chapterPages && chapters } } : {}),
    ...(g ? { generation: { ...g, settings: { ...g.settings, frontPages: keep(g.settings.frontPages), backPages: keep(g.settings.backPages), chapterOpeners: g.settings.chapterOpeners && chapters, fillers: 'blank' } } } : {}),
  };
  return { doc: refreshContents(book), report };
}

/** Add a page design to the book without redrafting it: after the title page, or at the end. */
export function addTextPage(doc: BookDocument, assets: PhotoAsset[], addonId: string): { doc: BookDocument; spreadIndex: number } {
  const back = BACK_PAGES.includes(addonId);
  const ctx = { chapterDates: chapterDateRanges(doc, new Map(assets.map((a) => [a.id, a]))), photoDays: photoDays(assets.filter((a) => !a.excluded && !a.missing)) };
  const n = doc.spreads.length;
  let book = doc;
  // An empty page in the right place will do; otherwise a new spread, with a photo facing it.
  let at = back ? n - 2 : 1;
  const near = doc.spreads[at];
  const empty = at > 0 && at < n - 1 && near && !near.locked && !near.layout?.spread
    ? (['left', 'right'] as const).find((side) => isPrintable(at, side, n) && !elementsOn(doc, near, side).length) : undefined;
  if (empty) book = applyPageAddon(doc, at, empty, addonId, ctx);
  else {
    const side: PageSide = back ? 'right' : 'left';
    at = back ? n - 1 : 1;
    book = insertAddonSpread(doc, at - 1, { [side]: addonId }, ctx);
    book = fillPage(book, at, side === 'left' ? 'right' : 'left', assets) ?? book;
  }
  const o = book.templateOptions;
  const g = book.generation;
  const add = (ids: string[] | undefined) => [...(ids ?? []).filter((id) => id !== addonId), addonId];
  const key = back ? 'backPages' : 'frontPages';
  book = {
    ...book,
    ...(o ? { templateOptions: { ...o, [key]: add(o[key]) } } : {}),
    ...(g ? { generation: { ...g, settings: { ...g.settings, [key]: add(g.settings[key]) } } } : {}),
  };
  return { doc: refreshContents(book), spreadIndex: at };
}
