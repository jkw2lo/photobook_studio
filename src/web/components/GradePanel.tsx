import { memo, useEffect, useId, useState } from 'react';
import {
  ART_EFFECTS, GRADE_PRESETS, GRADIENT_PRESETS, INK_SETS, artEffect, bookInks, newArt, NO_GRADE, adjustPhotos, autoAdjust, findSurface, gradeColor, gradeFromPreset, gradientCss, isNeutralGrade, setSurfaceGrade, vignetteCss, vignetteStops, washCss, washesOf,
  type BookDocument, type ColorGrade, type PhotoArt, type ImageElement, type PhotoAsset, type PhotoWash, type WashBlend,
} from '../../core';
import { photoUrl, supports } from '../api';
import { useEditor } from '../store';
import { ColorInput } from './ColorInput';
import { GradientFields } from './DesignPanel';
import { Icon } from './Icon';
import { GradeFilter } from './SpreadView';

// Photo › Colour: ready-made looks, gradients, and the sliders — for one photo, several, a page or
// the whole document. They all edit the same thing (a ColorGrade), so they share these controls.

type Apply = (d: BookDocument, next: ColorGrade | undefined) => BookDocument;

/** A grade to store: nothing at all when it changes nothing. */
const tidy = (g: ColorGrade | undefined) => (g && !isNeutralGrade(g) ? g : undefined);

// ---- looks -----------------------------------------------------------------------------------------

const SWATCH: [number, number, number][] = [[214, 98, 82], [236, 196, 112], [96, 160, 120], [84, 132, 196], [230, 216, 200]];

/** A look tried on a photo: the same filter and overlays as on the page. */
const LookThumb = memo(function LookThumb({ grade, asset }: { grade: ColorGrade; asset: PhotoAsset }) {
  const id = `look${useId().replace(/:/g, '')}`;
  const corners = vignetteStops([grade]);
  return (
    <span className="look-thumb">
      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden><GradeFilter id={id} chain={[grade]} scale={1} /></svg>
      <img src={photoUrl(asset.id, 's', grade.art)} alt="" loading="lazy" style={{ filter: isNeutralGrade(grade) ? undefined : `url(#${id})` }} />
      {washesOf([grade]).map((w, i) => <i key={i} style={{ background: washCss(w), opacity: w.opacity, mixBlendMode: w.blend }} />)}
      {corners && <i style={{ background: vignetteCss(corners) }} />}
    </span>
  );
});

/** Ready-made looks, shown on the photo itself when there is one. */
function GradePresets({ value, asset, onPick }: { value: ColorGrade; asset?: PhotoAsset; onPick: (next: ColorGrade | undefined, name: string) => void }) {
  return (
    <div className="grade-presets">
      {GRADE_PRESETS.map((p) => {
        const g = gradeFromPreset(p.id);
        const on = value.preset === p.id || (p.id === 'none' && isNeutralGrade({ ...value, art: undefined }));
        return (
          <button key={p.id} className={`grade-preset ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => onPick(p.id === 'none' && !value.art ? undefined : { ...g, art: value.art }, p.name)} title={p.name}>
            {asset ? <LookThumb grade={{ ...g, art: value.art }} asset={asset} /> : (
              <span className="grade-swatch">{SWATCH.map((c, i) => <i key={i} style={{ background: `rgb(${gradeColor(g, c).join(',')})` }} />)}</span>
            )}
            <span className="small">{p.name}</span>
          </button>
        );
      })}
    </div>
  );
}

// ---- sliders ----------------------------------------------------------------------------------------

type SliderKey = 'brightness' | 'contrast' | 'highlights' | 'shadows' | 'fade' | 'saturation' | 'warmth' | 'tint' | 'sharpness' | 'vignette';

const SLIDERS: { title: string; items: { key: SliderKey; name: string; min?: number; ends?: [string, string] }[] }[] = [
  {
    title: 'Light', items: [
      { key: 'brightness', name: 'Brightness' },
      { key: 'contrast', name: 'Contrast' },
      { key: 'highlights', name: 'Highlights', ends: ['Bring back bright areas', 'Brighten bright areas'] },
      { key: 'shadows', name: 'Shadows', ends: ['Deepen dark areas', 'Open up dark areas'] },
      { key: 'fade', name: 'Fade', min: 0 },
    ],
  },
  {
    title: 'Colour', items: [
      { key: 'saturation', name: 'Saturation' },
      { key: 'warmth', name: 'Warmth', ends: ['Cooler', 'Warmer'] },
      { key: 'tint', name: 'Tint', ends: ['Greener', 'Pinker'] },
    ],
  },
  {
    title: 'Finish', items: [
      { key: 'sharpness', name: 'Sharpness', ends: ['Softer, down to a blur', 'Crisper'] },
      { key: 'vignette', name: 'Vignette', ends: ['White corners', 'Dark corners'] },
    ],
  },
];

/** Every slider of a grade, wherever it lives. Double-click one (or its number) to reset it. */
export function GradeSliders({ value, apply, label }: { value: ColorGrade; apply: Apply; label: string }) {
  const { run, gesture, endGesture } = useEditor.getState();
  return (
    <>
      {SLIDERS.map((group) => (
        <div key={group.title} className="slider-group">
          <div className="section-title">{group.title}</div>
          {group.items.map(({ key, name, min = -100, ends }) => {
            const v = value[key] ?? 0;
            const reset = () => run(`Reset ${name.toLowerCase()}`, (d) => apply(d, { ...value, [key]: 0, preset: 'custom' }));
            return (
              <label className="slider" key={key} title={ends ? `← ${ends[0]} · ${ends[1]} →` : undefined}>
                <span>{name}</span>
                <input
                  type="range" min={min} max={100} step={1} value={v} aria-label={`${label} ${name.toLowerCase()}`}
                  onChange={(e) => gesture((d) => apply(d, { ...value, [key]: Number(e.target.value), preset: 'custom' }))}
                  onPointerUp={() => endGesture(`${label}: ${name.toLowerCase()}`)} onKeyUp={() => endGesture(`${label}: ${name.toLowerCase()}`)}
                  onDoubleClick={reset}
                />
                <output className={v ? 'set' : ''} onDoubleClick={reset}>{v > 0 ? '+' : ''}{v}</output>
              </label>
            );
          })}
        </div>
      ))}
    </>
  );
}

/** Turn photos into a negative (white becomes black, colours their opposites), or back. */
export function InvertButton({ value, apply, label }: { value: ColorGrade; apply: Apply; label: string }) {
  return (
    <button className={`btn btn-small ${value.invert ? 'btn-on' : ''}`} aria-pressed={!!value.invert} title="A negative: white becomes black and every colour its opposite (works with black & white too)"
      onClick={() => useEditor.getState().run(value.invert ? `Un-invert ${label}` : `Invert ${label}`, (d) => apply(d, { ...value, invert: !value.invert || undefined, preset: 'custom' }))}>
      <Icon name="contrast" /> Invert
    </button>
  );
}

// ---- gradients --------------------------------------------------------------------------------------

const BLENDS: { id: WashBlend; name: string; title: string }[] = [
  { id: 'soft-light', name: 'Tint', title: 'Colours the photo gently, keeping its light and dark' },
  { id: 'normal', name: 'Cover', title: 'Laid straight over the photo' },
  { id: 'multiply', name: 'Darken', title: 'Like coloured glass: the photo gets darker' },
  { id: 'screen', name: 'Lighten', title: 'Like coloured light: the photo gets brighter' },
  { id: 'overlay', name: 'Punch', title: 'Colours the photo strongly, with more contrast' },
];

const DUOS: { name: string; dark: string; light: string }[] = [
  { name: 'Blue ink', dark: '#14213d', light: '#f3eee3' },
  { name: 'Rose', dark: '#4a1942', light: '#ffd9cf' },
  { name: 'Forest', dark: '#10302b', light: '#f0e9c9' },
  { name: 'Sunset', dark: '#3b1c5a', light: '#ffb57a' },
  { name: 'Cyan', dark: '#0b2545', light: '#8ef6e4' },
  { name: 'Terracotta', dark: '#5a2a1b', light: '#f7e3cf' },
];

const DEFAULT_WASH: PhotoWash = { gradient: { ...GRADIENT_PRESETS[0].gradient, angleDeg: 180 }, opacity: 0.6, blend: 'soft-light' };

/** Colour from a gradient: laid over the photo, or in place of its own colours (two-tone). */
function GradeGradient({ value, apply, label }: { value: ColorGrade; apply: Apply; label: string }) {
  const { run, gesture, endGesture } = useEditor.getState();
  const wash = value.wash;
  const duo = value.duotone;
  const set = (patch: Partial<ColorGrade>): ColorGrade => ({ ...value, ...patch, preset: 'custom' });
  const mode = wash ? 'wash' : duo ? 'duo' : 'none';
  const strength = (v: number, name: string, next: (n: number) => Partial<ColorGrade>) => (
    <label className="slider">
      <span>Strength</span>
      <input type="range" min={0.05} max={1} step={0.01} value={v} aria-label={name} onChange={(e) => gesture((d) => apply(d, set(next(Number(e.target.value)))))} onPointerUp={() => endGesture(name)} onKeyUp={() => endGesture(name)} />
      <output className="set">{Math.round(v * 100)}%</output>
    </label>
  );
  return (
    <div className="stack tight photo-gradient">
      <div className="section-title">Gradient</div>
      <div className="seg seg-wide" role="radiogroup" aria-label="Photo gradient">
        <button role="radio" aria-checked={mode === 'none'} className={mode === 'none' ? 'on' : ''} onClick={() => mode !== 'none' && run('No gradient', (d) => apply(d, set({ wash: undefined, duotone: undefined })))}>None</button>
        <button role="radio" aria-checked={mode === 'wash'} className={mode === 'wash' ? 'on' : ''} title="Colours blending across the photo" onClick={() => mode !== 'wash' && run(`Gradient over ${label}`, (d) => apply(d, set({ wash: DEFAULT_WASH, duotone: undefined })))}>Over photo</button>
        <button role="radio" aria-checked={mode === 'duo'} className={mode === 'duo' ? 'on' : ''} title="Two colours in place of the photo’s own: one for its dark parts, one for its light" onClick={() => mode !== 'duo' && run(`Two-tone ${label}`, (d) => apply(d, set({ duotone: { dark: DUOS[0].dark, light: DUOS[0].light, amount: 1 }, wash: undefined })))}>Two-tone</button>
      </div>
      {wash && (
        <>
          <GradientFields value={wash.gradient} label="Photo" single={wash.clear} apply={(d, gradient) => apply(d, set({ wash: { ...wash, gradient } }))} />
          <label className="field check">
            <input type="checkbox" checked={!!wash.clear} onChange={(e) => run(e.target.checked ? 'Fade gradient to clear' : 'Two-colour gradient', (d) => apply(d, set({ wash: { ...wash, clear: e.target.checked || undefined } })))} />
            <span>Fade to clear at one end</span>
          </label>
          <div className="seg seg-wide" role="radiogroup" aria-label="How the gradient mixes with the photo">
            {BLENDS.map((b) => <button key={b.id} role="radio" aria-checked={wash.blend === b.id} title={b.title} className={wash.blend === b.id ? 'on' : ''} onClick={() => run(`Gradient: ${b.name.toLowerCase()}`, (d) => apply(d, set({ wash: { ...wash, blend: b.id } })))}>{b.name}</button>)}
          </div>
          {strength(wash.opacity, 'Gradient strength', (opacity) => ({ wash: { ...wash, opacity } }))}
        </>
      )}
      {duo && !wash && (
        <>
          <div className="gradient-presets">
            {DUOS.map((x) => (
              <button key={x.name} className={`gradient-preset ${duo.dark === x.dark && duo.light === x.light ? 'on' : ''}`} title={x.name} aria-label={x.name} style={{ background: gradientCss({ from: x.dark, to: x.light, angleDeg: 90 }) }}
                onClick={() => run(`Two-tone: ${x.name}`, (d) => apply(d, set({ duotone: { ...duo, dark: x.dark, light: x.light } })))} />
            ))}
          </div>
          <div className="field-row">
            <label className="field"><span>Dark parts</span><ColorInput value={duo.dark} label="Two-tone" apply={(d, c) => apply(d, set({ duotone: { ...duo, dark: c } }))} /></label>
            <label className="field"><span>Light parts</span><ColorInput value={duo.light} label="Two-tone" apply={(d, c) => apply(d, set({ duotone: { ...duo, light: c } }))} /></label>
          </div>
          {strength(duo.amount, 'Two-tone strength', (amount) => ({ duotone: { ...duo, amount } }))}
        </>
      )}
    </div>
  );
}

// ---- art ----------------------------------------------------------------------------------------------

/** Redraw photos as cut paper, prints, colour fields…, each shown on the photo itself. */
function ArtControls({ value, asset, apply, label }: { value: ColorGrade; asset?: PhotoAsset; apply: Apply; label: string }) {
  const style = useEditor((s) => s.doc!.style);
  const { run } = useEditor.getState();
  const art = value.art;
  const effect = artEffect(art?.id);
  // Redrawing takes a moment, so a slider shows where it is at once and the photo follows on letting go.
  const [held, setHeld] = useState<Partial<PhotoArt>>({});
  useEffect(() => setHeld({}), [art]);
  const set = (next: PhotoArt | undefined): ColorGrade => ({ ...value, art: next, preset: 'custom' });
  const change = (name: string, patch: Partial<PhotoArt>) => art && run(name, (d) => apply(d, set({ ...art, ...patch })));
  // The web version has no image server to redraw photos with.
  if (!supports.art) {
    return (
      <div className="stack tight art">
        <div className="section-title">Turn it into art</div>
        <p className="muted small">Turning photos into screen prints, cut paper and other art needs the desktop app.</p>
      </div>
    );
  }
  const slider = (key: 'size' | 'colors' | 'strength' | 'angleDeg', name: string, min: number, max: number, step: number, at: number, unit = '') => {
    const v = held[key] ?? at;
    const done = () => held[key] !== undefined && held[key] !== at && change(`${effect!.name}: ${name.toLowerCase()}`, { [key]: held[key] });
    return (
      <label className="slider">
        <span>{name}</span>
        <input type="range" min={min} max={max} step={step} value={v} aria-label={name} onChange={(e) => setHeld((h) => ({ ...h, [key]: Number(e.target.value) }))} onPointerUp={done} onKeyUp={done} onBlur={done} />
        <output className="set">{key === 'strength' ? Math.round(v * 100) : v}{unit}</output>
      </label>
    );
  };
  const sets = [{ id: 'book', name: 'This book’s colours', inks: bookInks(style) }, ...INK_SETS];
  const same = (a?: string[], b?: string[]) => a?.join().toLowerCase() === b?.join().toLowerCase();
  return (
    <div className="stack tight art">
      <div className="section-title">Turn it into art</div>
      <div className="grade-presets">
        {ART_EFFECTS.map((e) => {
          const on = art?.id === e.id;
          const look: ColorGrade = { ...NO_GRADE, art: newArt(e.id, style) };
          return (
            <button key={e.id} className={`grade-preset ${on ? 'on' : ''}`} aria-pressed={on} title={e.hint} onClick={() => run(on ? `Take ${e.name.toLowerCase()} off ${label}` : `${e.name}: ${label}`, (d) => apply(d, set(on ? undefined : newArt(e.id, style))))}>
              {asset ? <LookThumb grade={look} asset={asset} /> : <span className="grade-swatch" />}
              <span className="small">{e.name}</span>
            </button>
          );
        })}
      </div>
      {art && effect && (
        <>
          {effect.inks && (
            <div className="field">
              <span>{effect.inks === 2 ? 'Ink and paper' : 'Inks'}</span>
              <div className="ink-sets">
                {effect.inks === 'own' && <button className={`ink-set ${art.inks ? '' : 'on'}`} title="The photo’s own colours" onClick={() => change('Own colours', { inks: undefined })}>Photo</button>}
                {sets.map((x) => (
                  <button key={x.id} className={`ink-set ${same(art.inks, x.inks) ? 'on' : ''}`} title={x.name} aria-label={x.name} onClick={() => change(`Inks: ${x.name}`, { inks: x.inks })}>
                    {(effect.inks === 2 ? [x.inks[0], x.inks[x.inks.length - 1]] : x.inks).map((c) => <i key={c} style={{ background: c }} />)}
                  </button>
                ))}
              </div>
              {art.inks && (
                <div className="ink-row">
                  {art.inks.map((c, i) => (effect.inks === 2 && i > 0 && i < art.inks!.length - 1 ? null : (
                    <ColorInput key={i} value={c} label="Ink" apply={(d, hex) => apply(d, set({ ...art, inks: art.inks!.map((x, j) => (j === i ? hex : x)) }))} />
                  )))}
                  {effect.inks === 2 && <button className="btn btn-small" title="Ink where the paper was, and paper where the ink was" onClick={() => change('Swap ink and paper', { inks: [...art.inks!].reverse() })}><Icon name="swap" /> Swap</button>}
                </div>
              )}
            </div>
          )}
          {slider('size', effect.size, 0, 100, 1, art.size ?? 50)}
          {effect.colors && slider('colors', 'Colours', 2, 10, 1, art.colors ?? 6)}
          {effect.angle && (effect.id === 'halftone' || effect.id === 'lines' ? slider('angleDeg', 'Angle', -90, 90, 5, art.angleDeg ?? 0, '°') : (
            <div className="seg seg-wide" role="radiogroup" aria-label="Direction">
              {([[0, effect.id === 'sliced' ? 'Upright strips' : 'Across'], [90, effect.id === 'sliced' ? 'Level strips' : 'Up and down']] as const).map(([deg, name]) => (
                <button key={deg} role="radio" aria-checked={(art.angleDeg ?? 0) === deg} className={(art.angleDeg ?? 0) === deg ? 'on' : ''} onClick={() => change(name, { angleDeg: deg })}>{name}</button>
              ))}
            </div>
          ))}
          {slider('strength', 'Strength', 0.1, 1, 0.05, art.strength ?? 1, '%')}
          <button className="link small" onClick={() => run(`Remove ${effect.name.toLowerCase()}`, (d) => apply(d, set(undefined)))}>Back to the photo</button>
        </>
      )}
    </div>
  );
}

// ---- before and after --------------------------------------------------------------------------------

/** Hold to see the photo(s) without this colour. */
export function CompareButton({ scope }: { scope: 'photo' | 'page' | 'book' }) {
  const on = useEditor((s) => s.compare === scope);
  const show = (v: boolean) => useEditor.setState({ compare: v ? scope : null });
  useEffect(() => () => useEditor.setState({ compare: null }), []);
  return (
    <button className={`btn btn-small ${on ? 'btn-on' : ''}`} title="Press and hold to see it as it was"
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); show(true); }} onPointerUp={() => show(false)} onPointerCancel={() => show(false)} onLostPointerCapture={() => show(false)}
      onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && show(true)} onKeyUp={() => show(false)} onBlur={() => show(false)}>
      <Icon name="compare" /> Hold for before
    </button>
  );
}

// ---- for a page, or the whole document ---------------------------------------------------------------

/**
 * A colour grade for every photo in a scope: the whole document (`surfaceId` missing) or one page,
 * spread or cover. Page grades apply on top of each photo's own adjustment, under the document's.
 */
export function GradeControls({ surfaceId }: { surfaceId?: string } = {}) {
  const doc = useEditor((s) => s.doc)!;
  const assets = useEditor((s) => s.assetMap);
  const { run } = useEditor.getState();
  const surface = surfaceId ? findSurface(doc, surfaceId)?.surface : undefined;
  const grade = (surfaceId ? surface?.grade : doc.grade) ?? NO_GRADE;
  const poster = doc.settings.product === 'poster';
  // Remembered here too, so the choice sticks before any grade is picked.
  const [scope, setScope] = useState<'photos' | 'page'>(grade.scope ?? 'photos');
  useEffect(() => setScope(grade.scope ?? 'photos'), [grade.scope]);
  const apply = (d: BookDocument, next: ColorGrade | undefined, sc = scope) => {
    const g = tidy(next);
    const scoped = g && { ...g, scope: sc === 'page' ? ('page' as const) : undefined };
    return surfaceId ? setSurfaceGrade(d, surfaceId, scoped) : { ...d, grade: scoped };
  };
  const whole = surfaceId ? 'page' : poster ? 'poster' : 'book';
  const pick = (sc: 'photos' | 'page') => {
    setScope(sc);
    if (!isNeutralGrade(grade)) run(sc === 'page' ? `Grade the whole ${whole}` : 'Grade only the photos', (d) => apply(d, grade, sc));
  };
  const where = scope === 'page' ? `on everything ${surfaceId ? 'on this page' : `in the ${whole}`} — photos, background, text and shapes (gradients go on photos only)` : `only to the photos ${surfaceId ? 'on this page' : `in the ${whole}`}; the background, text and shapes keep their colours`;
  // Try the looks on the first photo there is.
  const first = (surface ? [surface] : doc.spreads).flatMap((s) => s.elements).find((e): e is ImageElement => e.type === 'image' && !!e.assetId && assets.has(e.assetId));
  return (
    <div className="stack">
      <div className="field">
        <span>Change the colour of</span>
        <div className="seg seg-wide" role="radiogroup" aria-label="Change the colour of">
          <button role="radio" aria-checked={scope === 'photos'} className={scope === 'photos' ? 'on' : ''} onClick={() => pick('photos')}>Photos only</button>
          <button role="radio" aria-checked={scope === 'page'} className={scope === 'page' ? 'on' : ''} onClick={() => pick('page')}>Everything</button>
        </div>
      </div>
      <GradePresets value={grade} asset={first ? assets.get(first.assetId!) : undefined} onPick={(next, name) => run(`Grade: ${name}`, (d) => apply(d, next))} />
      <div className="btn-grid">
        <InvertButton value={grade} apply={apply} label={whole} />
      </div>
      <ArtControls value={grade} asset={first ? assets.get(first.assetId!) : undefined} apply={apply} label={`${whole} photos`} />
      <GradeGradient value={grade} apply={apply} label={`${whole} photos`} />
      <GradeSliders value={grade} apply={apply} label="Grade" />
      {!isNeutralGrade(grade) && <button className="link small" onClick={() => run('Reset colour', (d) => apply(d, undefined))}>Reset the {whole}’s colour</button>}
      <p className="muted small">This applies {where}, on screen and in the PDF. Double-click a slider to reset it.</p>
    </div>
  );
}

// ---- for photos --------------------------------------------------------------------------------------

/** One photo's own colour, or several photos' together (starting from the first's). */
export function PhotoAdjustControls({ photos, spreadId }: { photos: ImageElement[]; spreadId: string }) {
  const assets = useEditor((s) => s.assetMap);
  const copied = useEditor((s) => s.copiedLook);
  const { run, copyLook, pasteLook } = useEditor.getState();
  const ids = photos.map((e) => e.id);
  const value = photos[0].adjust ?? NO_GRADE;
  const n = photos.length;
  const label = n > 1 ? `${n} photos` : 'photo';
  const apply: Apply = (d, next) => adjustPhotos(d, spreadId, ids, tidy(next));
  const asset = photos[0].assetId ? assets.get(photos[0].assetId) : undefined;
  const bw = value.mono === 'bw';
  return (
    <div className="stack">
      <GradePresets value={value} asset={asset} onPick={(next, name) => run(`${name}: ${label}`, (d) => apply(d, next))} />
      <div className="btn-grid">
        <button className={`btn btn-small ${value.preset === 'auto' ? 'btn-on' : ''}`} title={n > 1 ? 'Each photo gets its own fix for exposure and colour cast' : 'Fix exposure, add a little contrast and colour, and neutralise a colour cast'}
          onClick={() => run(`Auto-enhance ${label}`, (d) => adjustPhotos(d, spreadId, ids, (e) => autoAdjust((e.assetId ? assets.get(e.assetId)?.analysis : null) ?? null)))}>
          <Icon name="sparkle" /> {n > 1 ? 'Auto-enhance each' : 'Auto-enhance'}
        </button>
        <button className={`btn btn-small ${bw ? 'btn-on' : ''}`} aria-pressed={bw} onClick={() => run(bw ? 'Colour photo' : `Black & white ${label}`, (d) => apply(d, { ...value, mono: bw ? undefined : 'bw', preset: 'custom' }))}>Black & white</button>
        <InvertButton value={value} apply={apply} label={label} />
      </div>
      <ArtControls value={value} asset={asset} apply={apply} label={label} />
      <GradeGradient value={value} apply={apply} label={label} />
      <GradeSliders value={value} apply={apply} label={n > 1 ? 'Photos' : 'Photo'} />
      <div className="section-title">Use on other photos</div>
      <div className="btn-grid">
        <button className="btn btn-small" title="Copy this photo’s colour, gradient, border, shadow and soft edges (⌥⌘C)" onClick={() => copyLook(photos[0])}><Icon name="copy" /> Copy look</button>
        <button className="btn btn-small" disabled={!copied} title={copied ? 'Put the copied look on (⌥⌘V)' : 'Copy a photo’s look first'} onClick={() => pasteLook(spreadId, ids)}><Icon name="paste" /> Paste look</button>
      </div>
      {photos.some((e) => !isNeutralGrade(e.adjust)) && <button className="link small" onClick={() => run('Reset photo colour', (d) => apply(d, undefined))}>{n > 1 ? `Reset all ${n}` : 'Reset colour'}</button>}
    </div>
  );
}
