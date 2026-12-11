import {
  COVER_TEMPLATES, COVER_INDEX, coverFill, coverWords, liftCoverWords, fillAreas, maxSpineSizePt, setCoverFill, spineText as spineTextOf, styleSpineText, updateElement, type AreaId, addBackBlurb, applyCoverTemplate, backBlurbElement, removeSpineText, setSpineText, spineTextElement, binding, coverDims, currentPrinterSize, pageCountOf, printer,
  setCoverLocked, setSurfaceBackground, spineTextAllowed, updateSettings, type CoverOverrides,
} from '../../core';
import { Fragment, useEffect, useState } from 'react';
import { thumbUrl } from '../api';
import { useEditor } from '../store';
import { FrontCover, usePreviews } from './BookPreview';
import { ColorInput } from './ColorInput';
import { Icon } from './Icon';
import { NumField } from './Inspector';
import { PatternField } from './PatternField';

const SOURCE_LABEL = {
  table: 'from the printer’s page-count table',
  formula: 'from the printer’s formula',
  manual: 'entered by you',
  estimate: 'an estimate — enter the exact value below',
  none: 'not available for this page count',
} as const;

export function CoverPanel() {
  const doc = useEditor((s) => s.doc)!;
  const assets = useEditor((s) => s.assetMap);
  const allAssets = useEditor((s) => s.assets);
  const { run } = useEditor.getState();
  const cover = doc.cover;
  const s = doc.settings;
  const pr = printer(s.printerId);
  const bind = binding(s);
  const dims = coverDims(doc);
  const size = currentPrinterSize(s);
  const o = s.coverOverrides;
  const setOverride = (patch: Partial<CoverOverrides>, label: string) => run(label, (d) => updateSettings(d, { coverOverrides: { ...d.settings.coverOverrides, ...patch } }));
  const apply = (id: string) => run(cover ? 'Change cover layout' : 'Create cover', (d) => applyCoverTemplate(d, id, assets, allAssets.filter((a) => !a.excluded && !a.missing)));
  // Every design drawn with this cover's own photos and words.
  const usable = allAssets.filter((a) => !a.excluded && !a.missing);
  const designs = usePreviews(JSON.stringify([doc.title, doc.subtitle, doc.style, doc.grade, dims.panelW, dims.panelH, dims.spine.mm, usable.length, cover?.elements.map((e) => (e.type === 'image' ? e.assetId : ''))]), COVER_TEMPLATES.map((t) => t.id),
    (id) => applyCoverTemplate({ ...doc, cover: doc.cover && { ...doc.cover, locked: false } }, id, assets, usable));
  const thumbH = Math.min(120, 92 / (dims.panelW / dims.panelH));
  const inch = (mm: number) => (mm / 25.4).toFixed(3).replace(/\.?0+$/, '');

  return (
    <div className="stack">
      <div className="row between">
        <strong>Cover</strong>
        {cover && (
          <button className={`btn btn-small ${cover.locked ? 'btn-on' : ''}`} onClick={() => run(cover.locked ? 'Unlock cover' : 'Lock cover', (d) => setCoverLocked(d, !cover.locked))} title="A locked cover is kept when you regenerate; it still follows spine-width changes">
            <Icon name={cover.locked ? 'lock' : 'unlock'} /> {cover.locked ? 'Locked' : 'Lock'}
          </button>
        )}
      </div>

      <div className="spec-card">
        <div><span className="muted small">Printer</span> {pr.name} · {bind.name}</div>
        <div><span className="muted small">Size</span> {size?.name ?? `${s.trimWidthMm.toFixed(1)} × ${s.trimHeightMm.toFixed(1)} mm`} · {pageCountOf(doc)} pages</div>
        <div>
          <span className="muted small">Spine</span> <strong>{dims.spine.mm.toFixed(2)} mm</strong> <span className="muted small">({inch(dims.spine.mm)} in)</span>
          <div className={`small ${dims.spine.source === 'estimate' || dims.spine.source === 'none' ? 'warn-text' : 'muted'}`}>{SOURCE_LABEL[dims.spine.source]}</div>
        </div>
        <div><span className="muted small">Wrap / bleed</span> {dims.wrap.toFixed(2)} mm per edge{!bind.coverWrapVerified && o.wrapMm == null ? <span className="warn-text small"> · unconfirmed</span> : null}</div>
        <div className="muted small">Spine text: {spineTextAllowed(doc) ? 'yes' : `no (needs ${pr.spineTextMinPages}+ pages and a 6 mm spine)`}</div>
      </div>
      <p className="muted small">{pr.coverHelp}</p>

      <div className="field-row">
        <NumField label="Exact spine (mm)" value={o.spineMm ?? dims.spine.mm} min={0} max={100} step={0.1} onCommit={(v) => setOverride({ spineMm: v }, 'Set spine width')} />
        <NumField label="Wrap per edge (mm)" value={o.wrapMm ?? dims.wrap} min={0} max={40} step={0.1} onCommit={(v) => setOverride({ wrapMm: v }, 'Set cover wrap')} />
      </div>
      <div className="field-row">
        <NumField label="Board width (mm)" value={o.panelWidthMm ?? dims.panelW} min={50} max={600} step={0.1} onCommit={(v) => setOverride({ panelWidthMm: v }, 'Set cover board size')} />
        <NumField label="Board height (mm)" value={o.panelHeightMm ?? dims.panelH} min={50} max={600} step={0.1} onCommit={(v) => setOverride({ panelHeightMm: v }, 'Set cover board size')} />
      </div>
      {(o.spineMm != null || o.wrapMm != null || o.panelWidthMm != null || o.panelHeightMm != null) && (
        <button className="link small" onClick={() => setOverride({ spineMm: null, wrapMm: null, panelWidthMm: null, panelHeightMm: null }, 'Use printer cover values')}>
          Use the printer preset’s values again
        </button>
      )}

      <div className="section-title">{cover ? 'Layout' : 'Choose a layout to create the cover'}</div>
      {(['coffee', undefined] as const).map((group) => (
        <Fragment key={group ?? 'classic'}>
          <span className="muted small">{group ? 'Coffee table: the whole case, spine and back included' : 'Classic'}</span>
          <div className="cover-templates">
            {COVER_TEMPLATES.filter((t) => t.group === group).map((t) => (
              <button key={t.id} className={`cover-template ${cover?.layout?.spread === t.id ? 'on' : ''}`} disabled={cover?.locked} onClick={() => apply(t.id)} title={t.description}>
                {designs.get(t.id) && <FrontCover doc={designs.get(t.id)!} height={thumbH} assets={assets} />}
                <span>{t.name}</span>
              </button>
            ))}
          </div>
        </Fragment>
      ))}
      {cover && <p className="muted small">Re-applying a layout keeps the cover’s photos. Drag photos from the library onto the cover to change them.</p>}

      {cover && !cover.locked && (
        <>
          <CoverFills />
          <BackAndSpine />
          <label className="field">
            <span>Cover colour</span>
            <ColorInput value={cover.background ?? doc.style.background} label="Cover colour" apply={(d, c) => setSurfaceBackground(d, cover.id, c)} />
          </label>
          <div className="field">
            <span>Cover pattern</span>
            <PatternField surfaceId={cover.id} />
          </div>
        </>
      )}
    </div>
  );
}

/** What fills each part of the cover: nothing, a colour or a photo, edge to edge. */
function CoverFills() {
  const doc = useEditor((s) => s.doc)!;
  const assets = useEditor((s) => s.assets);
  const { run, select } = useEditor.getState();
  const [choosing, setChoosing] = useState<AreaId | null>(null);
  const cover = doc.cover!;
  const areas = fillAreas(doc, COVER_INDEX).filter((a) => a.id !== 'front-spine');
  const usable = assets.filter((a) => !a.missing && !a.excluded);
  const base = doc.style.accentColor ?? doc.style.textColor;
  return (
    <>
      <div className="section-title">Fill the cover</div>
      <p className="muted small">Edge to edge, and it stays fitted when the spine changes. Or select a photo on the cover and use Photo › Crop › Fill.</p>
      {areas.map((a) => {
        const now = coverFill(doc, a.id);
        const el = now.element;
        const photoOf = el?.type === 'image' ? el : undefined;
        const whole = a.id === 'wrap';
        const pickPhoto = () => {
          if (now.kind === 'photo') return setChoosing(choosing === a.id ? null : a.id);
          setChoosing(a.id);
        };
        return (
          <div key={a.id} className="cover-fill" role="group" aria-label={a.label}>
            <div className="row between">
              <span className="small">{a.label}</span>
              <div className="seg seg-compact">
                <button className={now.kind === 'none' && choosing !== a.id ? 'on' : ''} title={whole ? 'No photo across the whole cover' : 'Nothing filling it'} onClick={() => {
                  setChoosing(null);
                  if (now.kind !== 'none') run(`Clear ${a.label.toLowerCase()}`, (d) => setCoverFill(d, a.id, { kind: 'none' }));
                }}>None</button>
                {!whole && <button className={now.kind === 'color' && choosing !== a.id ? 'on' : ''} onClick={() => {
                  setChoosing(null);
                  if (now.kind !== 'color') run(`Colour ${a.label.toLowerCase()}`, (d) => setCoverFill(d, a.id, { kind: 'color', color: base }));
                }}>Colour</button>}
                <button className={now.kind === 'photo' || choosing === a.id ? 'on' : ''} aria-expanded={choosing === a.id} onClick={pickPhoto}>Photo</button>
              </div>
            </div>
            {now.kind === 'color' && choosing !== a.id && el?.type === 'shape' && (
              <ColorInput value={/^#[0-9a-f]{6}$/i.test(el.fill) ? el.fill : base} label={`${a.label} colour`} apply={(d, color) => setCoverFill(d, a.id, { kind: 'color', color })} />
            )}
            {photoOf && choosing !== a.id && (
              <div className="row">
                <button className="link small" onClick={() => select({ spreadId: cover.id, elementId: photoOf.id })}>Crop or edit it</button>
                <button className="link small" onClick={() => setChoosing(a.id)}>Choose another</button>
                {/* Shading shows only on the photo itself, so it can't help words over a see-through one. */}
                {coverWords(doc, a.id).length > 0 && !assets.find((x) => x.id === photoOf.assetId)?.analysis?.transparent && <button className="link small" title="Shades the photo behind the title and makes the words white" onClick={() => run('Make the words stand out', (d) => liftCoverWords(d, a.id))}>Make the words stand out</button>}
              </div>
            )}
            {choosing === a.id && (
              usable.length ? (
                <div className="photo-strip">
                  {usable.map((p) => (
                    <button key={p.id} className={photoOf?.assetId === p.id ? 'on' : ''} title={p.fileName} aria-label={p.fileName} onClick={() => {
                      setChoosing(null);
                      run(`Fill ${a.label.toLowerCase()}`, (d) => setCoverFill(d, a.id, { kind: 'photo', asset: p }));
                    }}>
                      <img src={thumbUrl(p.id)} alt="" loading="lazy" />
                    </button>
                  ))}
                </div>
              ) : <p className="muted small">Import photos first.</p>
            )}
          </div>
        );
      })}
    </>
  );
}

/** How the spine's text runs: direction, place, size and colour. */
function SpineStyle() {
  const doc = useEditor((s) => s.doc)!;
  const { run, gesture, endGesture } = useEditor.getState();
  const now = spineTextOf(doc);
  const el = now && doc.cover?.elements.find((e) => e.id === now.elementId);
  if (!now || el?.type !== 'text') return null;
  const max = maxSpineSizePt(doc);
  return (
    <>
      <div className="field-row">
        <div className="field">
          <span>Reads</span>
          <div className="seg seg-wide">
            <button className={now.direction === 'down' ? 'on' : ''} title="Top to bottom (usual in English)" onClick={() => run('Spine reads down', (d) => styleSpineText(d, { direction: 'down' }))}>Down</button>
            <button className={now.direction === 'up' ? 'on' : ''} title="Bottom to top" onClick={() => run('Spine reads up', (d) => styleSpineText(d, { direction: 'up' }))}>Up</button>
          </div>
        </div>
        <label className="field">
          <span>Colour</span>
          <ColorInput value={el.color} label="Spine text colour" apply={(d, color) => updateElement(d, d.cover!.id, now.elementId, { color, styleLinked: false })} />
        </label>
      </div>
      <div className="field">
        <span>Sits at the</span>
        <div className="seg seg-wide">
          {(['top', 'middle', 'bottom'] as const).map((place) => <button key={place} className={now.place === place ? 'on' : ''} onClick={() => run(`Spine text: ${place}`, (d) => styleSpineText(d, { place }))}>{place[0].toUpperCase() + place.slice(1)}</button>)}
        </div>
      </div>
      <label className="field">
        <span>Size — {now.sizePt} pt</span>
        <input type="range" min={5} max={Math.max(5.5, max)} step={0.5} value={Math.min(now.sizePt, max)} aria-label="Spine text size"
          onChange={(e) => gesture((d) => styleSpineText(d, { sizePt: Number(e.target.value) }))} onPointerUp={() => endGesture('Spine text size')} onKeyUp={() => endGesture('Spine text size')} />
      </label>
    </>
  );
}

/** Back-cover blurb and spine title. */
function BackAndSpine() {
  const doc = useEditor((s) => s.doc)!;
  const { run, select } = useEditor.getState();
  const cover = doc.cover!;
  const spineEl = spineTextElement(doc);
  const blurb = backBlurbElement(doc);
  const [spineText, setText] = useState(spineEl?.type === 'text' ? spineEl.text : doc.title);
  useEffect(() => {
    if (spineEl?.type === 'text') setText(spineEl.text);
  }, [spineEl?.type === 'text' ? spineEl.text : null]); // eslint-disable-line react-hooks/exhaustive-deps
  const allowed = spineTextAllowed(doc);
  const pr = printer(doc.settings.printerId);
  return (
    <>
      <div className="section-title">Back cover</div>
      {blurb ? (
        <button className="btn btn-small" onClick={() => select({ spreadId: cover.id, elementId: blurb.id })}><Icon name="text" /> Edit the back-cover text</button>
      ) : (
        <button className="btn btn-small" onClick={() => {
          let id = '';
          run('Add back-cover text', (d) => {
            const r = addBackBlurb(d);
            id = r.newId;
            return r.doc;
          });
          if (id) select({ spreadId: cover.id, elementId: id });
        }}>
          <Icon name="text" /> Add back-cover text
        </button>
      )}

      <div className="section-title">Spine text</div>
      {allowed ? (
        <>
          <div className="row">
            <input className="text-mask-input" value={spineText} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.stopPropagation()} aria-label="Spine text" placeholder="Title on the spine" />
            <button className="btn btn-small btn-primary" disabled={!spineText.trim()} onClick={() => run(spineEl ? 'Update spine text' : 'Add spine text', (d) => setSpineText(d, spineText.trim()))}>{spineEl ? 'Update' : 'Add'}</button>
          </div>
          {spineEl && (
            <div className="row">
              <button className="link small" onClick={() => select({ spreadId: cover.id, elementId: spineEl.id })}>Style it…</button>
              <button className="link small danger" onClick={() => run('Remove spine text', (d) => removeSpineText(d))}>Remove</button>
            </div>
          )}
          <SpineStyle />
          {!spineEl && <p className="muted small">Keep it short — the title, maybe the year.</p>}
        </>
      ) : (
        <p className="muted small">The spine is too thin for text: {pr.name} prints spine text from {pr.spineTextMinPages} pages and a 6 mm spine (this book: {pageCountOf(doc)} pages, {coverDims(doc).spine.mm.toFixed(1)} mm).</p>
      )}
    </>
  );
}
