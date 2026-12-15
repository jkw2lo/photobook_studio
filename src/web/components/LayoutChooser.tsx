import { useMemo, useState } from 'react';
import { MOSAIC_LAYOUT, TEMPLATES, applyMosaicLayout, applyTemplate, isPrintable, template, type BookDocument, type PageSide, type PhotoAsset } from '../../core';
import { Surface } from './BookPreview';
import { CollageDiagram } from './CollageControls';
import { TemplateDiagram } from './TemplatePicker';

// Page layouts in one place: pick a layout, see it on this spread with its own photos (on the left
// page and on the right page), then apply it where you want it. Replaces two identical pickers,
// one per page, where a click applied straight away.

type Pick = { kind: 'page' | 'spread'; id: string } | null;

const nameOf = (id: string | undefined) => (id === MOSAIC_LAYOUT ? 'Mosaic' : id ? template(id)?.name ?? id : 'None');

export function LayoutChooser({ doc, index, assets, run }: {
  doc: BookDocument;
  index: number;
  assets: Map<string, PhotoAsset>;
  run: (label: string, fn: (d: BookDocument) => BookDocument) => boolean;
}) {
  const n = doc.spreads.length;
  const spread = doc.spreads[index];
  const sides = (['left', 'right'] as const).filter((side) => isPrintable(index, side, n));
  const canSpread = n > 2 && index > 0 && index < n - 1;
  const [pick, setPick] = useState<Pick>(null);
  const photosOn = (side: PageSide) => spread.elements.filter((e) => e.type === 'image' && e.assetId && (side === 'left' ? e.xMm + e.widthMm / 2 < doc.settings.trimWidthMm : e.xMm + e.widthMm / 2 >= doc.settings.trimWidthMm)).length;
  const counts = new Set(sides.map(photosOn));

  const applyTo = (d: BookDocument, side: PageSide | 'spread', id: string) =>
    id === MOSAIC_LAYOUT ? applyMosaicLayout(d, index, side, assets, Date.now() % 1000) : applyTemplate(d, index, side, id, assets);

  // What the spread would look like: the picked layout on each page it can go on.
  const previews = useMemo(() => {
    if (!pick) return [];
    const targets: (PageSide | 'spread')[] = pick.kind === 'spread' ? ['spread'] : sides;
    return targets.map((side) => {
      try {
        return { side, doc: applyTo(doc, side, pick.id) };
      } catch {
        return { side, doc: null };
      }
    });
  }, [pick, doc, index]); // eslint-disable-line react-hooks/exhaustive-deps

  const pageLayouts = TEMPLATES.filter((t) => t.scope === 'page' && !t.special).sort((a, b) => a.imageCount - b.imageCount);
  const spreadLayouts = TEMPLATES.filter((t) => t.scope === 'spread' && !t.special).sort((a, b) => a.imageCount - b.imageCount);
  const apply = (side: PageSide | 'spread') => {
    if (!pick) return;
    if (run(`Layout: ${nameOf(pick.id)}`, (d) => applyTo(d, side, pick.id))) setPick(null);
  };
  const where = (side: PageSide | 'spread') => (side === 'spread' ? 'the whole spread' : `the ${side} page`);

  return (
    <div className="layout-chooser">
      <div className="section-title">Layout</div>
      <p className="muted small layout-now">
        {spread.layout?.spread ? <>Whole spread: <strong>{nameOf(spread.layout.spread)}</strong></> : sides.map((side, k) => (
          <span key={side}>{k > 0 && ' · '}{side === 'left' ? 'Left' : 'Right'}: <strong>{nameOf(spread.layout?.[side])}</strong></span>
        ))}
      </p>

      {pick && (
        <div className="layout-preview" aria-live="polite">
          <div className="row between">
            <strong>{nameOf(pick.id)}</strong>
            <button className="link small" onClick={() => setPick(null)}>Cancel</button>
          </div>
          {previews.map(({ side, doc: d }) => (
            <div key={side} className="layout-preview-option">
              {d ? <Surface doc={d} index={index} width={300} assets={assets} /> : <p className="muted small">This layout can’t go on {where(side)}.</p>}
              <button className="btn btn-small btn-primary" disabled={!d} onClick={() => apply(side)}>
                Apply to {where(side)}
              </button>
            </div>
          ))}
          <p className="muted small">Extra photos go back to the library; extra frames start empty. ⌘Z undoes it.</p>
        </div>
      )}

      {canSpread && (
        <>
          <div className="section-title small-title">Across both pages</div>
          <div className="template-grid">
            {spreadLayouts.map((t) => (
              <button key={t.id} className={`template ${pick?.id === t.id ? 'picked' : ''} ${spread.layout?.spread === t.id ? 'on' : ''}`} title={`${t.name} — ${t.imageCount} photo${t.imageCount === 1 ? '' : 's'}`} onClick={() => setPick({ kind: 'spread', id: t.id })}>
                <TemplateDiagram t={t} wide />
              </button>
            ))}
          </div>
        </>
      )}

      <div className="section-title small-title">One page</div>
      <div className="template-grid">
        <button className={`template mosaic-option ${pick?.id === MOSAIC_LAYOUT ? 'picked' : ''}`} title="Mosaic — fits however many photos are on the page, edge to edge" onClick={() => setPick({ kind: 'page', id: MOSAIC_LAYOUT })}>
          <CollageDiagram id="mosaic" /> Mosaic
        </button>
        {pageLayouts.map((t) => (
          <button
            key={t.id}
            className={`template ${pick?.id === t.id ? 'picked' : ''} ${sides.some((s) => spread.layout?.[s] === t.id) ? 'on' : ''} ${counts.has(t.imageCount) ? 'fits' : ''}`}
            title={`${t.name} — ${t.imageCount} photo${t.imageCount === 1 ? '' : 's'}`}
            onClick={() => setPick({ kind: 'page', id: t.id })}
          >
            <TemplateDiagram t={t} />
          </button>
        ))}
      </div>
      <p className="muted small">Click a layout to preview it on this spread. Highlighted ones fit the number of photos already on a page.</p>
    </div>
  );
}
