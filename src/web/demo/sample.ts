import { type BackgroundImage, type BindingId, type BookDocument, type Element, type PrinterId } from '../../core';
import { api, type ImportJob } from '../api';
import chinaRecipe from './china-book.json';
import teaRecipe from './tea-poster.json';
import { DEMO_PIECES, DEMO_VERSION, demoIds, saveDemoIds, setDemoBuilding, type DemoIds, type DemoPiece } from './status';

// The web version's demo is two real projects, rebuilt in the visitor's browser from recipes: the
// China 2026 trip book and the Japanese teas poster, both made in the desktop editor. Each recipe is
// the project itself with every photo named by its file; web-sized copies of the photos (dates
// kept, location and camera details removed) go through the real import, then the project is put
// back together around them. The demo is always there: whatever is missing (a first visit, a demo
// from an older version, a project deleted) is set up again.

const BASE = `${import.meta.env.BASE_URL}demo/`;
/** WebNotes' own open/closed setting. */
const NOTES_KEY = 'photobook:webNotesOpen';

export { demoIds, type DemoIds };

const TYPES: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const typeOf = (name: string) => TYPES[name.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream';

/** Fetch a recipe's photos from the demo folder and hand them to the import as one folder. */
async function fetchPhotos(dir: string, names: string[], label: string, onProgress: (text: string) => void): Promise<string> {
  const files: File[] = [];
  for (const [i, name] of names.entries()) {
    onProgress(`Fetching ${label}… ${i + 1} / ${names.length}`);
    const r = await fetch(`${BASE}${dir}${name}`);
    if (!r.ok) throw new Error(`Couldn't load ${name}`);
    files.push(new File([await r.arrayBuffer()], name, { type: typeOf(name) }));
  }
  return api.web!.registerFiles(files);
}

async function importInto(projectId: string, folder: string, onProgress: (text: string) => void): Promise<ImportJob> {
  let job = await api.startImport(projectId, folder);
  while (job.status === 'scanning' || job.status === 'running') {
    onProgress(`Importing the photos… ${job.processed} / ${job.total || '…'}`);
    await new Promise((r) => setTimeout(r, 300));
    job = await api.job(job.id);
  }
  if (job.status === 'failed') throw new Error(job.errors[0]?.error ?? 'Import failed');
  return job;
}

/** A recipe's `file:<name>` photo references, swapped for the ids the import gave those photos. */
function withPhotos<T>(value: T, byFile: Map<string, string>): T {
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return v.startsWith('file:') ? byFile.get(v.slice(5)) ?? v : v;
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return walk(value) as T;
}

async function save(doc: BookDocument, revision: number) {
  return (await api.saveProject(doc, revision)).revision;
}

/** Projects created by a setup that hasn't finished: the home page shows placeholders for them. */
type Created = (id: string) => void;

let inflight: Promise<DemoIds> | null = null;

/**
 * Make sure every demo project is there: restore any in Recently deleted, set up the rest. Safe to
 * call any time and from several tabs (they take turns); resolves with the demo's project ids.
 */
export function ensureDemo(onProgress: (text: string) => void = () => undefined): Promise<DemoIds> {
  inflight ??= withLock(() => setUp(onProgress)).finally(() => {
    inflight = null;
    setDemoBuilding(null);
  });
  return inflight;
}

const withLock = <T,>(fn: () => Promise<T>): Promise<T> =>
  typeof navigator !== 'undefined' && navigator.locks ? navigator.locks.request('photobook-demo', fn) : fn();

async function setUp(onProgress: (text: string) => void): Promise<DemoIds> {
  const ids: DemoIds = { ...demoIds() };
  // A demo from an older version: its book (and the old Lemon grove poster) go, the tea poster stays.
  if ((ids.version ?? 1) < DEMO_VERSION) {
    for (const id of [ids.version ? undefined : ids.book, ids.poster]) {
      if (!id) continue;
      await api.trashProject(id).catch(() => undefined);
      await api.purgeProject(id).catch(() => undefined);
    }
    if (!ids.version) delete ids.book;
    delete ids.poster;
    ids.version = DEMO_VERSION;
    saveDemoIds(ids);
  }
  const live = new Set((await api.listProjects()).map((p) => p.id));
  const trashed = new Set((await api.deletedProjects()).map((p) => p.id));
  const missing: DemoPiece[] = [];
  for (const k of DEMO_PIECES) {
    const id = ids[k];
    if (id && live.has(id)) continue;
    if (id && trashed.has(id)) await api.restoreProject(id);
    else missing.push(k);
  }
  if (!missing.length) {
    saveDemoIds(ids);
    return ids;
  }
  const pending: string[] = [];
  let text = 'Setting up the demo…';
  const show = () => setDemoBuilding({ pieces: [...missing], pending: [...pending], text });
  const report = (t: string) => {
    text = t;
    show();
    onProgress(t);
  };
  const created: Created = (id) => {
    pending.push(id);
    show();
  };
  const done = (k: DemoPiece, id: string) => {
    ids[k] = id;
    missing.splice(missing.indexOf(k), 1);
    saveDemoIds(ids);
    show();
  };
  report(text);
  if (missing.includes('book')) done('book', await makeBook(report, created));
  if (missing.includes('tea')) done('tea', await makeTeaPoster(report, created));
  return ids;
}

/** Put one demo project back the way it was (edits are discarded). */
export async function resetDemo(piece: DemoPiece): Promise<DemoIds> {
  await inflight?.catch(() => undefined);
  const ids: DemoIds = { ...demoIds() };
  const id = ids[piece];
  delete ids[piece];
  saveDemoIds(ids);
  if (id) {
    await api.trashProject(id).catch(() => undefined);
    await api.purgeProject(id).catch(() => undefined);
  }
  return ensureDemo();
}

/** The portfolio welcome's See the demo: the demo is there, with the web notes folded. */
export async function loadDemo(onProgress: (text: string) => void): Promise<DemoIds> {
  const ids = await ensureDemo(onProgress);
  try {
    // The demo opens with the web-version notes folded, so the books are what you see first.
    localStorage.setItem(NOTES_KEY, '0');
  } catch {
    // storage unavailable
  }
  return ids;
}

interface BookRecipe {
  title: string;
  sizeId: string;
  printerId: PrinterId;
  bindingId: BindingId;
  photos: string[];
  doc: Omit<BookDocument, 'id'>;
}

/**
 * The book: China 2026, a trip to Beijing and Tianjin made in the desktop editor (Editorial Travel,
 * then arranged by hand), rebuilt here from its recipe with the demo's own copies of its photos.
 */
async function makeBook(onProgress: (text: string) => void, created: Created): Promise<string> {
  const recipe = chinaRecipe as unknown as BookRecipe;
  const folder = await fetchPhotos('china/', recipe.photos, "the book's photos", onProgress);
  const book = await api.createProject({ title: recipe.title, sizeId: recipe.sizeId, printerId: recipe.printerId, bindingId: recipe.bindingId });
  created(book.doc.id);
  await importInto(book.doc.id, folder, onProgress);
  onProgress('Putting the book together…');
  const byFile = new Map((await api.assets(book.doc.id)).map((a) => [a.fileName, a.id]));
  const doc = { ...withPhotos(recipe.doc, byFile), id: book.doc.id, title: recipe.title } as BookDocument;
  await save(doc, book.revision);
  return doc.id;
}

interface TeaRecipe {
  title: string;
  sizeId: string;
  style: BookDocument['style'];
  grade?: BookDocument['grade'];
  collage?: BookDocument['collage'];
  sheet: { background?: string; backgroundImage: BackgroundImage; elements: Element[] };
  photos: string[];
}

/**
 * The second poster: made by hand in the desktop editor (cut-outs, inverted labels, a background
 * photo moved into place), rebuilt here from its recipe with the demo's own copies of its photos.
 */
async function makeTeaPoster(onProgress: (text: string) => void, created: Created): Promise<string> {
  const recipe = teaRecipe as unknown as TeaRecipe;
  const folder = await fetchPhotos('tea/', recipe.photos, "the tea poster's photos", onProgress);
  onProgress('Making the tea poster…');
  const poster = await api.createProject({ title: recipe.title, sizeId: recipe.sizeId, product: 'poster' });
  created(poster.doc.id);
  await importInto(poster.doc.id, folder, onProgress);
  const byFile = new Map((await api.assets(poster.doc.id)).map((a) => [a.fileName, a.id]));
  const asset = (ref: string | null) => (ref?.startsWith('file:') ? byFile.get(ref.slice(5)) ?? null : ref);
  const sheet = poster.doc.spreads[0];
  const doc: BookDocument = {
    ...poster.doc,
    style: recipe.style,
    grade: recipe.grade,
    collage: recipe.collage,
    spreads: [{
      ...sheet,
      background: recipe.sheet.background,
      backgroundImage: { ...recipe.sheet.backgroundImage, assetId: asset(recipe.sheet.backgroundImage.assetId) ?? '' },
      elements: recipe.sheet.elements.map((e) => (e.type === 'image' ? { ...e, assetId: asset(e.assetId) } : e)),
    }],
  };
  await save(doc, poster.revision);
  return doc.id;
}
