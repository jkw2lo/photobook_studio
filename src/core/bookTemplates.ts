import { arrangedPreset, arrangementFor } from './arrangements';
import { artEffect } from './art';
import { keepBookPhotoEdits } from './photoEdits';
import type { BookDocument, BookTemplateOptions, Element, GenerationSettings, PhotoAsset } from './model';
import { evenPageCount, isPrintable, type PageSide } from './book';
import { applyCoverTemplate, applyStylePreset } from './commands';
import { dayKey } from './curation';
import { draftablePhotos, isPicking } from './picks';
import { COVER_TEMPLATES } from './cover';
import { DECOR_KINDS, FOLIOS, decorateBook } from './decor';
import { generateDraft, type DraftReport } from './generator';
import { pageOfElement } from './layout';
import { photoDays } from './calendar';
import { applyPageAddon, chapterDateRanges, refreshContents } from './pageAddons';
import { binding } from './printers';
import { MIX_PAGES, MIX_STYLE, bookPreset, mixFromStyle, styleFromMix } from './mix';
import { PATTERNS } from './patterns';
import { stylePreset } from './styles';
import { applyTheme, bookTheme } from './themes';
import { EDITION_TEMPLATES } from './editions';
import { recolorLinkedText, restyleText } from './typography';

// Book templates: a complete look for a whole book. Each is a starting point made of parts that can
// be changed separately afterwards — arrangement of photos (see core/arrangements), theme (colours and type), page decorations, cover
// — plus the text pages it suggests. Text pages are never added unless asked for: a template on its
// own is the title page and your photos.

export interface BookTemplate {
  id: string;
  name: string;
  description: string;
  category: TemplateCategory;
  stylePresetId: string;
  themeId: string;
  cover: string;
  /** Page decorations (see core/decor). */
  decor: string[];
  /** Text pages that suit it (page design ids), offered but off by default. */
  front: string[];
  back: string[];
  /** Page design for chapter pages, when they are on. */
  opener: string;
}

export type TemplateCategory = 'Editions' | 'Coffee table' | 'Simple' | 'Travel' | 'Family' | 'Occasion' | 'Bold';
export const TEMPLATE_CATEGORIES: TemplateCategory[] = ['Editions', 'Coffee table', 'Simple', 'Travel', 'Family', 'Occasion', 'Bold'];

export const BOOK_TEMPLATES: BookTemplate[] = [
  // ---- editions: designed and reviewed in the Design Lab first (see design-lab/ and src/core/editions.ts)
  ...EDITION_TEMPLATES,
  // ---- coffee table
  { id: 'swiss', name: 'Swiss', category: 'Coffee table', description: 'A hard grid, one red, and numerals as big as the photos.', stylePresetId: 'editorial', themeId: 'swiss', cover: 'ct-swiss', decor: ['folio:swiss'], front: ['contents'], back: ['colophon'], opener: 'opener' },
  { id: 'tabloid', name: 'Tabloid', category: 'Coffee table', description: 'Black on yellow, thick frames, headlines that shout.', stylePresetId: 'editorial', themeId: 'tabloid', cover: 'ct-tabloid', decor: ['folio:tabloid'], front: ['contents'], back: ['the-end'], opener: 'opener' },
  { id: 'riviera', name: 'Riviera', category: 'Coffee table', description: 'Pages flooded with hot colour, striped awnings and a low sun.', stylePresetId: 'editorial', themeId: 'riviera', cover: 'ct-riviera', decor: ['folio:riviera'], front: ['contents'], back: ['the-end'], opener: 'opener' },
  { id: 'cinema', name: 'Cinema', category: 'Coffee table', description: 'Widescreen stills on black, with subtitles, storyboards and title cards.', stylePresetId: 'editorial', themeId: 'cinema', cover: 'ct-cinema', decor: ['folio:cinema'], front: ['contents'], back: ['the-end'], opener: 'opener' },
  { id: 'tokyo', name: 'Tokyo', category: 'Coffee table', description: 'Japanese book design: space around small photos, captions on their side, a vermilion seal, indigo scroll mounts and hard black-and-white streets.', stylePresetId: 'editorial', themeId: 'tokyo', cover: 'ct-tokyo', decor: ['folio:tokyo'], front: ['contents'], back: ['notes'], opener: 'opener' },
  { id: 'xxl', name: 'XXL', category: 'Coffee table', description: 'Photos to every edge, and type that nearly fills the page.', stylePresetId: 'editorial', themeId: 'xxl', cover: 'ct-xxl', decor: [], front: ['contents'], back: ['the-end'], opener: 'opener' },
  { id: 'modular', name: 'Modular', category: 'Coffee table', description: 'Bauhaus squares: photos, circles and primary colours on one grid.', stylePresetId: 'editorial', themeId: 'modular', cover: 'ct-modular', decor: ['folio:modular'], front: ['contents'], back: ['colophon'], opener: 'opener' },
  { id: 'catalogue', name: 'Catalogue', category: 'Coffee table', description: 'A museum catalogue: numbered figures, notes in the margin, one fine line.', stylePresetId: 'editorial', themeId: 'catalogue', cover: 'ct-catalogue', decor: ['folio:catalogue'], front: ['contents'], back: ['colophon'], opener: 'opener' },
  { id: 'monograph', name: 'Monograph', category: 'Coffee table', description: 'A cloth-bound art book: full-page photos facing framed ones, and plenty of quiet.', stylePresetId: 'minimalist', themeId: 'oxblood', cover: 'ct-cloth', decor: [], front: ['dedication'], back: ['colophon'], opener: 'opener' },
  { id: 'print-studio', name: 'Print studio', category: 'Coffee table', description: 'Every few spreads a photo becomes a three-ink screen print, with big graphic headlines.', stylePresetId: 'editorial', themeId: 'riso', cover: 'ct-screenprint', decor: ['art:screenprint'], front: ['contents'], back: ['colophon'], opener: 'opener' },
  { id: 'colour-field', name: 'Colour field', category: 'Coffee table', description: 'Photos beside abstracts made of nothing but their colours.', stylePresetId: 'editorial', themeId: 'pigment', cover: 'ct-field', decor: ['art:colorfield'], front: ['dedication'], back: ['colophon'], opener: 'opener' },
  // ---- simple
  { id: 'just-photos', name: 'Just photos', category: 'Simple', description: 'Clean white pages: one photo to the edge, facing a tidy pair.', stylePresetId: 'editorial', themeId: 'white', cover: 'cover-band', decor: [], front: ['dedication'], back: ['colophon'], opener: 'opener' },
  { id: 'portfolio', name: 'Portfolio', category: 'Simple', description: 'Whole, uncropped photos hung like a gallery wall.', stylePresetId: 'minimalist', themeId: 'gallery', cover: 'cover-gallery', decor: [], front: ['intro', 'contents'], back: ['colophon'], opener: 'opener' },
  { id: 'fine-line', name: 'Fine line', category: 'Simple', description: 'Squares and portraits centred inside a hairline frame.', stylePresetId: 'minimalist', themeId: 'bookish', cover: 'cover-keyline', decor: ['keyline'], front: ['dedication'], back: ['colophon'], opener: 'opener' },
  // ---- travel
  { id: 'travel-journal', name: 'Travel journal', category: 'Travel', description: 'A diary page for each day: one taped print, a headline and room for handwriting.', stylePresetId: 'scrapbook', themeId: 'linen', cover: 'cover-snapshot', decor: ['tape'], front: ['contents', 'intro'], back: ['notes', 'the-end'], opener: 'opener-icon' },
  { id: 'field-notes', name: 'Field notes', category: 'Travel', description: 'A main photo over notebook grid, its details in a column, and room to write.', stylePresetId: 'documentary', themeId: 'parchment', cover: 'cover-headline', decor: ['pattern:grid'], front: ['contents', 'itinerary'], back: ['notes', 'colophon'], opener: 'opener' },
  { id: 'coastline', name: 'Coastline', category: 'Travel', description: 'A travel-magazine feature: photos across the fold, big serif headlines, sea-blue ink.', stylePresetId: 'editorial', themeId: 'shore', cover: 'cover-feature', decor: [], front: ['intro'], back: ['the-end'], opener: 'opener' },
  { id: 'instant-prints', name: 'Instant prints', category: 'Travel', description: 'Instant photos hung straight, like a gallery wall, with room to write on each.', stylePresetId: 'editorial', themeId: 'studio', cover: 'cover-polaroid', decor: [], front: ['intro'], back: ['the-end'], opener: 'opener-icon' },
  // ---- family
  { id: 'family', name: 'Family yearbook', category: 'Family', description: 'Yearbook grids of nine facing one big photo.', stylePresetId: 'documentary', themeId: 'bookish', cover: 'cover-yearbook', decor: [], front: ['dedication', 'contents'], back: ['year-glance', 'colophon'], opener: 'opener' },
  { id: 'baby', name: 'First year', category: 'Family', description: 'Milestone pages with big numerals, then calm, full-size portraits.', stylePresetId: 'editorial', themeId: 'nursery', cover: 'cover-corner', decor: [], front: ['dedication'], back: ['notes'], opener: 'opener' },
  { id: 'little-adventures', name: 'Little adventures', category: 'Family', description: 'Bright colour pages with headlines as big as the day was.', stylePresetId: 'editorial', themeId: 'sunny', cover: 'cover-type', decor: [], front: ['dedication'], back: ['the-end'], opener: 'opener' },
  // ---- occasions
  { id: 'wedding', name: 'Wedding album', category: 'Occasion', description: 'A full-page photo facing a small keepsake on ivory.', stylePresetId: 'minimalist', themeId: 'ivory', cover: 'cover-plate', decor: ['corners'], front: ['dedication'], back: ['quote', 'the-end'], opener: 'opener' },
  { id: 'arches', name: 'Casa', category: 'Occasion', description: 'A design-magazine look: photos set over clay panels, airy serif headlines.', stylePresetId: 'editorial', themeId: 'plaster', cover: 'cover-offset', decor: [], front: ['dedication'], back: ['the-end'], opener: 'opener' },
  { id: 'garden', name: 'Garden party', category: 'Occasion', description: 'Like a botanical journal: numbered plates, fine rules, italic captions.', stylePresetId: 'editorial', themeId: 'herbarium', cover: 'cover-journal', decor: [], front: ['intro'], back: ['colophon'], opener: 'opener' },
  { id: 'evening', name: 'Black tie', category: 'Occasion', description: 'A fashion title after dark: towering headlines, cinematic photos, gold hairlines.', stylePresetId: 'editorial', themeId: 'noir', cover: 'cover-masthead', decor: [], front: ['dedication'], back: ['the-end'], opener: 'opener' },
  // ---- bold
  { id: 'year-review', name: 'Year in review', category: 'Bold', description: 'Tiles from edge to edge on black, with big magazine type.', stylePresetId: 'collage', themeId: 'midnight', cover: 'cover-mosaic', decor: [], front: ['contents'], back: ['year-glance'], opener: 'opener' },
  { id: 'colour-block', name: 'Colour block', category: 'Bold', description: 'Photos set into bold blocks of colour.', stylePresetId: 'editorial', themeId: 'cobalt', cover: 'cover-block', decor: [], front: ['intro'], back: ['colophon'], opener: 'opener' },
  { id: 'film-roll', name: 'Film roll', category: 'Bold', description: 'Strips of film frames facing one enlargement.', stylePresetId: 'documentary', themeId: 'midnight', cover: 'cover-film', decor: [], front: ['contents'], back: ['colophon'], opener: 'opener' },
  { id: 'monochrome', name: 'Monochrome', category: 'Bold', description: 'Black-and-white photos off the edge, half the page left bare.', stylePresetId: 'editorial', themeId: 'mono', cover: 'cover-split', decor: [], front: ['dedication'], back: ['colophon'], opener: 'opener' },
];

/** A template of your own: a mix of features you pick (its choices are in `templateOptions`). */
export const OWN_TEMPLATE: BookTemplate = {
  id: 'own', name: 'My own mix', category: 'Simple', description: 'The features you picked.', stylePresetId: MIX_STYLE, themeId: 'white', cover: 'cover-band', decor: [],
  front: ['dedication', 'contents'], back: ['notes', 'the-end'], opener: 'opener',
};

/** A template of your own, saved to use in any book. */
export interface SavedTemplate {
  id: string;
  name: string;
  options: BookTemplateOptions;
}

/** A saved template's choices, made safe to use: anything missing or unknown falls back to a default. */
export function cleanOptions(raw: unknown): BookTemplateOptions {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<BookTemplateOptions>;
  const ids = (v: unknown, known: string[]) => (Array.isArray(v) ? v.filter((x): x is string => known.includes(x)) : []);
  const m = r.mix;
  const pages = m?.pages && typeof m.pages === 'object' ? m.pages : {};
  return {
    stylePresetId: MIX_STYLE,
    mix: m ? {
      pages: Object.fromEntries(MIX_PAGES.flatMap(({ id }) => (pages[id] === 1 || pages[id] === 2 ? [[id, pages[id]]] : []))),
      spacing: m.spacing === 'airy' || m.spacing === 'tight' ? m.spacing : 'balanced',
      border: !!m.border,
    } : mixFromStyle('editorial'),
    ...(typeof r.name === 'string' && r.name ? { name: r.name.slice(0, 80) } : {}),
    themeId: bookTheme(r.themeId) ? r.themeId! : 'white',
    tint: r.tint !== false,
    cover: COVER_TEMPLATES.some((c) => c.id === r.cover) ? r.cover! : 'cover-band',
    decor: Array.isArray(r.decor) ? r.decor.filter((d): d is string => DECOR_KINDS.includes(d) || (typeof d === 'string' && (PATTERNS.some((p) => d === `pattern:${p.id}`) || (d.startsWith('art:') && !!artEffect(d.slice(4))) || (d.startsWith('folio:') && FOLIOS.includes(d.slice(6)))))) : [],
    frontPages: ids(r.frontPages, FRONT_PAGES),
    backPages: ids(r.backPages, BACK_PAGES),
    chapterPages: !!r.chapterPages,
    headlines: r.headlines === true,
    captions: r.captions === 'date' || r.captions === 'write' || r.captions === 'long' ? r.captions : 'none',
  };
}

export function bookTemplate(id: string | undefined): BookTemplate | undefined {
  if (id === OWN_TEMPLATE.id) return OWN_TEMPLATE;
  return BOOK_TEMPLATES.find((t) => t.id === id);
}

/** Text pages that can go after the title page, and at the end of the book. */
export const FRONT_PAGES = ['contents', 'dedication', 'intro', 'itinerary'];
export const BACK_PAGES = ['notes', 'quote', 'year-glance', 'the-end', 'colophon'];

export type WordsId = 'photos' | 'headlines' | 'dates' | 'story';

/** How much text to start from. */
export const WORD_CHOICES: { id: WordsId; name: string; description: string }[] = [
  { id: 'headlines', name: 'Headlines to fill in', description: 'Places for headlines and captions, designed into the pages. Ones you leave alone don’t print.' },
  { id: 'photos', name: 'Photos only', description: 'A title page, then nothing but photos.' },
  { id: 'dates', name: 'Dates under photos', description: 'Small captions with the date; no headlines or text pages.' },
  { id: 'story', name: 'Tell the story', description: 'Chapter pages, captions, and an opening and closing page.' },
];

export function wordOptions(id: WordsId, t: BookTemplate): Pick<BookTemplateOptions, 'frontPages' | 'backPages' | 'chapterPages' | 'captions' | 'headlines'> {
  if (id === 'story') return { frontPages: t.front, backPages: t.back, chapterPages: true, captions: 'date', headlines: true };
  return { frontPages: [], backPages: [], chapterPages: false, captions: id === 'dates' ? 'date' : 'none', headlines: id === 'headlines' };
}

export function templateOptions(t: BookTemplate): BookTemplateOptions {
  return { stylePresetId: t.stylePresetId, themeId: t.themeId, tint: true, cover: t.cover, decor: t.decor, ...wordOptions('headlines', t) };
}

/**
 * The choices a book was made with. Books made from a template before choices were recorded get them
 * from the pages that are there, so those pages can be turned off.
 */
export function currentOptions(doc: BookDocument): BookTemplateOptions {
  if (doc.templateOptions) return doc.templateOptions;
  const t = bookTemplate(doc.template) ?? BOOK_TEMPLATES[0];
  const present = new Set(doc.spreads.flatMap((s) => [s.layout?.left, s.layout?.right]));
  const used = (ids: string[]) => ids.filter((id) => present.has(`addon:${id}`));
  const g = doc.generation?.settings;
  return {
    ...templateOptions(t),
    stylePresetId: doc.style.presetId,
    themeId: doc.style.themeId ?? t.themeId,
    tint: !!doc.grade,
    cover: doc.cover?.layout?.spread ?? t.cover,
    decor: [],
    frontPages: used(FRONT_PAGES),
    backPages: used(BACK_PAGES),
    chapterPages: !!g?.chapterOpeners,
    captions: g && !g.includeCaptions ? 'none' : 'date',
    headlines: false,
  };
}

/** Photos a draft can use. */
const usablePhotos = draftablePhotos;

/** Photos from at least two days make chapters, which the contents and chapter pages need. */
export const hasChapters = (assets: PhotoAsset[]) => new Set(usablePhotos(assets).map(dayKey).filter(Boolean)).size >= 2;

const minPages = (doc: BookDocument) => evenPageCount(Math.max(binding(doc.settings).minPages ?? 0, 8));

/** `wanted` pages, or fewer when there are not enough photos to go round (never below the binding's minimum). */
export function fitPageCount(doc: BookDocument, assets: PhotoAsset[], wanted: number, textPages = 0): number {
  // With photos kept by hand, the length asked for stands: pages without a photo get an empty frame.
  if (isPicking(assets)) return Math.max(minPages(doc), evenPageCount(wanted));
  const most = evenPageCount(usablePhotos(assets).length + textPages + 1);
  return Math.max(minPages(doc), Math.min(evenPageCount(wanted), most));
}

/** A comfortable page count for this many photos in this style. */
export function suggestPageCount(doc: BookDocument, assets: PhotoAsset[], o: Pick<BookTemplateOptions, 'stylePresetId' | 'mix' | 'captions'>, templateId = doc.template): number {
  const a = o.captions === 'long' ? undefined : arrangementFor(templateId, o.stylePresetId);
  const preset = o.stylePresetId === MIX_STYLE && o.mix ? bookPreset(styleFromMix(o.mix), o.captions) : a ? arrangedPreset(stylePreset(o.stylePresetId), a) : stylePreset(o.stylePresetId);
  const ideal = evenPageCount(usablePhotos(assets).length / preset.density);
  return Math.min(Math.max(minPages(doc), Math.min(60, ideal)), binding(doc.settings).maxPages ?? 800);
}

/** Elements on one page. */
const onPage = (doc: BookDocument, index: number, side: PageSide) => doc.spreads[index].elements.filter((e) => pageOfElement(e, doc) === side);

/** Where a page design is in the book. */
function findDesign(doc: BookDocument, id: string): { index: number; side: PageSide } | undefined {
  for (let index = 0; index < doc.spreads.length; index++) {
    for (const side of ['left', 'right'] as const) if (doc.spreads[index].layout?.[side] === `addon:${id}`) return { index, side };
  }
  return undefined;
}

/**
 * A redrafted text page with what you had on the old one: as it was when the book still looks the
 * same, otherwise your words in the new look.
 */
function carryOver(fresh: Element[], old: Element[] | undefined, sameLook: boolean): Element[] {
  if (!old?.length) return fresh;
  if (sameLook) return old;
  const left = old.filter((e) => e.type === 'text' && !e.auto);
  return fresh.map((e) => {
    if (e.type !== 'text' || e.auto) return e;
    const i = left.findIndex((o) => o.type === 'text' && o.role === e.role);
    if (i < 0) return e;
    const [o] = left.splice(i, 1);
    return o.type === 'text' ? { ...e, text: o.text } : e;
  });
}

/** Fill in a draft's text pages: chapter pages in the template's design, and the pages set aside for page designs. */
function finishPages(drafted: BookDocument, assets: PhotoAsset[], opener: string | undefined, previous: BookDocument): BookDocument {
  let book = drafted;
  const dates = chapterDateRanges(book, new Map(assets.map((a) => [a.id, a])));
  const days = photoDays(usablePhotos(assets));
  const sameLook = JSON.stringify(previous.style) === JSON.stringify(book.style);
  const n = book.spreads.length;
  for (let index = 0; index < n; index++) {
    if (book.spreads[index].locked) continue;
    for (const side of ['left', 'right'] as const) {
      const layout = book.spreads[index].layout?.[side];
      if (!layout || !isPrintable(index, side, n)) continue;
      if (layout === 'chapter-divider' && opener) {
        const heading = onPage(book, index, side).find((e) => e.type === 'text' && e.role === 'heading');
        const title = heading?.type === 'text' ? heading.text : undefined;
        const ch = book.chapters.find((c) => c.title === title);
        book = applyPageAddon(book, index, side, opener, { heading: title, label: ch ? `Chapter ${book.chapters.indexOf(ch) + 1}` : undefined, subtitle: ch ? dates(ch.id) : undefined, chapterDates: dates });
        if (ch) book = { ...book, spreads: book.spreads.map((s, i) => (i === index && !s.chapterId ? { ...s, chapterId: ch.id } : s)) };
      } else if (layout.startsWith('addon:')) {
        const id = layout.slice(6);
        const was = findDesign(previous, id);
        const old = was && was.side === side ? onPage(previous, was.index, was.side) : undefined;
        book = applyPageAddon(book, index, side, id, { chapterDates: dates, photoDays: days });
        const elements = carryOver(onPage(book, index, side), old ?? (was ? onPage(previous, was.index, was.side) : undefined), sameLook && !!old);
        book = { ...book, spreads: book.spreads.map((s, i) => (i === index ? { ...s, elements: [...s.elements.filter((e) => pageOfElement(e, book) !== side), ...elements] } : s)) };
      }
    }
    // Front matter comes before the first chapter.
    const l = book.spreads[index].layout;
    if (index > 0 && FRONT_PAGES.some((id) => l?.left === `addon:${id}`) && FRONT_PAGES.some((id) => l?.right === `addon:${id}`)) {
      book = { ...book, spreads: book.spreads.map((s, i) => (i === index ? { ...s, chapterId: undefined } : s)) };
    }
  }
  return refreshContents(book);
}

/** Draft the book's photo and text pages with these settings, in the look it has now. */
export function draftBook(doc: BookDocument, assets: PhotoAsset[], settings: GenerationSettings): { doc: BookDocument; report: DraftReport } {
  const t = bookTemplate(doc.template);
  const { doc: drafted, report } = generateDraft(doc, assets, { ...settings, headlines: settings.headlines ?? doc.templateOptions?.headlines });
  let book = keepBookPhotoEdits(doc, finishPages(drafted, assets, t?.opener, doc));
  const o = book.templateOptions;
  if (o) {
    const captions = !settings.includeCaptions ? 'none' : settings.captionText ?? 'date';
    book = { ...book, templateOptions: { ...o, stylePresetId: settings.stylePresetId, mix: settings.stylePresetId === MIX_STYLE ? o.mix : undefined, chapterPages: !!settings.chapterOpeners, captions, frontPages: settings.frontPages ?? [], backPages: settings.backPages ?? [] } };
    book = refreshContents(decorateBook(book, o.decor));
  }
  return { doc: book, report };
}

/**
 * Restyle and redraft the whole book from a template. `options` override the template's own choices;
 * what you chose about text (pages, captions) carries over from the template before it.
 */
export function applyBookTemplate(
  doc: BookDocument,
  assets: PhotoAsset[],
  templateId: string,
  opts: { targetPages?: number; options?: Partial<BookTemplateOptions>; seed?: number } = {},
): { doc: BookDocument; report: DraftReport } {
  const t = bookTemplate(templateId);
  if (!t) throw new Error(`Unknown book template “${templateId}”`);
  const prev = doc.templateOptions;
  const o: BookTemplateOptions = {
    ...templateOptions(t),
    ...(prev ? { frontPages: prev.frontPages, backPages: prev.backPages, chapterPages: prev.chapterPages, captions: prev.captions, headlines: prev.headlines ?? true } : {}),
    ...opts.options,
  };
  if (!hasChapters(assets)) o.frontPages = o.frontPages.filter((id) => id !== 'contents' && id !== 'itinerary');

  // 1. The look. A grade that came from the old theme goes with it.
  const oldGrade = bookTheme(doc.style.themeId)?.grade;
  let styled: BookDocument = oldGrade && doc.grade?.preset === oldGrade ? { ...doc, grade: undefined } : doc;
  if (o.stylePresetId !== MIX_STYLE) delete o.mix;
  if (t.id !== OWN_TEMPLATE.id) delete o.name;
  const mix = o.stylePresetId === MIX_STYLE ? (o.mix ??= mixFromStyle('editorial')) : undefined;
  styled = applyTheme(mix ? recolorLinkedText(restyleText(styled, styleFromMix(mix))) : applyStylePreset(styled, o.stylePresetId), o.themeId, o.tint);
  styled = { ...styled, style: { ...styled.style, ...arrangementFor(t.id, o.stylePresetId)?.style, captionMode: o.captions === 'none' ? 'none' : 'date' }, template: t.id, templateOptions: o };

  // 2. The pages.
  const textPages = o.frontPages.length + o.backPages.length;
  const targetPages = fitPageCount(doc, assets, opts.targetPages ?? doc.spreads.length * 2 - 2, textPages);
  const res = draftBook(styled, assets, {
    targetPages, stylePresetId: o.stylePresetId, ordering: 'chronological', includeCaptions: o.captions !== 'none', captionText: o.captions === 'none' ? undefined : o.captions,
    seed: opts.seed ?? 1, chapterOpeners: o.chapterPages, frontPages: o.frontPages, backPages: o.backPages, fillers: 'blank', headlines: o.headlines,
  });

  // 3. The cover.
  let book = res.doc;
  if (!book.cover?.locked) book = applyCoverTemplate(book, o.cover, new Map(assets.map((a) => [a.id, a])), usablePhotos(assets));
  return { doc: book, report: { ...res.report, pages: book.spreads.length * 2 - 2 } };
}

/**
 * Take the template off: its colours, type, tint, decorations, text pages and cover go, and the
 * photos are drafted again in the plain layout style. Locked spreads stay.
 */
export function removeBookTemplate(doc: BookDocument, assets: PhotoAsset[]): { doc: BookDocument; report: DraftReport } {
  // Books from before themes were recorded: the template's own theme says which tint it put on.
  const tint = (bookTheme(doc.style.themeId) ?? bookTheme(bookTemplate(doc.template)?.themeId))?.grade;
  const { template: _t, templateOptions: _o, ...rest } = doc;
  const plain: BookDocument = { ...applyStylePreset(rest, doc.style.presetId), ...(tint && doc.grade?.preset === tint ? { grade: undefined } : {}) };
  const g = doc.generation?.settings;
  const res = draftBook(plain, assets, {
    targetPages: fitPageCount(doc, assets, doc.spreads.length * 2 - 2), stylePresetId: plain.style.presetId, ordering: 'chronological', includeCaptions: g?.includeCaptions ?? false, seed: 1, fillers: 'blank',
  });
  let book = res.doc;
  if (!book.cover?.locked) book = applyCoverTemplate(book, 'cover-band', new Map(assets.map((a) => [a.id, a])), usablePhotos(assets));
  return { doc: book, report: res.report };
}

/** Change the theme of a book in place (and its decorations' colours with it). */
export function changeTheme(doc: BookDocument, themeId: string, tint: boolean): BookDocument {
  const next = applyTheme(doc, themeId, tint);
  const o = doc.templateOptions;
  return o ? refreshContents(decorateBook({ ...next, templateOptions: { ...o, themeId, tint } }, o.decor)) : next;
}
