import { IDENTITIES } from './data/identities.js';
import { ARCHETYPES, archetype, resolveSpread } from './layouts.js';
import { SEQUENCE, BOOK_TITLE } from './books.js';
import { NOTES, PRINCIPLES } from './notes.js';

const VIEWS = [
  ['book', 'Books'],
  ['compare', 'Compare'],
  ['explore', 'Explorations'],
  ['principles', 'Principles & review'],
];
const SETS = [['A', 'Reference photos'], ['B', 'Other orientations'], ['C', 'With a square']];
const main = document.getElementById('main');
const guidesBox = document.getElementById('guides');

function route() {
  const [view = 'book', a, b] = location.hash.replace(/^#\/?/, '').split('/');
  return { view, a, b };
}
const go = (hash) => { location.hash = hash; };
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

function pill(label, active, onClick) {
  const b = el('button', `pill${active ? ' on' : ''}`, label);
  b.onclick = onClick;
  return b;
}

function spreadFigure(I, arch, variantId, setKey, opts = {}) {
  const spread = resolveSpread(I, arch, variantId, setKey, opts.override);
  const { el: sp, flags } = renderSpread(I, spread, { guides: guidesBox.checked, ...opts });
  const fig = el('figure', 'fig');
  fig.append(sp);
  if (opts.caption !== false) {
    const cap = el('figcaption', 'figcap');
    cap.append(el('span', 'code', arch.code));
    cap.append(el('span', 'name', `${opts.label ?? arch.name}`));
    cap.append(el('span', 'variant', spread.variant.name));
    if (spread.overflow) cap.append(el('span', 'flag', `${spread.overflow} photo to the overflow tray`));
    for (const f of flags) cap.append(el('span', 'flag', f));
    fig.append(cap);
  }
  return fig;
}

let renderSpread;

function renderBook(identityId = 'editorial') {
  const I = IDENTITIES[identityId];
  main.replaceChildren();
  const head = el('section', 'head');
  const ids = el('div', 'pills');
  for (const id of Object.values(IDENTITIES)) ids.append(pill(id.name, id.id === I.id, () => go(`book/${id.id}`)));
  ids.append(el('span', 'pill-note', 'First three: Phase 1 · last three: luxury coffee-table, after review'));
  head.append(ids, el('p', 'lede', I.character));
  main.append(head);

  // Rhythm strip: the whole sequence small, as when flipping through the book.
  const strip = el('section', 'strip');
  SEQUENCE.forEach((s, i) => {
    const arch = archetype(s.arch);
    const spread = resolveSpread(I, arch, arch.pick[I.id], 'A', s);
    const { el: sp } = renderSpread(I, spread, { pages: [2 * i + 2, 2 * i + 3], section: s.section, bookTitle: BOOK_TITLE });
    const a = el('a', 'thumb');
    a.href = `#book/${I.id}`;
    a.onclick = (e) => { e.preventDefault(); document.getElementById(`s${i}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
    a.append(sp, el('span', '', `${String(i + 1).padStart(2, '0')} ${arch.name}`));
    strip.append(a);
  });
  main.append(strip);

  SEQUENCE.forEach((s, i) => {
    const arch = archetype(s.arch);
    const row = el('section', 'row');
    row.id = `s${i}`;
    row.append(spreadFigure(I, arch, arch.pick[I.id], 'A', {
      pages: [2 * i + 2, 2 * i + 3], section: s.section, bookTitle: BOOK_TITLE, override: s,
      label: `${String(i + 1).padStart(2, '0')} · ${arch.name}`,
    }));
    row.append(notesFor(I, arch));
    main.append(row);
  });
}

function notesFor(I, arch) {
  const box = el('aside', 'notes');
  box.append(el('p', 'purpose', arch.purpose));
  const n = NOTES[`${I.id}:${arch.id}`];
  if (n) box.append(el('div', 'critique', n));
  return box;
}

function renderCompare(archId = ARCHETYPES[1].id, setKey = 'A') {
  const arch = archetype(archId) ?? ARCHETYPES[0];
  main.replaceChildren();
  const head = el('section', 'head');
  const list = el('div', 'pills');
  for (const a of ARCHETYPES) list.append(pill(`<b>${a.code}</b> ${a.name}`, a.id === arch.id, () => go(`compare/${a.id}/${setKey}`)));
  const sets = el('div', 'pills small');
  for (const [k, label] of SETS) if (arch.photos[k]) sets.append(pill(label, k === setKey, () => go(`compare/${arch.id}/${k}`)));
  head.append(list, el('p', 'lede', `${arch.purpose} The same photographs in each identity; switch the photo set to see how each layout copes with other shapes.`), sets);
  main.append(head);
  for (const I of Object.values(IDENTITIES)) {
    const row = el('section', 'row');
    row.append(spreadFigure(I, arch, arch.pick[I.id], setKey, { label: I.name }));
    row.append(notesFor(I, arch));
    main.append(row);
  }
}

function renderExplore(identityId = 'editorial') {
  const I = IDENTITIES[identityId];
  main.replaceChildren();
  const head = el('section', 'head');
  const ids = el('div', 'pills');
  for (const id of Object.values(IDENTITIES)) ids.append(pill(id.name, id.id === I.id, () => go(`explore/${id.id}`)));
  head.append(ids, el('p', 'lede', 'Alternatives tried before committing, shown in the selected identity. Each carries a verdict: rejected, or kept as an alternative for the library.'));
  main.append(head);
  for (const arch of ARCHETYPES) {
    for (const ex of arch.explorations) {
      const row = el('section', 'row');
      row.append(spreadFigure(I, arch, ex.id, 'A', { label: `${arch.name}: ${ex.name}` }));
      const box = el('aside', 'notes');
      box.append(el('p', `verdict v-${ex.verdict}`, ex.verdict === 'rejected' ? 'Rejected' : 'Kept as an alternative'));
      box.append(el('div', 'critique', `<p>${ex.why}</p>`));
      row.append(box);
      main.append(row);
    }
  }
}

function renderPrinciples() {
  main.replaceChildren(el('article', 'prose', PRINCIPLES));
}

async function draw() {
  ({ renderSpread } = await import('./render.js'));
  const { view, a, b } = route();
  const nav = document.getElementById('views');
  nav.replaceChildren(...VIEWS.map(([id, label]) => pill(label, id === view, () => go(id))));
  if (view === 'compare') renderCompare(a, b);
  else if (view === 'explore') renderExplore(a);
  else if (view === 'principles') renderPrinciples();
  else renderBook(a);
}

window.addEventListener('hashchange', () => { draw(); window.scrollTo(0, 0); });
guidesBox.addEventListener('change', draw);
draw();
