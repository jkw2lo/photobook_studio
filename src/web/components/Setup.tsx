import { useDeferredValue, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  BOOK_TEMPLATES, BOOK_THEMES, COVER_TEMPLATES, MIX_STYLE, OWN_TEMPLATE, POSTER_TEMPLATES, STYLE_PRESETS, TEMPLATE_CATEGORIES, WORD_CHOICES, applyBookTemplate, applyPosterTemplate, binding, bookTemplate,
  changeTheme, curatePool, currentOptions, evenPageCount, generatePoster, hasChapters, mixFromStyle, setSurfaceBackground, setTitle, suggestPageCount, templateOptions, textPages, wordOptions,
  type BookDocument, type BookTemplateOptions, type CollageSettings, type PhotoAsset, type SavedTemplate,
} from '../../core';
import { api, thumbUrl } from '../api';
import { useEditor } from '../store';
import { BookPages, Surface, TemplateStrip, usePreviews } from './BookPreview';
import { CAPTION_CHOICES, decorLabel } from './BookTemplates';
import { Builder, Check, TextPageChecks } from './Builder';
import { FolderPicker } from './FolderPicker';
import { Icon } from './Icon';
import { initialCollageSettings } from './PosterUI';

// Guided setup for a new project (photos → style → template → theme → words), and the same thing
// opened later to browse templates. It sits over the pages and the side panel but leaves the
// library in view. Every choice is previewed with your own photos; nothing changes until the end.

const close = () => useEditor.setState({ setup: null });

export function Setup() {
  const poster = useEditor((s) => s.doc?.settings.product === 'poster');
  return poster ? <PosterSetup /> : <BookSetup />;
}

const isUsable = (a: PhotoAsset) => !a.excluded && !a.missing && !a.exactDuplicateOf;

interface Step {
  id: string;
  label: string;
  heading: string;
  hint: string;
}

function Shell({ steps, step, onStep, ready, finish, finishLabel, options, preview, guided }: {
  steps: Step[];
  step: string;
  onStep: (id: string) => void;
  /** There are photos, so every step can be visited. */
  ready: boolean;
  finish: () => void;
  finishLabel: string;
  options: ReactNode;
  preview: ReactNode;
  guided: boolean;
}) {
  const i = Math.max(0, steps.findIndex((s) => s.id === step));
  const last = i === steps.length - 1;
  const photos = step === 'photos';
  useEffect(() => {
    if (guided) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [guided]);
  // Open each step with the current choice in view.
  useEffect(() => {
    document.querySelector('.setup-options .choice.on')?.scrollIntoView({ block: 'nearest' });
  }, [step]);
  return (
    <div className="setup" role="dialog" aria-label={guided ? 'Set up' : 'Templates'}>
      <div className="setup-head">
        {guided && <a className="icon-btn" href="#/" title="All books"><Icon name="back" /></a>}
        <ol className="setup-steps">
          {steps.map((s, k) => (
            <li key={s.id}>
              <button className={`${k === i ? 'on' : ''} ${k < i ? 'done' : ''}`} aria-current={k === i ? 'step' : undefined} disabled={!ready && k > 0} onClick={() => onStep(s.id)}>
                <span className="setup-num">{guided && k < i ? <Icon name="check" size={11} /> : k + 1}</span> {s.label}
              </button>
            </li>
          ))}
        </ol>
        <button className={guided ? 'link small' : 'icon-btn'} onClick={close} aria-label={guided ? undefined : 'Close'}>{guided ? 'Skip — I’ll do it myself' : <Icon name="x" />}</button>
      </div>
      <div className={`setup-body ${photos ? 'setup-body-single' : ''}`}>
        <div className="setup-options" key={step}>
          <div>
            <h3>{steps[i].heading}</h3>
            <p className="muted">{steps[i].hint}</p>
          </div>
          {options}
        </div>
        {!photos && <div className="setup-preview">{preview}</div>}
      </div>
      <div className="setup-foot">
        <button className="btn" disabled={i === 0} onClick={() => onStep(steps[i - 1].id)}><Icon name="left" size={13} /> Back</button>
        <span className="muted small">{guided ? `Step ${i + 1} of ${steps.length}` : 'Replaces unlocked pages. ⌘Z brings them back.'}</span>
        <div className="row">
          {!last && <button className={`btn ${guided ? 'btn-primary' : ''}`} disabled={!ready} onClick={() => onStep(steps[i + 1].id)}>Next: {steps[i + 1].label} <Icon name="right" size={13} /></button>}
          {(last || !photos) && <button className={`btn ${last || !guided ? 'btn-primary' : ''}`} disabled={!ready} onClick={finish}>{last || !guided ? finishLabel : 'Finish now'}</button>}
        </div>
      </div>
    </div>
  );
}

function PhotosStep({ what }: { what: string }) {
  const assets = useEditor((s) => s.assets);
  const job = useEditor((s) => s.importJob);
  const [picking, setPicking] = useState(false);
  const usable = assets.filter(isUsable);
  const running = job && (job.status === 'scanning' || job.status === 'running');
  const SHOWN = 35;
  return (
    <>
      <div className={`setup-drop ${usable.length ? 'compact' : ''}`}>
        <Icon name="image" size={26} />
        {usable.length > 0 && <strong>{usable.length} photo{usable.length === 1 ? '' : 's'} ready</strong>}
        <button className={`btn ${usable.length ? '' : 'btn-primary'}`} disabled={!!running} onClick={() => setPicking(true)}><Icon name="plus" /> {usable.length ? 'Add more photos' : 'Add photos'}</button>
        {running && <span className="muted small">{job.status === 'scanning' ? 'Looking through the folder…' : `Reading ${job.processed} of ${job.total}`}</span>}
        <span className="muted small">{usable.length ? 'In the library on the left, hide the ones you don’t want and star the ones that must be in.' : 'Pick a folder. Your photos stay where they are and never leave this computer.'}</span>
      </div>
      {usable.length > 0 && (
        <div className="setup-thumbs">
          {usable.slice(0, SHOWN).map((a) => <img key={a.id} src={thumbUrl(a.id)} alt="" />)}
          {usable.length > SHOWN && <span className="setup-more">+{usable.length - SHOWN}</span>}
        </div>
      )}
      {picking && (
        <FolderPicker
          title={`Photos for this ${what}`} action="Import this folder" offerLink
          onCancel={() => setPicking(false)}
          onChoose={(folder, link) => {
            setPicking(false);
            void useEditor.getState().startImport(folder, { link });
          }}
        />
      )}
    </>
  );
}

/** A choice with a live preview on it. */
function Choice({ on, onClick, name, description, badge, children }: { on: boolean; onClick: () => void; name: string; description?: string; badge?: string; children: ReactNode }) {
  return (
    <button className={`choice ${on ? 'on' : ''}`} aria-pressed={on} onClick={onClick}>
      <div className="choice-preview">{children}</div>
      <span className="choice-name"><strong>{name}</strong>{badge && <em>{badge}</em>}</span>
      {description && <span className="muted small">{description}</span>}
    </button>
  );
}

// ---- books -----------------------------------------------------------------------------------------

const BOOK_STEPS: Step[] = [
  { id: 'photos', label: 'Photos', heading: 'Start with your photos', hint: 'The book is designed around them, so the next steps show you the real thing.' },
  { id: 'style', label: 'Style', heading: 'How should photos be arranged?', hint: 'This sets how many go on a page and how they sit.' },
  { id: 'template', label: 'Template', heading: 'Pick a design', hint: 'Each one is shown with your photos. None of them add pages of text unless you ask.' },
  { id: 'theme', label: 'Theme', heading: 'Choose colours and type', hint: 'Any theme works with any design.' },
  { id: 'words', label: 'Words', heading: 'How much writing?', hint: 'Start with as little as you like. You can add or remove text pages any time.' },
];

/** A spread-out handful of photos: enough to show a design, quick to draft. */
function sample(assets: PhotoAsset[], n: number): PhotoAsset[] {
  const usable = assets.filter(isUsable);
  return usable.length <= n ? usable : Array.from({ length: n }, (_, i) => usable[Math.floor((i * usable.length) / n)]);
}

interface BookChoice {
  templateId: string;
  /** The saved template it came from. */
  savedId?: string;
  options: BookTemplateOptions;
  pages: number;
  title: string;
  subtitle: string;
}

/** A template of your own, starting from what is chosen now. */
function ownFrom(c: BookChoice): BookChoice {
  const o = c.options;
  return { ...c, templateId: OWN_TEMPLATE.id, options: { ...o, stylePresetId: MIX_STYLE, mix: o.stylePresetId === MIX_STYLE && o.mix ? o.mix : mixFromStyle(o.stylePresetId) } };
}

/** Deleting a saved template asks once: it can't be undone. Books made with it are not affected. */
function DeleteSaved({ name, onDelete }: { name: string; onDelete: () => void }) {
  const [sure, setSure] = useState(false);
  return sure
    ? <span className="row small">Delete for good? <button className="link small danger" onClick={onDelete}>Delete</button><button className="link small" onClick={() => setSure(false)}>Keep</button></span>
    : <button className="link small" aria-label={`Delete ${name}`} onClick={() => setSure(true)}>Delete</button>;
}

function BookSetup() {
  const doc = useEditor((s) => s.doc)!;
  const assets = useEditor((s) => s.assets);
  const assetMap = useEditor((s) => s.assetMap);
  const setup = useEditor((s) => s.setup)!;
  const guided = setup.mode === 'guided';
  const steps = guided ? BOOK_STEPS : BOOK_STEPS.filter((s) => s.id !== 'photos');
  const step = setup.step;
  const [choice, setChoice] = useState<BookChoice>(() => {
    const t = bookTemplate(doc.template) ?? BOOK_TEMPLATES[0];
    const options = doc.template ? currentOptions(doc) : templateOptions(t);
    const first = { templateId: t.id, options, pages: doc.spreads.length * 2 - 2, title: doc.title, subtitle: doc.subtitle };
    return setup.build ? ownFrom(first) : first;
  });
  const [building, setBuilding] = useState(!!setup.build);
  const [saved, setSaved] = useState<SavedTemplate[]>([]);
  useEffect(() => {
    api.templates().then(setSaved).catch(() => undefined);
  }, []);
  // Once you pick a style or theme yourself, trying another template keeps it.
  const [picked, setPicked] = useState({ style: false, theme: false });
  const t = bookTemplate(choice.templateId)!;
  const o = choice.options;
  const name = o.name ?? t.name;
  const set = (patch: Partial<BookTemplateOptions>) => setChoice((c) => ({ ...c, options: { ...c.options, ...patch } }));
  const usable = useMemo(() => assets.filter(isUsable).length, [assets]);
  const chapters = useMemo(() => hasChapters(assets), [assets]);
  const ready = usable > 0;

  const pickTemplate = (id: string) => setChoice((c) => {
    const next = bookTemplate(id)!;
    const keepStyle = picked.style && c.options.stylePresetId !== MIX_STYLE;
    return { ...c, templateId: id, savedId: undefined, options: { ...c.options, name: undefined, cover: next.cover, decor: next.decor, ...(keepStyle ? {} : { stylePresetId: next.stylePresetId }), ...(picked.theme ? {} : { themeId: next.themeId }) } };
  });

  const pickSaved = (x: SavedTemplate) => setChoice((c) => ({ ...c, templateId: OWN_TEMPLATE.id, savedId: x.id, options: x.options }));
  const startBuilding = () => {
    setChoice(ownFrom);
    setBuilding(true);
  };
  const saveOwn = async (name: string, update: boolean) => {
    try {
      const x = await api.saveTemplate({ id: update ? choice.savedId : undefined, name, options: { ...o, name } });
      setSaved((l) => (l.some((y) => y.id === x.id) ? l.map((y) => (y.id === x.id ? x : y)) : [...l, x]));
      setChoice((c) => ({ ...c, savedId: x.id, options: { ...c.options, name } }));
      useEditor.getState().toast('success', `“${name}” saved. It’s under Your templates in every book.`);
    } catch (e) {
      useEditor.getState().toast('error', `Couldn’t save the template: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  const deleteOwn = async (x: SavedTemplate) => {
    try {
      await api.deleteTemplate(x.id);
      setSaved((l) => l.filter((y) => y.id !== x.id));
      setChoice((c) => (c.savedId === x.id ? { ...c, savedId: undefined, options: { ...c.options, name: undefined } } : c));
    } catch (e) {
      useEditor.getState().toast('error', `Couldn’t delete the template: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const build = (d: BookDocument, photos: PhotoAsset[], c: BookChoice, over: { templateId?: string; options?: Partial<BookTemplateOptions>; pages?: number } = {}) =>
    applyBookTemplate(setTitle(d, c.title, c.subtitle), photos, over.templateId ?? c.templateId, { targetPages: over.pages ?? c.pages, options: { ...c.options, ...over.options } });

  const shown = useDeferredValue(choice);
  const result = useMemo(() => (ready ? build(doc, assets, shown) : null), [doc, assets, shown, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // Cards are drafted from a few photos, so there can be many of them.
  const few = useMemo(() => sample(assets, 36), [assets]);
  const blank = useMemo<BookDocument>(() => ({ ...doc, spreads: doc.spreads.map((s) => ({ ...s, locked: false })) }), [doc]);
  const cardBase = `${few.map((a) => a.id).join()}|${choice.title}|${choice.subtitle}`;
  const styleDocs = usePreviews(`${step === 'style'}|${cardBase}|${choice.templateId}|${o.themeId}`, step === 'style' && few.length ? STYLE_PRESETS.map((p) => p.id) : [],
    (id) => build(blank, few, choice, { options: { stylePresetId: id, frontPages: [], backPages: [], chapterPages: false }, pages: 12 }).doc);
  const templates = useMemo(() => [...BOOK_TEMPLATES].sort((a, b) => TEMPLATE_CATEGORIES.indexOf(a.category) - TEMPLATE_CATEGORIES.indexOf(b.category)), []);
  const templateDocs = usePreviews(`${step === 'template'}|${building}|${saved.map((x) => x.id + JSON.stringify(x.options)).join()}|${cardBase}|${picked.style && o.stylePresetId}|${picked.theme && o.themeId}`, step === 'template' && few.length && !building ? [...saved.map((x) => `saved:${x.id}`), ...templates.map((x) => x.id)] : [], (id) => {
    const mine = saved.find((x) => `saved:${x.id}` === id);
    if (mine) return build(blank, few, choice, { templateId: OWN_TEMPLATE.id, options: mine.options, pages: 12 }).doc;
    const x = bookTemplate(id)!;
    return build(blank, few, choice, { templateId: id, options: { ...templateOptions(x), ...(picked.style ? { stylePresetId: o.stylePresetId } : {}), ...(picked.theme ? { themeId: o.themeId } : {}) }, pages: 12 }).doc;
  });
  const themeDocs = usePreviews(`${step === 'theme'}|${cardBase}|${choice.templateId}|${o.stylePresetId}|${o.tint}`, step === 'theme' && few.length ? BOOK_THEMES.map((x) => x.id) : [], (id) =>
    changeTheme(build(blank, few, choice, { options: { frontPages: [], backPages: [], chapterPages: false }, pages: 12 }).doc, id, o.tint));

  const finish = () => {
    const st = useEditor.getState();
    const ok = st.run(guided ? 'Set up book' : `Template: ${name}`, (d) => {
      const res = build(d, assets, choice);
      useEditor.setState({ draftReport: res.report });
      return res.doc;
    });
    if (!ok) return;
    close();
    st.goToSpread(1);
    st.toast('success', guided ? 'Your book is ready. Change anything under Layout › Templates.' : `“${name}” applied. Adjust it under Layout › Templates; ⌘Z to go back.`);
  };

  const b = binding(doc.settings);
  const least = b.minPages ?? 4;
  const most = b.maxPages ?? 800;
  const setPages = (n: number) => setChoice((c) => ({ ...c, pages: Math.max(least, Math.min(most, evenPageCount(n))) }));
  const suggested = useMemo(() => suggestPageCount(doc, assets, o, t.id), [doc, assets, o, t.id]);
  const words = WORD_CHOICES.find((w) => {
    const x = wordOptions(w.id, t);
    return x.captions === o.captions && x.chapterPages === o.chapterPages && x.frontPages.join() === o.frontPages.join() && x.backPages.join() === o.backPages.join();
  })?.id;
  const CARD = 336;

  const options = (
    <>
      {step === 'photos' && <PhotosStep what="book" />}

      {step === 'style' && (
        <div className="choices">
          <button className={`choice choice-row ${picked.style ? '' : 'on'}`} aria-pressed={!picked.style} onClick={() => {
            setPicked((x) => ({ ...x, style: false }));
            set({ stylePresetId: t.stylePresetId });
          }}>
            <strong>Let the design decide</strong>
            <span className="muted small">Each template uses the arrangement it was made for.</span>
          </button>
          {STYLE_PRESETS.map((p) => (
            <Choice key={p.id} name={p.name} description={p.description} on={picked.style && o.stylePresetId === p.id} onClick={() => {
              setPicked((x) => ({ ...x, style: true }));
              set({ stylePresetId: p.id });
            }}>
              {styleDocs.get(p.id) && <TemplateStrip doc={styleDocs.get(p.id)!} assets={assetMap} width={CARD} />}
            </Choice>
          ))}
        </div>
      )}

      {step === 'template' && building && (
        <Builder o={o} set={set} chapters={chapters} saved={saved.find((x) => x.id === choice.savedId)} onBack={() => setBuilding(false)} onSave={saveOwn} key={choice.savedId ?? 'new'} />
      )}

      {step === 'template' && !building && (
        <>
          <button className={`choice choice-row choice-own ${choice.templateId === OWN_TEMPLATE.id && !choice.savedId ? 'on' : ''}`} onClick={startBuilding}>
            <Icon name="sliders" size={18} />
            <span>
              <strong>Build your own</strong>
              <span className="muted small">Pick and choose the features you like, starting from {name}.</span>
            </span>
          </button>
          {saved.length > 0 && (
            <div className="choices">
              <div className="section-title">Your templates</div>
              {saved.map((x) => (
                <div key={x.id} className="choice-group choice-saved">
                  <Choice name={x.name} on={choice.savedId === x.id} onClick={() => pickSaved(x)}>
                    {templateDocs.get(`saved:${x.id}`) && <TemplateStrip doc={templateDocs.get(`saved:${x.id}`)!} assets={assetMap} width={CARD} />}
                  </Choice>
                  <div className="row">
                    <button className="link small" onClick={() => {
                      pickSaved(x);
                      setBuilding(true);
                    }}>Edit</button>
                    <DeleteSaved onDelete={() => void deleteOwn(x)} name={x.name} />
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="choices">
            {templates.map((x, i) => (
              <div key={x.id} className="choice-group">
                {x.category !== templates[i - 1]?.category && <div className="section-title">{x.category}</div>}
                <Choice name={x.name} description={x.description} on={choice.templateId === x.id} onClick={() => pickTemplate(x.id)} badge={x.id === doc.template ? 'In use' : undefined}>
                  {templateDocs.get(x.id) && <TemplateStrip doc={templateDocs.get(x.id)!} assets={assetMap} width={CARD} more nth={i} />}
                </Choice>
              </div>
            ))}
          </div>
        </>
      )}

      {step === 'theme' && (
        <>
          <label className="field check">
            <input type="checkbox" checked={o.tint} onChange={(e) => set({ tint: e.target.checked })} />
            <span>Tint photos to match</span>
          </label>
          <div className="choices choices-two">
            {BOOK_THEMES.map((th) => (
              <Choice key={th.id} name={th.name} on={o.themeId === th.id} badge={th.id === t.themeId ? 'Original' : undefined} onClick={() => {
                setPicked((x) => ({ ...x, theme: true }));
                set({ themeId: th.id });
              }}>
                {themeDocs.get(th.id) && <TemplateStrip doc={themeDocs.get(th.id)!} assets={assetMap} width={160} />}
              </Choice>
            ))}
          </div>
        </>
      )}

      {step === 'words' && (
        <>
          <div className="choices">
            {WORD_CHOICES.map((w) => (
              <button key={w.id} className={`choice choice-row ${words === w.id ? 'on' : ''}`} aria-pressed={words === w.id} onClick={() => set(wordOptions(w.id, t))}>
                <strong>{w.name}</strong>
                <span className="muted small">{w.description}</span>
              </button>
            ))}
          </div>
          <div className="field">
            <span>Captions under photos</span>
            <div className="seg seg-wide">
              {CAPTION_CHOICES.map((c) => <button key={c.id} className={o.captions === c.id ? 'on' : ''} title={c.description} onClick={() => set({ captions: c.id })}>{c.name}</button>)}
            </div>
          </div>
          <div className="field">
            <span>Text pages</span>
            <TextPageChecks o={o} set={set} chapters={chapters} />
          </div>
          <label className="field">
            <span>Title</span>
            <input value={choice.title} onChange={(e) => setChoice((c) => ({ ...c, title: e.target.value }))} />
          </label>
          <label className="field">
            <span>Subtitle</span>
            <input value={choice.subtitle} placeholder="Defaults to the date range" onChange={(e) => setChoice((c) => ({ ...c, subtitle: e.target.value }))} />
          </label>
        </>
      )}
    </>
  );

  const shownSteps = building ? steps.map((x) => (x.id === 'template' ? { ...x, heading: 'Build your own', hint: 'Switch on the things you like. The book on the right follows along.' } : x)) : steps;
  const wordPages = result ? textPages(result.doc).length : 0;
  const preview = result && (
    <>
      <div className="setup-preview-head">
        <div>
          <strong>{name}</strong>
          <span className="muted small"> · {result.report.pages} pages · {result.report.selected} of {usable} photos{wordPages ? ` · ${wordPages} text page${wordPages === 1 ? '' : 's'}` : ''}</span>
        </div>
        <div className="row">
          {step === 'template' && !building && (
            <>
              <button className="btn btn-small" onClick={startBuilding}><Icon name="sliders" size={13} /> Customise</button>
              <select aria-label="Cover" value={o.cover} onChange={(e) => set({ cover: e.target.value })}>
                {COVER_TEMPLATES.map((c) => <option key={c.id} value={c.id}>Cover: {c.name}</option>)}
              </select>
              {t.decor.length > 0 && <label className="field check" title={decorLabel(t.decor)}><input type="checkbox" checked={o.decor.length > 0} onChange={(e) => set({ decor: e.target.checked ? t.decor : [] })} /><span>Decorations</span></label>}
            </>
          )}
          {suggested !== choice.pages && <button className="link small" onClick={() => setPages(suggested)} title="A comfortable length for this many photos in this style">Suggested: {suggested}</button>}
          <div className="stepper" title="Pages">
            <button onClick={() => setPages(choice.pages - 2)} disabled={choice.pages <= least} aria-label="Fewer pages">−</button>
            <span className="stepper-value">{choice.pages} pages</span>
            <button onClick={() => setPages(choice.pages + 2)} disabled={choice.pages >= most} aria-label="More pages">+</button>
          </div>
        </div>
      </div>
      {result.report.notes.length > 0 && <p className="muted small">{result.report.notes.join(' ')}</p>}
      <div className={`setup-pages ${shown === choice ? '' : 'stale'}`}><BookPages doc={result.doc} assets={assetMap} /></div>
    </>
  );

  return (
    <Shell steps={shownSteps} step={step} onStep={(id) => useEditor.setState({ setup: { ...setup, step: id } })} ready={ready} guided={guided}
      finish={finish} finishLabel={guided ? 'Create my book' : 'Use this template'} options={options} preview={preview} />
  );
}

// ---- posters ---------------------------------------------------------------------------------------

const POSTER_STEPS: Step[] = [
  { id: 'photos', label: 'Photos', heading: 'Start with your photos', hint: 'The poster is designed around them, so the next steps show you the real thing.' },
  { id: 'style', label: 'Design', heading: 'Pick a design', hint: 'A plain collage, or a finished template. Each is shown with your photos.' },
  { id: 'words', label: 'Words', heading: 'Title and background', hint: 'Templates put the title on the poster for you.' },
];

const COLLAGES: { id: CollageSettings['style']; name: string }[] = [
  { id: 'mosaic', name: 'Mosaic' }, { id: 'grid', name: 'Grid' }, { id: 'hero', name: 'Hero + mosaic' }, { id: 'scatter', name: 'Pinboard' },
];
const SHEET_COLORS = ['#ffffff', '#fbf8f3', '#f6efe2', '#e9eee4', '#e6f0f4', '#fbeeee', '#16233d', '#1f2e26', '#151515'];

interface PosterChoice {
  design: string;
  background: string | null;
  titleOn: boolean;
  title: string;
  subtitle: string;
}

function buildPoster(doc: BookDocument, assets: PhotoAsset[], curated: ReturnType<typeof curatePool>, c: PosterChoice): BookDocument {
  const titled = setTitle(doc, c.title, c.subtitle);
  if (c.design.startsWith('t:')) return applyPosterTemplate(titled, assets, c.design.slice(2), curated).doc;
  const sheet = titled.spreads[0];
  const base = c.background ? setSurfaceBackground(titled, sheet.id, c.background) : titled;
  const settings = initialCollageSettings(base, curated.reps.length);
  return generatePoster(base, assets, { ...settings, style: c.design as CollageSettings['style'], titlePosition: c.titleOn ? 'bottom' : 'none' }, curated).doc;
}

function PosterSetup() {
  const doc = useEditor((s) => s.doc)!;
  const assets = useEditor((s) => s.assets);
  const assetMap = useEditor((s) => s.assetMap);
  const setup = useEditor((s) => s.setup)!;
  const [choice, setChoice] = useState<PosterChoice>({ design: 'mosaic', background: null, titleOn: false, title: doc.title, subtitle: doc.subtitle });
  const curated = useMemo(() => curatePool(assets), [assets]);
  const ready = assets.some(isUsable);
  const step = setup.step;
  const shown = useDeferredValue(choice);
  const result = useMemo(() => (ready ? buildPoster(doc, assets, curated, shown) : null), [doc, assets, curated, shown, ready]);
  const designs = useMemo(() => [...COLLAGES.map((c) => ({ id: c.id as string, name: c.name, group: 'Plain collage' })), ...POSTER_TEMPLATES.map((x) => ({ id: `t:${x.id}`, name: x.name, group: 'Templates' }))], []);
  const cards = usePreviews(`${step}|${assets.length}|${choice.title}|${choice.subtitle}`, step === 'style' && ready ? designs.map((x) => x.id) : [], (id) => buildPoster(doc, assets, curated, { ...choice, design: id }));
  const plain = !choice.design.startsWith('t:');

  const finish = () => {
    const st = useEditor.getState();
    if (!st.run('Set up poster', (d) => buildPoster(d, assets, curated, choice))) return;
    close();
    useEditor.setState({ collageFocus: st.collageFocus + 1 });
    st.toast('success', 'Your poster is ready. Shuffle or fine-tune it in the side panel.');
  };

  const options = (
    <>
      {step === 'photos' && <PhotosStep what="poster" />}
      {step === 'style' && ['Plain collage', 'Templates'].map((group) => (
        <div key={group} className="stack">
          <div className="section-title">{group}</div>
          <div className="choices choices-two">
            {designs.filter((x) => x.group === group).map((x) => (
              <Choice key={x.id} name={x.name} on={choice.design === x.id} onClick={() => setChoice((c) => ({ ...c, design: x.id }))}>
                {cards.get(x.id) && <Surface doc={cards.get(x.id)!} index={0} width={150} assets={assetMap} />}
              </Choice>
            ))}
          </div>
        </div>
      ))}
      {step === 'words' && (
        <>
          <label className="field"><span>Title</span><input value={choice.title} onChange={(e) => setChoice((c) => ({ ...c, title: e.target.value }))} /></label>
          <label className="field"><span>Subtitle</span><input value={choice.subtitle} placeholder="Defaults to the date range" onChange={(e) => setChoice((c) => ({ ...c, subtitle: e.target.value }))} /></label>
          {plain && (
            <>
              <Check label="Show the title on the poster" on={choice.titleOn} onChange={(v) => setChoice((c) => ({ ...c, titleOn: v }))} />
              <div className="field">
                <span>Background</span>
                <div className="sheet-colors">
                  {SHEET_COLORS.map((c) => <button key={c} className={choice.background === c ? 'on' : ''} style={{ background: c }} aria-label={`Background ${c}`} aria-pressed={choice.background === c} onClick={() => setChoice((x) => ({ ...x, background: c }))} />)}
                </div>
              </div>
            </>
          )}
        </>
      )}
    </>
  );

  return (
    <Shell steps={POSTER_STEPS} step={step} onStep={(id) => useEditor.setState({ setup: { ...setup, step: id } })} ready={ready} guided
      finish={finish} finishLabel="Create my poster" options={options} preview={result && <PosterPreview doc={result} assets={assetMap} />} />
  );
}

function PosterPreview({ doc, assets }: { doc: BookDocument; assets: Map<string, PhotoAsset> }) {
  const { trimWidthMm: w, trimHeightMm: h } = doc.settings;
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return <div ref={setEl} className="poster-preview">{box && <Surface doc={doc} index={0} width={Math.min(box.w, (box.h * w) / h)} assets={assets} size="m" />}</div>;
}
