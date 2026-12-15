// Prototype: choosing a book's look as a short questionnaire instead of Style → Template → Theme
// steps and a cover dropdown. One plain question per screen, a handful of answers, the book on the
// right following along. Uses the lab's identities, layouts and renderer with the sample photos.

import { IDENTITIES, PAGE } from './data/identities.js';
import { archetype, resolveSpread } from './layouts.js';
import { SEQUENCE } from './books.js';
import { renderSpread } from './render.js';

const W = PAGE.width, H = PAGE.height, B = PAGE.bleed;

// ---------- the answers each question offers ----------

const KINDS = [
  { id: 'trip', name: 'A trip', hint: 'Places, days, a journey', suggest: ['grandtour', 'editorial', 'quiet'] },
  { id: 'family', name: 'Family & everyday', hint: 'People, seasons, a year at home', suggest: ['editorial', 'heritage', 'monograph'] },
  { id: 'occasion', name: 'An occasion', hint: 'A wedding, a birthday, a celebration', suggest: ['heritage', 'atelier', 'monograph'] },
  { id: 'portfolio', name: 'My photography', hint: 'Your best photos, shown as work', suggest: ['monograph', 'atelier', 'quiet'] },
];

const FEELS = {
  editorial: { words: ['Warm', 'Magazine', 'Confident'], line: 'Like a travel magazine: big photos, a serif headline, room to breathe.' },
  quiet: { words: ['Quiet', 'Spacious', 'Precise'], line: 'Calm and spare, after Japanese books: photos placed with care, titles on their side.' },
  monograph: { words: ['Gallery', 'Timeless', 'Restrained'], line: 'A photography book from a museum shop: one photo at a time, on white.' },
  grandtour: { words: ['Lavish', 'Colourful', 'Coffee-table'], line: 'A luxury coffee-table book: photos edge to edge, one bold colour, a grand title.' },
  atelier: { words: ['Fashion', 'Stark', 'Graphic'], line: 'A fashion-house book: hard edges, thin capitals, huge numbers.' },
  heritage: { words: ['Collector’s', 'Classic', 'Tactile'], line: 'A collector’s edition: photos mounted on white, on linen-coloured pages.' },
};

/** Colour: each design's own palette, plus three that keep its character. */
const PALETTES = {
  editorial: [
    { name: 'As designed', note: 'Ivory and terracotta', patch: {} },
    { name: 'Stone and olive', patch: { paper: '#EEEBE4', accent: '#4B5549' } },
    { name: 'White and ink', patch: { paper: '#FFFFFF', accent: '#252525' } },
    { name: 'Sand and sea', patch: { paper: '#F3EEE4', accent: '#2F5D73' } },
  ],
  quiet: [
    { name: 'As designed', note: 'Paper and stone', patch: {} },
    { name: 'Warm grey', patch: { paper: '#EEECE7', stone: '#E1DED7' } },
    { name: 'White', patch: { paper: '#FFFFFF', stone: '#F0EFEC' } },
    { name: 'Sumi', note: 'Ink-dark pages', patch: { paper: '#262624', ink: '#E9E6DF', muted: '#9C998F', stone: '#32312E', accent: '#E9E6DF' } },
  ],
  monograph: [
    { name: 'As designed', note: 'Gallery white', patch: {} },
    { name: 'Warm neutral', patch: { paper: '#F4F1EA' } },
    { name: 'Charcoal', note: 'Dark pages', patch: { paper: '#232322', ink: '#E8E6E1', muted: '#9A978F', charcoal: '#141413', onDark: '#E8E6E1', accent: '#E8E6E1' } },
    { name: 'Bone', patch: { paper: '#F1EEE6', charcoal: '#3A3833' } },
  ],
  grandtour: [
    { name: 'As designed', note: 'Lacquer red', patch: {} },
    { name: 'Ink blue', patch: { accent: '#22344F', accentPage: '#22344F' } },
    { name: 'Jade', patch: { accent: '#2F5A4C', accentPage: '#2F5A4C' } },
    { name: 'Ochre', patch: { accent: '#A7782C', accentPage: '#A7782C', onAccent: '#FBF4E6' } },
  ],
  atelier: [
    { name: 'As designed', note: 'Stark white', patch: {} },
    { name: 'Bone', patch: { paper: '#F3F0EA' } },
    { name: 'Black', note: 'Dark pages', patch: { paper: '#111111', ink: '#F2F2F2', muted: '#8E8E8E', accent: '#F2F2F2' } },
    { name: 'Concrete', patch: { paper: '#E4E2DE' } },
  ],
  heritage: [
    { name: 'As designed', note: 'Linen stock', patch: {} },
    { name: 'Sage', patch: { paper: '#DFE4D8', accent: '#3F4D3C' } },
    { name: 'Slate', patch: { paper: '#D9DDE0', accent: '#3B4752' } },
    { name: 'Blush', patch: { paper: '#ECDFD8', accent: '#6E3B34' } },
  ],
};

const WORDS = [
  { id: 'photos', name: 'Photos only', hint: 'A title, then nothing but photos.' },
  { id: 'dates', name: 'Dates under photos', hint: 'Small captions with the date and place.' },
  { id: 'headlines', name: 'Headlines to fill in', hint: 'Places for a headline and captions; ones you leave empty don’t print.' },
  { id: 'story', name: 'Tell the story', hint: 'Headlines, captions and a few lines of text for each chapter.' },
];

const COVERS = [
  { id: 'photo', name: 'Photo to the edge', hint: 'Your best photo, the title over it.' },
  { id: 'plate', name: 'Framed photo', hint: 'A photo set into the cover, the title beneath.' },
  { id: 'type', name: 'Title in colour', hint: 'No photo: the title on the book’s colour.' },
];

const LENGTHS = [
  { id: 'short', name: 'Short', pages: 24, hint: 'The best photos only, more room around each.', spreads: [0, 1, 2, 4, 6, 8, 11, 13, 14] },
  { id: 'comfortable', name: 'Comfortable', pages: 32, hint: 'Suggested for your 41 photos.', spreads: [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 13, 14] },
  { id: 'everything', name: 'Everything', pages: 40, hint: 'Every good photo finds a place.', spreads: SEQUENCE.map((_, i) => i) },
];

const QUESTIONS = [
  { id: 'kind', q: 'What is this book?', hint: 'This only decides which designs we suggest first.' },
  { id: 'feel', q: 'How should it feel?', hint: 'Each design is shown with your photos. You can change anything later.' },
  { id: 'colour', q: 'Choose a colour', hint: 'Every option keeps the design’s character.' },
  { id: 'words', q: 'How much writing?', hint: 'Start with as little as you like; words can be added or removed any time.' },
  { id: 'cover', q: 'Choose a cover', hint: 'Three covers made for this design. Type the title and it appears on them.' },
  { id: 'length', q: 'How long?', hint: 'Page counts are worked out from how many photos you have.' },
  { id: 'summary', q: 'Your book', hint: 'Everything here can still be changed after it’s made.' },
];

// ---------- state ----------

const state = { step: 0, kind: null, feel: null, palette: 0, words: 'headlines', cover: 'photo', length: 'comfortable', title: 'Beijing', subtitle: 'Photographs, November 2026' };
const answered = (id) => ({ kind: state.kind, feel: state.feel, colour: state.feel, words: state.words, cover: state.cover, length: state.length, summary: true })[id];

const identity = (id = state.feel, palette = state.palette) => {
  const I = IDENTITIES[id];
  const p = PALETTES[id][palette]?.patch ?? {};
  return { ...I, colors: { ...I.colors, ...p } };
};

// ---------- rendering helpers ----------

const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

/** One spread of the sample book, with the words setting applied. */
function spreadFor(I, i, words = state.words) {
  const s = SEQUENCE[i], arch = archetype(s.arch);
  const r = resolveSpread(I, arch, arch.pick[I.id], 'A', s);
  const keep = (it) => {
    if (it.kind !== 'text') return true;
    if (words === 'story') return true;
    if (words === 'headlines') return it.role !== 'body';
    if (words === 'dates') return it.role === 'caption' || arch.id === 'title' || arch.id === 'index';
    return arch.id === 'title' || arch.id === 'index';
  };
  return { ...r, items: r.items.filter(keep) };
}
const drawSpread = (I, i, words) => renderSpread(I, spreadFor(I, i, words), { pages: [2 * i + 2, 2 * i + 3], section: SEQUENCE[i].section, bookTitle: state.title }).el;

/** A front cover, drawn as the right page of a spread and cropped to it. */
function drawCover(I, coverId, small = false) {
  const R = { x0: W + 24, x1: 2 * W - 24 };
  const display = I.type.display, big = Math.min(Math.max(display.size, 26), 90);
  const items = [];
  let bg = 'paper';
  const title = (y, color, opts = {}) => ({ kind: 'text', role: 'display', x: R.x0, y, w: R.x1 - R.x0, content: state.title || 'Title', color, size: big, ...opts });
  const sub = (y, color, opts = {}) => ({ kind: 'text', role: 'editorial', x: R.x0, y, w: R.x1 - R.x0, content: state.subtitle, color, ...opts });
  if (coverId === 'photo') {
    items.push({ kind: 'image', photo: 'archWindow', x: W, y: -B, w: W + B, h: H + 2 * B, fill: true });
    items.push(title(250, 'onImage', { anchor: 'bottom' }), sub(256, 'onImage'));
  } else if (coverId === 'plate') {
    items.push({ kind: 'image', photo: 'templeP', x: W + 60, y: 40, w: 120, h: 160 });
    items.push(title(218, 'ink', { align: 'center', size: Math.min(big, 44) }), sub(236, 'muted', { align: 'center' }));
  } else {
    bg = I.colors.accentPage ? 'accentPage' : 'accent';
    const on = I.colors.onAccent ? 'onAccent' : 'paper';
    items.push(title(150, on, { anchor: 'bottom', size: Math.min(big * 1.3, 120) }), sub(160, on));
  }
  const spread = { background: { L: 'transparent', R: bg }, folios: false, items };
  const wrap = el('div', `cover ${small ? 'cover-small' : ''}`);
  const inner = el('div', 'cover-inner');
  inner.append(renderSpread(I, spread).el);
  wrap.append(inner);
  return wrap;
}

// ---------- the question column ----------

function option({ on, name, hint, badge, visual, onClick, cls = '' }) {
  const b = el('button', `opt ${cls} ${on ? 'on' : ''}`);
  b.setAttribute('aria-pressed', on ? 'true' : 'false');
  if (visual) b.append(visual);
  const t = el('span', 'opt-text');
  t.append(el('strong', '', name));
  if (badge) t.append(el('span', 'badge', badge));
  if (hint) t.append(el('span', 'opt-hint', hint));
  b.append(t);
  b.onclick = onClick;
  return b;
}

function questionBody(id) {
  const box = el('div', 'answers');
  if (id === 'kind') {
    box.classList.add('answers-grid');
    for (const k of KINDS) box.append(option({ on: state.kind === k.id, name: k.name, hint: k.hint, onClick: () => answer({ kind: k.id }) }));
  }
  if (id === 'feel') {
    const order = state.kind ? [...KINDS.find((k) => k.id === state.kind).suggest, ...Object.keys(IDENTITIES).filter((x) => !KINDS.find((k) => k.id === state.kind).suggest.includes(x))] : Object.keys(IDENTITIES);
    const suggested = state.kind ? KINDS.find((k) => k.id === state.kind).suggest.slice(0, 2) : [];
    order.forEach((idt) => {
      const I = identity(idt, 0), f = FEELS[idt];
      const v = el('span', 'opt-visual');
      v.append(drawSpread(I, 1, 'headlines'));
      box.append(option({
        on: state.feel === idt, name: I.name, hint: `<span class="tags">${f.words.join(' · ')}</span>${f.line}`,
        badge: suggested.includes(idt) ? `Suggested for ${KINDS.find((k) => k.id === state.kind).name.toLowerCase()}` : null,
        visual: v, cls: 'opt-wide', onClick: () => answer({ feel: idt, palette: 0 }),
      }));
    });
    box.append(el('p', 'more', '<a href="#">See all 35 designs</a> &middot; the full library stays one click away, as it is in the editor today.'));
  }
  if (id === 'colour') {
    box.classList.add('answers-grid');
    PALETTES[state.feel].forEach((p, i) => {
      const I = identity(state.feel, i);
      const sw = el('span', 'swatches');
      for (const c of [I.colors.paper, I.colors.accentPage ?? I.colors.stone ?? I.colors.charcoal ?? I.colors.accent, I.colors.ink]) { const d = el('i'); d.style.background = c; sw.append(d); }
      box.append(option({ on: state.palette === i, name: p.name, hint: p.note ?? '', visual: sw, onClick: () => answer({ palette: i }, false) }));
    });
  }
  if (id === 'words') {
    for (const w of WORDS) box.append(option({ on: state.words === w.id, name: w.name, hint: w.hint, onClick: () => answer({ words: w.id }, false) }));
  }
  if (id === 'cover') {
    const fields = el('div', 'fields');
    for (const [key, label] of [['title', 'Title'], ['subtitle', 'Subtitle']]) {
      const l = el('label', 'field');
      l.append(el('span', '', label));
      const inp = el('input');
      inp.value = state[key];
      inp.oninput = () => { state[key] = inp.value; drawPreview(); drawCoverThumbs(); };
      l.append(inp);
      fields.append(l);
    }
    box.append(fields);
    const grid = el('div', 'answers-covers');
    grid.id = 'cover-grid';
    box.append(grid);
    queueMicrotask(drawCoverThumbs);
  }
  if (id === 'length') {
    for (const l of LENGTHS) box.append(option({ on: state.length === l.id, name: `${l.name} · ${l.pages} pages`, hint: l.hint, badge: l.id === 'comfortable' ? 'Suggested' : null, onClick: () => answer({ length: l.id }, false) }));
  }
  if (id === 'summary') {
    const I = identity();
    const rows = [
      ['kind', 'Book', KINDS.find((k) => k.id === state.kind)?.name ?? '—'],
      ['feel', 'Design', I.name],
      ['colour', 'Colour', PALETTES[state.feel][state.palette].name],
      ['words', 'Writing', WORDS.find((w) => w.id === state.words).name],
      ['cover', 'Cover', `${COVERS.find((c) => c.id === state.cover).name} · “${state.title}”`],
      ['length', 'Length', `${LENGTHS.find((l) => l.id === state.length).name}, ${LENGTHS.find((l) => l.id === state.length).pages} pages`],
    ];
    const dl = el('dl', 'summary');
    for (const [qid, k, v] of rows) {
      const row = el('div', 'summary-row');
      row.append(el('dt', '', k), el('dd', '', v));
      const ch = el('button', 'link', 'Change');
      ch.onclick = () => go(QUESTIONS.findIndex((q) => q.id === qid));
      row.append(ch);
      dl.append(row);
    }
    box.append(dl);
  }
  return box;
}

function drawCoverThumbs() {
  const grid = document.getElementById('cover-grid');
  if (!grid) return;
  grid.replaceChildren();
  const I = identity();
  for (const c of COVERS) {
    const b = option({ on: state.cover === c.id, name: c.name, hint: c.hint, visual: drawCover(I, c.id, true), cls: 'opt-cover', onClick: () => { state.cover = c.id; drawCoverThumbs(); drawPreview(); } });
    grid.append(b);
  }
}

// ---------- the preview column ----------

function drawPreview() {
  const box = document.getElementById('preview');
  box.replaceChildren();
  const q = QUESTIONS[state.step].id;
  // Before a design is picked, preview the top suggestion so the question is never answered blind.
  const shown = state.feel ?? (q === 'feel' ? (KINDS.find((k) => k.id === state.kind)?.suggest[0] ?? 'editorial') : null);
  if (!shown) {
    box.append(el('div', 'preview-empty', 'Your book appears here as you answer. Every page uses your own photos.'));
    return;
  }
  const I = state.feel ? identity() : identity(shown, 0), len = LENGTHS.find((l) => l.id === state.length);
  const head = el('div', 'preview-head');
  head.append(el('strong', '', `${I.name}`), el('span', '', state.feel ? ` · ${PALETTES[state.feel][state.palette].name} · ${len.pages} pages` : ' · previewing the top suggestion; pick any design on the left'));
  box.append(head);
  const stage = el('div', 'stage');
  if (q === 'cover' || q === 'summary') {
    const c = drawCover(I, state.cover);
    c.classList.add('cover-large');
    stage.append(c);
  } else {
    const which = q === 'words' ? 6 : q === 'length' ? 9 : 1;
    stage.append(drawSpread(I, which));
  }
  box.append(stage);
  const strip = el('div', 'strip');
  for (const i of len.spreads) {
    const t = el('div', 'thumb');
    t.append(drawSpread(I, i));
    strip.append(t);
  }
  box.append(el('div', 'strip-label', `The whole book · ${len.spreads.length} spreads`), strip);
}

// ---------- flow ----------

function answer(patch, advance = true) {
  Object.assign(state, patch);
  draw();
  if (advance) setTimeout(() => go(state.step + 1), 180);
}
function go(i) {
  state.step = Math.max(0, Math.min(QUESTIONS.length - 1, i));
  draw();
  document.querySelector('.questions').scrollTop = 0;
}

function draw() {
  const q = QUESTIONS[state.step];
  const col = document.getElementById('question');
  col.replaceChildren();
  const prog = el('div', 'progress');
  QUESTIONS.forEach((x, i) => {
    const d = el('button', `dot ${i === state.step ? 'now' : ''} ${i < state.step ? 'done' : ''}`);
    d.title = x.q;
    d.disabled = i > state.step && !QUESTIONS.slice(0, i).every((y) => answered(y.id));
    d.onclick = () => go(i);
    prog.append(d);
  });
  col.append(prog, el('div', 'count', state.step < QUESTIONS.length - 1 ? `Question ${state.step + 1} of ${QUESTIONS.length - 1}` : 'Almost done'));
  col.append(el('h1', '', q.q), el('p', 'hint', q.hint), questionBody(q.id));
  const nav = el('div', 'nav');
  const back = el('button', 'btn', 'Back');
  back.disabled = state.step === 0;
  back.onclick = () => go(state.step - 1);
  const last = state.step === QUESTIONS.length - 1;
  const next = el('button', 'btn btn-primary', last ? 'Create my book' : 'Next');
  next.disabled = !answered(q.id);
  next.onclick = () => (last ? alert('In the app this creates the book and opens the editor.') : go(state.step + 1));
  nav.append(back, next);
  col.append(nav);
  drawPreview();
}

draw();
