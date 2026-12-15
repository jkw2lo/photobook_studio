import { updateElement, type BookDocument, type ImageElement, type PhotoShadow } from '../../core';
import { useEditor } from '../store';
import { ColorInput } from './ColorInput';
import { OpacitySlider } from './DesignPanel';
import { NumField } from './Inspector';

// Photo › Effects: what surrounds a photo — border, shadow, soft edges — and how see-through it
// is. For one photo, or several at once (starting from the first's).

const SHADOWS: { id: string; name: string; make: (unit: number) => Omit<PhotoShadow, 'color'> }[] = [
  { id: 'soft', name: 'Soft', make: (u) => ({ dxMm: 0, dyMm: 1 * u, blurMm: 5 * u, opacity: 0.35 }) },
  { id: 'lifted', name: 'Lifted', make: (u) => ({ dxMm: 1.5 * u, dyMm: 3 * u, blurMm: 9 * u, opacity: 0.45 }) },
  { id: 'hard', name: 'Hard', make: (u) => ({ dxMm: 2 * u, dyMm: 2 * u, blurMm: 0, opacity: 0.85 }) },
  { id: 'glow', name: 'Glow', make: (u) => ({ dxMm: 0, dyMm: 0, blurMm: 10 * u, opacity: 0.8 }) },
];

const round = (v: number) => Math.round(v * 100) / 100;

export function PhotoEffects({ photos, spreadId }: { photos: ImageElement[]; spreadId: string }) {
  const doc = useEditor((s) => s.doc)!;
  const { run, gesture, endGesture } = useEditor.getState();
  const first = photos[0];
  const n = photos.length;
  const each = (patch: Partial<ImageElement>) => (d: BookDocument) => photos.reduce((acc, e) => updateElement(acc, spreadId, e.id, patch), d);
  const shadow = first.photoShadow;
  const unit = Math.min(doc.settings.trimWidthMm, doc.settings.trimHeightMm) / 200;
  const withShadow = (patch: Partial<PhotoShadow>) => each({ photoShadow: { ...shadow!, ...patch } });
  const masked = photos.some((e) => e.mask);
  return (
    <div className="stack">
      {n > 1 && <p className="muted small">Changes all {n} selected photos.</p>}
      <div className="section-title">Border</div>
      <div className="field-row">
        <NumField label="Width" value={first.borderMm} min={0} max={20} suffix="mm" apply={(d, v) => each({ borderMm: v })(d)} undoLabel="Border" />
        <label className="field">
          <span>Colour</span>
          <ColorInput value={first.borderColor} label="Border colour" apply={(d, c) => each({ borderColor: c })(d)} />
        </label>
      </div>
      {masked && <p className="muted small">Borders don’t apply to cut-out photos.</p>}

      <div className="section-title">Shadow</div>
      <div className="seg seg-wide" role="radiogroup" aria-label="Photo shadow">
        <button role="radio" aria-checked={!shadow} className={!shadow ? 'on' : ''} onClick={() => shadow && run('No photo shadow', each({ photoShadow: undefined }))}>None</button>
        {SHADOWS.map((s) => {
          const made = s.make(unit);
          const on = !!shadow && round(shadow.dxMm) === round(made.dxMm) && round(shadow.dyMm) === round(made.dyMm) && round(shadow.blurMm) === round(made.blurMm);
          return <button key={s.id} role="radio" aria-checked={on} className={on ? 'on' : ''} onClick={() => run(`Photo shadow: ${s.name.toLowerCase()}`, each({ photoShadow: { color: s.id === 'glow' ? '#fff3c4' : shadow?.color ?? '#000000', ...made } }))}>{s.name}</button>;
        })}
      </div>
      {shadow && (
        <>
          <div className="field-row">
            <label className="field"><span>Colour</span><ColorInput value={shadow.color} label="Photo shadow colour" apply={(d, c) => withShadow({ color: c })(d)} /></label>
            <NumField label="Softness" value={shadow.blurMm} min={0} max={60} step={0.5} suffix="mm" apply={(d, v) => withShadow({ blurMm: v })(d)} undoLabel="Shadow softness" />
          </div>
          <div className="field-row">
            <NumField label="Across" value={shadow.dxMm} min={-40} max={40} step={0.5} suffix="mm" apply={(d, v) => withShadow({ dxMm: v })(d)} undoLabel="Move shadow" />
            <NumField label="Down" value={shadow.dyMm} min={-40} max={40} step={0.5} suffix="mm" apply={(d, v) => withShadow({ dyMm: v })(d)} undoLabel="Move shadow" />
          </div>
          <label className="slider">
            <span>Strength</span>
            <input type="range" min={0.05} max={1} step={0.01} value={shadow.opacity} aria-label="Shadow strength" onChange={(e) => gesture(withShadow({ opacity: Number(e.target.value) }))} onPointerUp={() => endGesture('Shadow strength')} onKeyUp={() => endGesture('Shadow strength')} />
            <output className="set">{Math.round(shadow.opacity * 100)}%</output>
          </label>
        </>
      )}

      <div className="section-title">Edges</div>
      <label className="slider">
        <span>Soft edges</span>
        <input type="range" min={0} max={1} step={0.01} value={first.softEdge ?? 0} aria-label="Soft edges" onChange={(e) => gesture(each({ softEdge: Number(e.target.value) || undefined }))} onPointerUp={() => endGesture('Soft edges')} onKeyUp={() => endGesture('Soft edges')} onDoubleClick={() => run('Crisp edges', each({ softEdge: undefined }))} />
        <output className={first.softEdge ? 'set' : ''}>{Math.round((first.softEdge ?? 0) * 100)}%</output>
      </label>
      <p className="muted small">The photo fades into the page. For rounded corners or a shape, use Cut-out.</p>
      <OpacitySlider spreadId={spreadId} ids={photos.map((e) => e.id)} value={first.opacity ?? 1} />
    </div>
  );
}
