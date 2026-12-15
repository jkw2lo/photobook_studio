import { useEffect, useRef, useState } from 'react';
import { COVER_INDEX, PAGE_GUIDES, addGuide, clearGuides, guidesOn, surfaceGeometry } from '../../core';
import { useEditor } from '../store';
import { useView, type RulerUnit } from '../viewPrefs';
import { Icon } from './Icon';
import { NumField } from './Inspector';

/** The top bar's guides button, and a menu of everything there is to line things up with. */
export function GuidesMenu() {
  const [open, setOpen] = useState(false);
  const showGuides = useEditor((s) => s.showGuides);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen(false);
    };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', esc, true);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('keydown', esc, true);
    };
  }, [open]);
  return (
    <div className="guides-menu" ref={ref}>
      <button className={`icon-btn ${showGuides ? 'on' : ''}`} onClick={() => useEditor.getState().toggleGuides()} title="Show or hide guides (G)"><Icon name="guides" /></button>
      <button className={`icon-btn guides-more ${open ? 'on' : ''}`} onClick={() => setOpen(!open)} aria-expanded={open} title="Rulers and guides…" aria-label="Rulers and guides"><Icon name="down" size={12} /></button>
      {open && <GuidesPanel />}
    </div>
  );
}

function Check({ label, hint, on, onChange }: { label: string; hint?: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="guides-check">
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
      {hint && <kbd>{hint}</kbd>}
    </label>
  );
}

function GuidesPanel() {
  const doc = useEditor((s) => s.doc);
  const index = useEditor((s) => s.currentSpread);
  const showGuides = useEditor((s) => s.showGuides);
  const v = useView();
  const { run, toggleGuides } = useEditor.getState();
  if (!doc) return null;
  const poster = doc.settings.product === 'poster';
  const cover = index === COVER_INDEX;
  const surface = cover ? doc.cover : doc.spreads[index];
  const pg = v.pageGuides;
  const page = (patch: Partial<typeof pg>) => {
    v.set({ pageGuides: { ...pg, ...patch } });
    if (!showGuides) toggleGuides();
  };
  const everywhere = v.everySpread && !cover && !poster;
  const here = guidesOn(doc, index).length;
  const total = (doc.guides?.length ?? 0) + [...doc.spreads, ...(doc.cover ? [doc.cover] : [])].reduce((n, s) => n + (s.guides?.length ?? 0), 0);
  const add = (axis: 'x' | 'y') => {
    if (!surface) return;
    const g = surfaceGeometry(doc, index);
    // Down the middle of the last page on show (the right page, the front cover), or across the middle.
    const p = [...g.panels].reverse().find((x) => x.printable && x.id !== 'spine') ?? g.panels[0];
    run('Add guide', (d) => addGuide(d, everywhere ? null : surface.id, axis, axis === 'x' ? p.x + p.w / 2 : g.height / 2).doc);
    if (!showGuides) toggleGuides();
  };
  return (
    <div className="guides-panel" role="dialog" aria-label="Rulers and guides" onKeyDown={(e) => e.stopPropagation()}>
      <Check label="Guides" hint="G" on={showGuides} onChange={toggleGuides} />
      <Check label="Rulers" hint="R" on={v.rulers} onChange={(rulers) => v.set({ rulers })} />
      <Check label="Snap things into line" on={v.snap} onChange={(snap) => v.set({ snap })} />
      <div className="field">
        <span>Units</span>
        <div className="seg seg-wide">
          {(['mm', 'cm', 'in'] as RulerUnit[]).map((u) => <button key={u} className={v.unit === u ? 'on' : ''} onClick={() => v.set({ unit: u })}>{u === 'in' ? 'inches' : u}</button>)}
        </div>
      </div>
      <div className="section-title">Divide each page</div>
      <div className="guides-kinds" role="radiogroup" aria-label="Divide each page">
        {PAGE_GUIDES.map((k) => <button key={k.id} role="radio" aria-checked={pg.kind === k.id} className={`chip ${pg.kind === k.id ? 'chip-on' : ''}`} onClick={() => page({ kind: k.id })}>{k.name}</button>)}
      </div>
      {pg.kind === 'columns' && (
        <div className="field-row">
          <NumField label="Columns" value={pg.columns} min={1} max={12} step={1} onCommit={(columns) => page({ columns: Math.round(columns) })} />
          <NumField label="Rows" value={pg.rows} min={1} max={12} step={1} onCommit={(rows) => page({ rows: Math.round(rows) })} />
          <NumField label="Gap" value={pg.gutterMm} min={0} max={40} step={0.5} suffix="mm" onCommit={(gutterMm) => page({ gutterMm })} />
        </div>
      )}
      {pg.kind === 'grid' && <NumField label="Square size" value={pg.stepMm} min={2} max={100} step={1} suffix="mm" onCommit={(stepMm) => page({ stepMm })} />}
      <div className="section-title">Your guides</div>
      <p className="muted small">Drag them out of the rulers, or add one:</p>
      <div className="btn-grid">
        <button className="btn btn-small" disabled={!surface} onClick={() => add('x')}><Icon name="plus" /> Vertical</button>
        <button className="btn btn-small" disabled={!surface} onClick={() => add('y')}><Icon name="plus" /> Horizontal</button>
      </div>
      {!poster && !cover && <Check label="New guides on every spread" on={v.everySpread} onChange={(everySpread) => v.set({ everySpread })} />}
      <Check label="Lock guides" on={v.lockGuides} onChange={(lockGuides) => v.set({ lockGuides })} />
      {total > 0 && (
        <div className="row">
          {here > 0 && surface?.guides?.length ? <button className="link small" onClick={() => run('Clear guides', (d) => clearGuides(d, surface.id))}>Clear {poster ? 'guides' : cover ? 'this cover’s' : 'this spread’s'}</button> : null}
          {(!poster || !surface?.guides?.length) && <button className="link small" onClick={() => run('Clear all guides', (d) => clearGuides(d))}>Clear all {total}</button>}
        </div>
      )}
    </div>
  );
}
