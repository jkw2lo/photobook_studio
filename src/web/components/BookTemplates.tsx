import { useMemo, useState } from 'react';
import {
  ADDON_CATEGORIES, BACK_PAGES, BOOK_TEMPLATES, BOOK_THEMES, COVER_TEMPLATES, FRONT_PAGES, MM_PER_PT, PAGE_ADDONS, STYLE_PRESETS, addTextPage, addonElements, artEffect, applyBookTemplate, applyCoverTemplate,
  applyPageAddon, bookTemplate, changeTheme, chapterDateRanges, clearPlaceholders, currentOptions, decorateBook, hasChapters, insertAddonSpread, isPrintable, pageAddon, photoDays, placeholderCount, removeBookTemplate, removeTextPages,
  scalePath, shapeDef, textPages, typePack,
  type AddonCategory, type BookDocument, type BookTemplateOptions, type BookTheme, type CaptionChoice, type Element, type PageAddon, type RemovalReport, type TextPage,
} from '../../core';
import { useEditor } from '../store';
import { TitleFields } from './BookPanel';
import { TemplateStrip } from './BookPreview';
import { Icon } from './Icon';

// The book template in use and what can be changed about it (Layout › Templates), and page add-ons
// (contents, text sections, quotes, openers… in the spread panel). Choosing a template: see Setup.

/** Elements drawn small and simplified: text as real type, shapes as paths, frames as grey boxes. */
function MiniElements({ elements, offsetX = 0 }: { elements: Element[]; offsetX?: number }) {
  return (
    <>
      {elements.map((e) => {
        const x0 = e.xMm - offsetX;
        if (e.type === 'image') return <rect key={e.id} x={x0} y={e.yMm} width={e.widthMm} height={e.heightMm} fill="#c9ccd3" />;
        if (e.type === 'calendar') {
          return (
            <g key={e.id} transform={`translate(${x0} ${e.yMm})`} fill={e.color}>
              {Array.from({ length: 21 }, (_, i) => <circle key={i} cx={(e.widthMm / 7) * ((i % 7) + 0.5)} cy={e.heightMm * 0.42 + (e.widthMm / 7) * Math.floor(i / 7)} r={e.widthMm / 40} fill={i % 7 > 1 && i % 7 < 5 && i < 14 ? e.accent : e.color} />)}
            </g>
          );
        }
        if (e.type === 'shape') {
          const def = shapeDef(e.shape);
          return <path key={e.id} d={scalePath(def.d, e.widthMm, e.heightMm)} transform={`translate(${x0} ${e.yMm})`} fill={e.fill} opacity={e.opacity} fillRule={def.evenOdd ? 'evenodd' : 'nonzero'} />;
        }
        const size = e.fontSizePt * MM_PER_PT;
        const tx = e.align === 'left' ? x0 : e.align === 'right' ? x0 + e.widthMm : x0 + e.widthMm / 2;
        const lines = (e.uppercase ? e.text.toUpperCase() : e.text).split('\n').slice(0, 14);
        return (
          <g key={e.id}>
            {lines.map((l, i) => (
              <text
                key={i} x={tx} y={e.yMm + size * (0.9 + i * e.lineHeight)} fontSize={size} fill={e.color} fontFamily={`'${e.fontFamily}'`} fontWeight={e.fontWeight}
                fontStyle={e.italic ? 'italic' : undefined} letterSpacing={e.letterSpacingEm ? `${e.letterSpacingEm}em` : undefined}
                textAnchor={e.align === 'left' ? 'start' : e.align === 'right' ? 'end' : 'middle'}
              >
                {l.length > 60 ? `${l.slice(0, 58)}…` : l}
              </text>
            ))}
          </g>
        );
      })}
    </>
  );
}

// ---- the template panel ----------------------------------------------------------------------------

const browse = (step: string, build = false) => useEditor.setState({ setup: { mode: 'browse', step, build } });

/** Say what taking text pages out did. */
function reportRemoval(r: RemovalReport) {
  const parts = [`${r.removed} text page${r.removed === 1 ? '' : 's'} removed`];
  if (r.filled) parts.push(`${r.filled} now hold${r.filled === 1 ? 's' : ''} photos`);
  if (r.dropped) parts.push(`the book is ${r.dropped} pages shorter`);
  if (r.blank) parts.push(`${r.blank} left blank for want of photos (Draft › Regenerate spaces them out)`);
  if (r.locked) parts.push(`${r.locked} on locked spreads kept`);
  useEditor.getState().toast(r.removed ? 'success' : 'info', `${parts.join(' · ')}. ⌘Z to go back.`);
}

function removePages(pages: TextPage[], label: string) {
  const st = useEditor.getState();
  let report: RemovalReport | null = null;
  const ok = st.run(label, (d) => {
    const res = removeTextPages(d, st.assets, pages);
    report = res.report;
    return res.doc;
  });
  if (!ok || !report) return;
  const { doc, currentSpread } = useEditor.getState();
  if (doc && currentSpread >= doc.spreads.length) st.goToSpread(doc.spreads.length - 1);
  reportRemoval(report);
}

/** On a spread with a page of words: what it is, and a way to take it out. */
export function TextPageNotice({ spreadId }: { spreadId: string }) {
  const doc = useEditor((s) => s.doc)!;
  const pages = useMemo(() => textPages(doc).filter((p) => p.spreadId === spreadId && !p.locked), [doc, spreadId]);
  if (!pages.length) return null;
  return (
    <div className="text-page-list">
      {pages.map((p) => (
        <div key={p.side} className="text-page">
          <Icon name="text" size={13} />
          <span className="ellipsis">Page {p.pageNumber} · {p.name}</span>
          <button className="btn btn-small" onClick={() => removePages([p], `Remove ${p.name}`)} title="Take this page of text out; its space goes to photos">Remove</button>
        </div>
      ))}
    </div>
  );
}

/** Layout › Templates: the template in use and everything about it that can be changed. */
export function BookTemplatePanel() {
  const doc = useEditor((s) => s.doc)!;
  const assets = useEditor((s) => s.assets);
  const usable = assets.some((a) => !a.excluded && !a.missing);
  const t = bookTemplate(doc.template);
  const o = useMemo(() => currentOptions(doc), [doc]);
  const pages = useMemo(() => textPages(doc), [doc]);
  const chapters = useMemo(() => hasChapters(assets), [assets]);
  const waiting = useMemo(() => placeholderCount(doc), [doc]);
  const st = useEditor.getState();
  const redraft = (label: string, options: Partial<BookTemplateOptions>) => {
    if (t) st.run(label, (d) => applyBookTemplate(d, assets, t.id, { options: { ...currentOptions(d), ...options }, seed: d.generation?.settings.seed }).doc);
  };
  /** A change to the pages as they are, remembering the choice. */
  const adjust = (label: string, options: Partial<BookTemplateOptions>, fn: (d: BookDocument) => BookDocument) =>
    st.run(label, (d) => fn({ ...d, templateOptions: { ...currentOptions(d), ...options } }));
  const remove = () => {
    if (st.run('Remove template', (d) => removeBookTemplate(d, assets).doc)) {
      st.goToSpread(1);
      st.toast('success', 'Template removed — colours, decorations and text pages included. ⌘Z to bring it back.');
    }
  };
  const addable = [...FRONT_PAGES, ...BACK_PAGES].filter((id) => !pages.some((p) => p.addonId === id) && (chapters || (id !== 'contents' && id !== 'itinerary')));
  const openers = pages.filter((p) => p.name.startsWith('Chapter page'));
  const add = (id: string) => {
    let at = 0;
    const ok = st.run(`Add ${pageAddon(id)?.name ?? 'page'}`, (d) => {
      const res = addTextPage(d, assets, id);
      at = res.spreadIndex;
      return res.doc;
    });
    if (ok) st.goToSpread(at);
  };

  return (
    <div className="stack">
      {t ? (
        <div className="current-template">
          <div className="current-template-preview"><TemplateStrip doc={doc} assets={assets} width={334} /></div>
          <strong className="ellipsis">{o.name ?? t.name}</strong>
          <span className="muted small">{t.description}</span>
            <div className="row">
              <button className="btn btn-small" disabled={!usable} onClick={() => browse('template', true)} title="Pick and choose its features: kinds of page, spacing, writing, decorations">Customise…</button>
              <button className="btn btn-small btn-primary" disabled={!usable} onClick={() => browse('template')}>Change…</button>
              <button className="btn btn-small" onClick={remove} title="Take the template off: its colours, type, decorations and text pages go, and the photos are drafted again plainly">Remove</button>
            </div>
        </div>
      ) : (
        <div className="current-template">
          <strong>No template</strong>
          <span className="muted small">Browse {BOOK_TEMPLATES.length} designs and see each one with your own photos before you pick.</span>
          <div className="row">
            <button className="btn btn-primary" disabled={!usable} onClick={() => browse('template')}><Icon name="eye" /> Browse templates</button>
            <button className="btn" disabled={!usable} onClick={() => browse('template', true)}><Icon name="sliders" /> Build your own</button>
          </div>
          {!usable && <span className="muted small">Import photos in the library first.</span>}
        </div>
      )}

      <div className="section-title">Theme</div>
      <div className="theme-dots">
        {BOOK_THEMES.map((th) => <ThemeDot key={th.id} theme={th} on={doc.style.themeId === th.id} onClick={() => st.run(`Theme: ${th.name}`, (d) => changeTheme(d, th.id, o.tint))} />)}
      </div>
      <label className="field check">
        <input type="checkbox" checked={o.tint} onChange={(e) => adjust('Theme photo tint', { tint: e.target.checked }, (d) => (d.style.themeId ? changeTheme({ ...d, grade: e.target.checked ? d.grade : undefined }, d.style.themeId, e.target.checked) : { ...d, grade: e.target.checked ? d.grade : undefined }))} />
        <span>Tint photos to match the theme</span>
      </label>

      {t && (
        <>
          <div className="section-title">Design</div>
          <div className="field-row">
            <label className="field">
              <span>Layout style (redrafts)</span>
              <select value={doc.style.presetId} onChange={(e) => redraft('Change style', { stylePresetId: e.target.value })}>
                {doc.style.mix && <option value={doc.style.presetId}>Your mix</option>}
                {STYLE_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Cover</span>
              <select value={doc.cover?.layout?.spread ?? ''} disabled={doc.cover?.locked} onChange={(e) => adjust('Change cover layout', { cover: e.target.value }, (d) => applyCoverTemplate(d, e.target.value, st.assetMap, assets.filter((a) => !a.excluded && !a.missing)))}>
                <CoverOptions />
              </select>
            </label>
          </div>
          {t.decor.length > 0 && (
            <label className="field check">
              <input type="checkbox" checked={o.decor.length > 0} onChange={(e) => adjust('Page decorations', { decor: e.target.checked ? t.decor : [] }, (d) => decorateBook(d, e.target.checked ? t.decor : []))} />
              <span>Page decorations ({decorLabel(t.decor)})</span>
            </label>
          )}
          <label className="field check" title="Pale words show where text goes. They never print until you type over them.">
            <input type="checkbox" checked={!!o.headlines} onChange={(e) => (e.target.checked ? redraft('Headline placeholders', { headlines: true }) : adjust('Remove placeholders', { headlines: false }, clearPlaceholders))} />
            <span>Places for headlines and captions</span>
          </label>
          {waiting > 0 && <p className="muted small">{waiting} still to fill in. Double-click one to write; the rest won’t print.</p>}
          <div className="field">
            <span>Captions (redrafts unlocked pages)</span>
            <div className="seg seg-wide">
              {CAPTION_CHOICES.map((c) => <button key={c.id} className={o.captions === c.id ? 'on' : ''} onClick={() => redraft('Captions', { captions: c.id })}>{c.name}</button>)}
            </div>
          </div>
        </>
      )}

      <div className="row between">
        <div className="section-title">Text pages {pages.length > 0 && <span className="muted">· {pages.length}</span>}</div>
        {pages.length > 1 && <button className="link small" onClick={() => removePages(pages, 'Remove text pages')}>Remove all</button>}
      </div>
      {pages.length > 0 ? (
        <div className="text-page-list">
          {pages.map((p) => (
            <div key={`${p.spreadId}${p.side}`} className="text-page">
              <button className="link small" onClick={() => st.goToSpread(p.spreadIndex)} title="Show this page">p. {p.pageNumber}</button>
              <span className="ellipsis">{p.name}</span>
              {p.locked ? <Icon name="lock" size={12} /> : <button className="icon-btn" onClick={() => removePages([p], `Remove ${p.name}`)} title={`Remove “${p.name}”; its space goes to photos`} aria-label={`Remove ${p.name}`}><Icon name="trash" size={13} /></button>}
            </div>
          ))}
        </div>
      ) : <p className="muted small">None. The book is a title page and photos.</p>}
      <div className="chip-row">
        {addable.map((id) => <button key={id} className="chip" onClick={() => add(id)} title={pageAddon(id)?.description}>+ {pageAddon(id)?.name}</button>)}
        {t && chapters && !openers.length && <button className="chip" onClick={() => redraft('Chapter pages', { chapterPages: true })} title="A title page for every chapter (redrafts unlocked pages)">+ Chapter pages</button>}
      </div>

      <div className="section-title">Title</div>
      <TitleFields />
    </div>
  );
}

export const CAPTION_CHOICES: { id: CaptionChoice; name: string; description: string }[] = [
  { id: 'none', name: 'None', description: 'No words under photos.' },
  { id: 'date', name: 'Dates', description: 'The day each photo was taken.' },
  { id: 'write', name: 'Short', description: 'A line under photos for you to write.' },
  { id: 'long', name: 'Long', description: 'Some pages with a paragraph for you to write.' },
];

/** The cover designs, for a menu. */
export function CoverOptions({ prefix = '' }: { prefix?: string }) {
  return (
    <>
      {(['coffee', undefined] as const).map((g) => (
        <optgroup key={g ?? 'classic'} label={g ? 'Coffee table' : 'Classic'}>
          {COVER_TEMPLATES.filter((c) => c.group === g).map((c) => <option key={c.id} value={c.id}>{prefix}{c.name}</option>)}
        </optgroup>
      ))}
    </>
  );
}

const DECOR_NAMES: Record<string, string> = { tape: 'tape', prints: 'instant prints', arches: 'arches', rounded: 'rounded photos', circles: 'round photos', ovals: 'oval photos', keyline: 'page frame', corners: 'corners', block: 'colour panels', film: 'sprocket holes', bw: 'black-and-white pages' };
export const decorLabel = (kinds: string[]) => kinds.map((k) => DECOR_NAMES[k] ?? (k.startsWith('folio:') ? 'page numbers' : k.startsWith('art:') ? `${artEffect(k.slice(4))?.name.toLowerCase() ?? 'art'} photos` : 'pattern')).join(', ');

export function ThemeDot({ theme, on, onClick }: { theme: BookTheme; on: boolean; onClick: () => void }) {
  const title = typePack(theme.typePack).roles.title;
  return (
    <button className={`theme-dot ${on ? 'on' : ''}`} onClick={onClick} title={theme.name} aria-label={theme.name} aria-pressed={on}>
      <span className="theme-dot-face" style={{ background: theme.background, color: theme.textColor, fontFamily: `'${title.family}'`, fontWeight: title.weight }}>
        Aa<i style={{ background: theme.accent }} />
      </span>
    </button>
  );
}

// ---- page add-ons ----------------------------------------------------------------------------------

type Target = 'left' | 'right' | 'new';

export function PageAddonsSection({ spreadIndex }: { spreadIndex: number }) {
  const doc = useEditor((s) => s.doc)!;
  const assets = useEditor((s) => s.assetMap);
  const n = doc.spreads.length;
  const spread = doc.spreads[spreadIndex];
  const canLeft = isPrintable(spreadIndex, 'left', n);
  const canRight = isPrintable(spreadIndex, 'right', n);
  const [cat, setCat] = useState<AddonCategory>('front');
  const [target, setTarget] = useState<Target>('new');
  const effective: Target = (target === 'left' && !canLeft) || (target === 'right' && !canRight) ? 'new' : target;
  const dates = useMemo(() => chapterDateRanges(doc, assets), [doc, assets]);
  const allAssets = useEditor((s) => s.assets);
  const days = useMemo(() => photoDays(allAssets.filter((a) => !a.excluded && !a.missing)), [doc, allAssets]);

  const add = (a: PageAddon) => {
    const st = useEditor.getState();
    if (effective === 'new') {
      // Front matter reads best on the left of a new spread; most others on the right.
      const side = a.category === 'front' || a.id === 'notes' ? 'left' : 'right';
      if (st.run(`Add page: ${a.name}`, (d) => insertAddonSpread(d, spreadIndex, { [side]: a.id }, { chapterDates: dates, photoDays: days }))) st.goToSpread(Math.min(spreadIndex + 1, n - 1));
    } else st.run(`Page: ${a.name}`, (d) => applyPageAddon(d, spreadIndex, effective, a.id, { chapterDates: dates, photoDays: days }));
  };

  return (
    <div className="stack">
      <div className="field">
        <span>Put it on</span>
        <div className="seg seg-wide">
          <button className={effective === 'new' ? 'on' : ''} onClick={() => setTarget('new')} title="Insert a new spread after this one">New spread</button>
          <button className={effective === 'left' ? 'on' : ''} disabled={!canLeft || spread.locked} onClick={() => setTarget('left')} title="Replace what is on the left page">Left page</button>
          <button className={effective === 'right' ? 'on' : ''} disabled={!canRight || spread.locked} onClick={() => setTarget('right')} title="Replace what is on the right page">Right page</button>
        </div>
      </div>
      <div className="seg seg-wide">
        {ADDON_CATEGORIES.map((c) => (
          <button key={c.id} className={cat === c.id ? 'on' : ''} onClick={() => setCat(c.id)}>{c.label}</button>
        ))}
      </div>
      <div className="addon-cards">
        {PAGE_ADDONS.filter((a) => a.category === cat).map((a) => (
          <button key={a.id} className="addon-card" onClick={() => add(a)} title={a.description}>
            <AddonPreview doc={doc} addon={a} />
            <span className="small">{a.name}</span>
          </button>
        ))}
      </div>
      <p className="muted small">
        {effective === 'new' ? 'Adds two pages after this spread.' : `Replaces what is on the ${effective} page (locked items stay; the caption band goes on top).`} The contents page keeps its chapters and page numbers up to date. Regenerating the draft replaces unlocked pages — lock a spread to keep it.
      </p>
    </div>
  );
}

function AddonPreview({ doc, addon }: { doc: BookDocument; addon: PageAddon }) {
  const els = useMemo(() => addonElements(doc, addon, 'right'), [doc.style, doc.settings, doc.title, doc.subtitle, doc.chapters, addon]); // eslint-disable-line react-hooks/exhaustive-deps
  const W = doc.settings.trimWidthMm;
  const H = doc.settings.trimHeightMm;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="addon-preview" aria-hidden>
      <rect width={W} height={H} fill={doc.style.background} />
      <MiniElements elements={els.map((e) => (e.type === 'text' && e.auto ? { ...e, text: e.auto === 'toc' ? (doc.chapters.map((c) => c.title).join('\n') || 'Chapter one\nChapter two\nChapter three') : (doc.chapters.map((_, i) => String(3 + i * 6)).join('\n') || '3\n9\n15') } : e))} offsetX={W} />
    </svg>
  );
}
