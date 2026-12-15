import { useState } from 'react';
import {
  ART_EFFECTS, BACK_PAGES, FRONT_PAGES, MIX_PAGES, PATTERNS, TEMPLATES, mixFromStyle, pageAddon,
  type BookTemplateOptions, type CaptionChoice, type LayoutMix, type MixAmount, type MixPageId, type SavedTemplate,
} from '../../core';
import { CAPTION_CHOICES, CoverOptions } from './BookTemplates';
import { CollageDiagram } from './CollageControls';
import { Icon } from './Icon';
import { TemplateDiagram } from './TemplatePicker';

// Build your own template: every feature on its own switch, with the book previewed beside it.

const DIAGRAMS: Record<Exclude<MixPageId, 'mosaic'>, string> = { full: 'full-bleed', pano: 'panorama', single: 'single-small', pair: 'duo-columns', trio: 'trio-hero-left', grid: 'quad-grid', tilted: 'scrap-duo' };
const AMOUNTS: { id: MixAmount; name: string }[] = [{ id: 0, name: 'Off' }, { id: 1, name: 'Some' }, { id: 2, name: 'Lots' }];
const FINISHES = [
  { id: '', name: 'Plain' }, { id: 'rounded', name: 'Rounded' }, { id: 'circles', name: 'Circles' }, { id: 'ovals', name: 'Ovals' }, { id: 'arches', name: 'Arches' }, { id: 'tape', name: 'Tape' }, { id: 'prints', name: 'Instant prints' }, { id: 'corners', name: 'Corners' },
];
const EXTRAS = [
  { id: 'keyline', name: 'Thin frame' }, { id: 'block', name: 'Colour panels' }, { id: 'film', name: 'Sprocket holes' }, { id: 'bw', name: 'Some pages black & white' },
];
const WRITING: Record<CaptionChoice, string> = {
  none: 'No words with the photos.',
  date: 'A small line with the day each photo was taken.',
  write: 'One line under photos for you to fill in. Goes on pages with white space.',
  long: 'Some pages get a photo with a paragraph beside or below it, for you to write.',
};

export function Check({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="field check">
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

/** Which pages of words to have. */
export function TextPageChecks({ o, set, chapters }: { o: BookTemplateOptions; set: (patch: Partial<BookTemplateOptions>) => void; chapters: boolean }) {
  const toggled = (all: string[], have: string[], id: string, v: boolean) => all.filter((x) => (x === id ? v : have.includes(x)));
  return (
    <div className="word-checks">
      {chapters && <Check label="Chapter pages" on={o.chapterPages} onChange={(v) => set({ chapterPages: v })} />}
      {FRONT_PAGES.filter((id) => chapters || (id !== 'contents' && id !== 'itinerary')).map((id) => (
        <Check key={id} label={pageAddon(id)!.name} on={o.frontPages.includes(id)} onChange={(v) => set({ frontPages: toggled(FRONT_PAGES, o.frontPages, id, v) })} />
      ))}
      {BACK_PAGES.map((id) => (
        <Check key={id} label={pageAddon(id)!.name} on={o.backPages.includes(id)} onChange={(v) => set({ backPages: toggled(BACK_PAGES, o.backPages, id, v) })} />
      ))}
    </div>
  );
}

/** Chips to switch on and off; with `one`, picking one switches the others off. */
function Chips({ items, isOn, onPick, label }: { items: { id: string; name: string }[]; isOn: (id: string) => boolean; onPick: (id: string) => void; label: string }) {
  return (
    <div className="chip-row" role="group" aria-label={label}>
      {items.map((x) => <button key={x.id} className={`chip ${isOn(x.id) ? 'chip-on' : ''}`} aria-pressed={isOn(x.id)} onClick={() => onPick(x.id)}>{x.name}</button>)}
    </div>
  );
}

export function Builder({ o, set, chapters, saved, onBack, onSave }: {
  o: BookTemplateOptions;
  set: (patch: Partial<BookTemplateOptions>) => void;
  chapters: boolean;
  /** The saved template being edited, if it is one. */
  saved: SavedTemplate | undefined;
  onBack: () => void;
  /** Save under this name: over `saved` when `update`, else as a new one. */
  onSave: (name: string, update: boolean) => Promise<void>;
}) {
  const mix = o.mix ?? mixFromStyle('editorial');
  const setMix = (patch: Partial<LayoutMix>) => set({ stylePresetId: 'mix', mix: { ...mix, ...patch } });
  const [name, setName] = useState(saved?.name ?? '');
  const [busy, setBusy] = useState(false);
  const finishes = FINISHES.map((f) => f.id).filter(Boolean);
  const finish = o.decor.find((d) => finishes.includes(d)) ?? '';
  const pattern = o.decor.find((d) => d.startsWith('pattern:'))?.slice(8) ?? '';
  const chosen = MIX_PAGES.filter((p) => mix.pages[p.id]).length;
  const save = async (update: boolean) => {
    setBusy(true);
    await onSave(name.trim(), update).finally(() => setBusy(false));
  };

  return (
    <>
      <button className="link small builder-back" onClick={onBack}>← All templates</button>

      <section className="stack">
        <div className="section-title">Kinds of page</div>
        <div className="feature-list">
          {MIX_PAGES.map((p) => {
            const on = mix.pages[p.id] ?? 0;
            return (
              <div key={p.id} className={`feature ${on ? 'on' : ''}`}>
                <span className={`feature-icon ${p.id === 'pano' ? 'wide' : ''}`}>
                  {p.id === 'mosaic' ? <CollageDiagram id="mosaic" /> : <TemplateDiagram t={TEMPLATES.find((t) => t.id === DIAGRAMS[p.id as keyof typeof DIAGRAMS])!} wide={p.id === 'pano'} />}
                </span>
                <span className="feature-name"><strong>{p.name}</strong><span className="muted small">{p.hint}</span></span>
                <div className="seg" role="group" aria-label={p.name}>
                  {AMOUNTS.map((a) => <button key={a.id} className={on === a.id ? 'on' : ''} aria-pressed={on === a.id} onClick={() => setMix({ pages: { ...mix.pages, [p.id]: a.id } })}>{a.name}</button>)}
                </div>
              </div>
            );
          })}
        </div>
        {(chosen === 0 || (chosen === 1 && !!mix.pages.pano)) && <p className="muted small">Pages with nothing chosen get one photo with white space.</p>}
      </section>

      <section className="stack">
        <div className="section-title">Space</div>
        <div className="seg seg-wide" role="group" aria-label="Space around photos">
          {([['airy', 'Airy'], ['balanced', 'Balanced'], ['tight', 'Edge to edge']] as const).map(([id, label]) => (
            <button key={id} className={mix.spacing === id ? 'on' : ''} aria-pressed={mix.spacing === id} onClick={() => setMix({ spacing: id })}>{label}</button>
          ))}
        </div>
      </section>

      <section className="stack">
        <div className="section-title">Writing</div>
        <div className="seg seg-wide" role="group" aria-label="Writing with photos">
          {CAPTION_CHOICES.map((c) => <button key={c.id} className={o.captions === c.id ? 'on' : ''} aria-pressed={o.captions === c.id} onClick={() => set({ captions: c.id })}>{c.name}</button>)}
        </div>
        <p className="muted small">{WRITING[o.captions]}</p>
        <span className="muted small">Pages of text</span>
        <TextPageChecks o={o} set={set} chapters={chapters} />
      </section>

      <section className="stack">
        <div className="section-title">Photo finish</div>
        <Chips label="Photo finish" items={FINISHES} isOn={(id) => finish === id} onPick={(id) => set({ decor: [...o.decor.filter((d) => !finishes.includes(d)), ...(id ? [id] : [])] })} />
        <Check label="White borders" on={mix.border} onChange={(v) => setMix({ border: v })} />
      </section>

      <section className="stack">
        <div className="section-title">Page extras</div>
        <Chips label="Page extras" items={EXTRAS} isOn={(id) => o.decor.includes(id)} onPick={(id) => set({ decor: o.decor.includes(id) ? o.decor.filter((d) => d !== id) : [...o.decor, id] })} />
        <label className="field">
          <span>Some photos as art</span>
          <select value={o.decor.find((d) => d.startsWith('art:')) ?? ''} onChange={(e) => set({ decor: [...o.decor.filter((d) => !d.startsWith('art:')), ...(e.target.value ? [e.target.value] : [])] })}>
            <option value="">None</option>
            {ART_EFFECTS.map((x) => <option key={x.id} value={`art:${x.id}`}>{x.name}</option>)}
          </select>
        </label>
        <div className="field-row">
          <label className="field">
            <span>Background pattern</span>
            <select value={pattern} onChange={(e) => set({ decor: [...o.decor.filter((d) => !d.startsWith('pattern:')), ...(e.target.value ? [`pattern:${e.target.value}`] : [])] })}>
              <option value="">None</option>
              {PATTERNS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Cover</span>
            <select value={o.cover} onChange={(e) => set({ cover: e.target.value })}>
              <CoverOptions />
            </select>
          </label>
        </div>
      </section>

      <section className="stack builder-save">
        <div className="section-title">Keep it</div>
        <p className="muted small">Save this mix, with its colours and type, to use in any book.</p>
        <div className="row">
          <input aria-label="Template name" value={name} placeholder="Name, e.g. Our holidays" maxLength={80} onChange={(e) => setName(e.target.value)} />
          <button className="btn" disabled={busy || !name.trim()} onClick={() => void save(!!saved)}><Icon name="check" size={13} /> {saved ? 'Update' : 'Save'}</button>
        </div>
        {saved && <button className="link small" disabled={busy || !name.trim()} onClick={() => void save(false)}>Save as a new one instead</button>}
      </section>
    </>
  );
}
