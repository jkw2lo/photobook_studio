import { useEffect, useRef, useState } from 'react';
import {
  COVER_INDEX, TEXT_ROLES, addChapter, applyMosaicLayout, nearestWeight, resetTextToStyle, roleLabel, saveTextAsRoleStyle, setTextRole, weightName, applyTemplate, defaultCrop, mirrorCrop, duplicateSpread, editPhotos, photoEdited, plainPhoto, tiltImage, MAX_TILT, effectiveDpi,
  fitFrameToPhoto, fontFamily, insertSpreadAfter, isPrintable, removeSpread, reorderElement, setFramePhoto,
  setSpreadChapter, setSpreadLocked, setSurfaceBackground, shuffleSpreadLayout, spreadPagesLabel, templateName, updateElement, isNeutralGrade, fillAreas,
  MM_PER_PT, TEXT_QUICK_STYLES, textBoxForDirection, findSurface, useAsBackground, applyQuickStyle, estimateTextHeightMm, boldWeight, isBold, type BookDocument, type ImageElement, type TextElement, type TextRole,
} from '../../core';
import { thumbUrl } from '../api';
import { duplicate, fillTo, flip, levelPhoto, remove, snapToFit, turnPhoto, togglePin, toggleKeepCrop, toggleKeepRotation, toggleLock } from '../elementActions';
import { selectedElement, useEditor, type PhotoPanelTab } from '../store';
import { ColorInput } from './ColorInput';
import { BookStyleSettings, PrintSettings, TextColorField, TitleFields, VersionHistory } from './BookPanel';
import { BookTemplatePanel, TextPageNotice } from './BookTemplates';
import { PosterTemplates } from './PosterTemplates';
import { TypeSection } from './TypePanel';
import { CoverPanel } from './CoverPanel';
import { FontPicker } from './FontPicker';
import { PosterBackgroundPanel, PosterCollagePanel, PosterSheetPanel } from './PosterUI';
import { DraftPanel } from './DraftPanel';
import { CalendarControls } from './CalendarControls';
import { OpacitySlider, PhotoShapeControls, ShapeControls, TextEffects, TextFill } from './DesignPanel';
import { CompareButton, GradeControls, PhotoAdjustControls } from './GradePanel';
import { PhotoEffects } from './PhotoEffects';
import { AddPanel, addSections, type AddSection } from './AddPanel';
import { AlignTools, LayersPanel, MultiPanel } from './SelectionPanel';
import { Icon } from './Icon';
import { PreflightPanel } from './PreflightPanel';
import { TextLooksPanel } from './TextLooks';
import { StickersPanel } from './StickersPanel';
import { PatternField } from './PatternField';
import { TemplatePicker } from './TemplatePicker';

// The right-hand panel. Five sections across the top that never change name, each with its own
// colour: Layout (the page or poster itself), Photo (the selected photo, and all photos), Text,
// Elements (shapes and everything else you can place) and Print. Each section's tools sit on binder
// tabs joined to the sheet below. Layers sit underneath, in a dock whose height you drag.

type Section = 'layout' | 'photo' | 'text' | 'elements' | 'print';
type PosterTab = 'collage' | 'templates' | 'background' | 'sheet';
type BookTab = 'page' | 'draft' | 'templates' | 'style';
type PhotoTab = PhotoPanelTab;
type TextTab = 'add' | 'looks' | 'text' | 'effects' | 'position' | 'type';
type ElementsTab = 'selected' | Exclude<AddSection, 'text'> | 'stickers';
type PrintTab = 'preflight' | 'setup' | 'versions';

const SECTIONS: { id: Section; label: string; icon: string; title: string }[] = [
  { id: 'layout', label: 'Layout', icon: 'layout', title: 'Layout: pages, drafts, templates and the overall style' },
  { id: 'photo', label: 'Photo', icon: 'image', title: 'Photo: crop, level, colour and cut out photos, and set the colour of them all' },
  { id: 'text', label: 'Text', icon: 'text', title: 'Text: add and edit text, finished looks, and fonts for the whole project' },
  { id: 'elements', label: 'Elements', icon: 'shape', title: 'Elements: shapes, stickers, calendars, maps and ready-made pages' },
  { id: 'print', label: 'Print', icon: 'printer', title: 'Print: check for problems, print settings and version history' },
];

/** Tabs that act on the selected text box, so they wait until there is one. */
const TEXT_SELECTION_TABS: readonly TextTab[] = ['text', 'effects', 'position'];

interface BinderTab<T extends string> {
  id: T;
  label: string;
  title?: string;
  dim?: boolean;
  disabled?: boolean;
  pill?: React.ReactNode;
}

function BinderTabs<T extends string>({ items, value, onChange, label }: { items: BinderTab<T>[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div className="binder-tabs" role="tablist" aria-label={label}>
      {items.map((x) => (
        <button key={x.id} role="tab" aria-selected={value === x.id} disabled={x.disabled} title={x.title} className={`${value === x.id ? 'on' : ''} ${x.dim ? 'dim' : ''}`} onClick={() => onChange(x.id)}>
          <span className="binder-label">{x.label}</span>
          {x.pill}
        </button>
      ))}
    </div>
  );
}

export function Inspector({ issueCount }: { issueCount: { error: number; warning: number } }) {
  const [section, setSection] = useState<Section>('layout');
  const [posterTab, setPosterTab] = useState<PosterTab>('collage');
  const [bookTab, setBookTab] = useState<BookTab>('page');
  const [photoTab, setPhotoTab] = useState<PhotoTab>('photo');
  const [textTab, setTextTab] = useState<TextTab>('add');
  const [elementsTab, setElementsTab] = useState<ElementsTab>('shapes');
  const [printTab, setPrintTab] = useState<PrintTab>('preflight');
  const selected = useEditor(selectedElement);
  const multiCount = useEditor((s) => s.multi.length);
  const onCover = useEditor((s) => s.currentSpread === COVER_INDEX);
  const poster = useEditor((s) => s.doc?.settings.product === 'poster');
  const doc = useEditor((s) => s.doc)!;
  const index = useEditor((s) => s.currentSpread);
  const collageFocus = useEditor((s) => s.collageFocus);
  const draftFocus = useEditor((s) => s.draftFocus);
  const photoFocus = useEditor((s) => s.photoFocus);
  const photoSelected = multiCount <= 1 && selected?.type === 'image';
  // Several photos (and nothing else) selected: adjust them together in Photo › Adjust.
  const photosSelected = useEditor((s) => {
    if (s.multi.length < 2 || !s.doc || !s.selection) return false;
    const els = findSurface(s.doc, s.selection.spreadId)?.surface.elements ?? [];
    return s.multi.every((id) => els.find((e) => e.id === id)?.type === 'image');
  });
  const textSelected = multiCount <= 1 && selected?.type === 'text';
  // Shapes, calendars, maps, and any selection of several things that aren't all photos.
  const otherSelected = !!selected && !photoSelected && !photosSelected && !textSelected;

  useEffect(() => {
    if (!collageFocus) return;
    setSection('layout');
    setPosterTab('collage');
  }, [collageFocus]);
  useEffect(() => {
    if (!draftFocus) return;
    setSection('layout');
    setBookTab('draft');
  }, [draftFocus]);
  useEffect(() => {
    if (!photoFocus) return;
    setSection('photo');
    setPhotoTab(photoFocus.tab);
  }, [photoFocus]);
  // Selecting something brings up its controls: photos in Photo, text in Text, the rest in Elements.
  // Clicking away goes back to the section you were on, if the selection is what switched it.
  const returnTo = useRef<{ from: Section; to: Section } | null>(null);
  useEffect(() => {
    if (!selected) {
      const r = returnTo.current;
      returnTo.current = null;
      if (r) setSection((t) => (t === r.to ? r.from : t));
      return;
    }
    const to: Section = photoSelected || photosSelected ? 'photo' : textSelected ? 'text' : 'elements';
    // Tabs that already work on the selection stay put; the others give way to the editing controls.
    if (photosSelected) setPhotoTab((t) => (t === 'position' || t === 'effects' ? t : 'colour'));
    else if (photoSelected) { /* every Photo tab works on the selected photo */ }
    else if (textSelected) setTextTab((t) => (t === 'add' || t === 'type' ? 'text' : t));
    else setElementsTab('selected');
    setSection((t) => {
      if (t !== to) returnTo.current = { from: returnTo.current?.from ?? t, to };
      return to;
    });
  }, [selected?.id, multiCount > 1, photosSelected]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!otherSelected) setElementsTab((e) => (e === 'selected' ? 'shapes' : e));
  }, [otherSelected]);

  const layoutTabs: BinderTab<string>[] = poster
    ? [{ id: 'collage', label: 'Collage' }, { id: 'templates', label: 'Templates' }, { id: 'background', label: 'Background' }, { id: 'sheet', label: 'Sheet' }]
    : [{ id: 'page', label: onCover ? 'Cover' : 'Page' }, { id: 'draft', label: 'Draft' }, { id: 'templates', label: 'Templates' }, { id: 'style', label: 'Style' }];
  const photoTabs: BinderTab<PhotoTab>[] = [
    { id: 'photo', label: 'Crop', dim: !photoSelected },
    { id: 'colour', label: 'Colour', title: photoSelected || photosSelected ? `Colour of the selected photo${photosSelected ? 's' : ''}` : `Colour of the photos on the ${poster ? 'poster' : 'spread or in the book'}` },
    { id: 'effects', label: 'Effects', title: 'Border, shadow, soft edges', dim: !photoSelected && !photosSelected },
    { id: 'cutout', label: 'Cut-out', dim: !photoSelected },
    { id: 'position', label: 'Position', dim: !photoSelected && !photosSelected },
  ];
  const needsText = textSelected ? undefined : 'Select a text box first';
  const textTabs: BinderTab<TextTab>[] = [
    { id: 'add', label: 'Add' },
    { id: 'looks', label: 'Looks' },
    { id: 'text', label: 'Edit', disabled: !textSelected, title: needsText },
    { id: 'effects', label: 'Effects', disabled: !textSelected, title: needsText },
    { id: 'position', label: 'Position', disabled: !textSelected, title: needsText },
    { id: 'type', label: 'Type', title: 'Fonts and text styles for the whole project' },
  ];
  // Without a text box selected, its tabs are off: show Add rather than a dead end.
  const shownTextTab: TextTab = !textSelected && TEXT_SELECTION_TABS.includes(textTab) ? 'add' : textTab;
  const elementTabs: BinderTab<ElementsTab>[] = [
    ...(otherSelected ? [{ id: 'selected' as const, label: 'Selected' }] : []),
    ...addSections(doc, index).flatMap((x): BinderTab<ElementsTab>[] => {
      if (x.id === 'text') return [];
      if (x.id === 'shapes') return [{ id: x.id, label: x.label }, { id: 'stickers', label: 'Stickers' }];
      return [{ id: x.id, label: x.label }];
    }),
  ];
  const shownElementsTab: ElementsTab = elementTabs.some((x) => x.id === elementsTab) ? elementsTab : 'shapes';
  const printTabs: BinderTab<PrintTab>[] = [
    {
      id: 'preflight', label: 'Preflight',
      pill: issueCount.error > 0 ? <span className="pill pill-error">{issueCount.error}</span> : issueCount.warning > 0 ? <span className="pill pill-warn">{issueCount.warning}</span> : <span className="pill pill-ok"><Icon name="check" size={11} /></span>,
    },
    { id: 'setup', label: 'Setup' },
    { id: 'versions', label: 'Versions' },
  ];

  const layoutTab = poster ? posterTab : bookTab;
  return (
    <aside className={`inspector section-${section}`}>
      <div className="section-head">
        <div className="section-cards" role="tablist" aria-label="Sections">
          {SECTIONS.map((x) => (
            <button key={x.id} role="tab" aria-selected={section === x.id} title={x.title} className={`section-card section-${x.id} ${section === x.id ? 'on' : ''}`} onClick={() => { returnTo.current = null; setSection(x.id); }}>
              <span className="section-icon"><Icon name={x.icon} size={16} /></span>
              <span className="section-label">{x.label}</span>
              {x.id === 'print' && issueCount.error > 0 && <span className="pill pill-error">{issueCount.error}</span>}
              {x.id === 'print' && issueCount.error === 0 && issueCount.warning > 0 && <span className="pill pill-warn">{issueCount.warning}</span>}
            </button>
          ))}
        </div>
        {section === 'layout' && <BinderTabs label="Layout" items={layoutTabs} value={layoutTab} onChange={(v) => (poster ? setPosterTab(v as PosterTab) : setBookTab(v as BookTab))} />}
        {section === 'photo' && <BinderTabs label="Photo" items={photoTabs} value={photoTab} onChange={setPhotoTab} />}
        {section === 'text' && <BinderTabs label="Text" items={textTabs} value={shownTextTab} onChange={setTextTab} />}
        {section === 'elements' && <BinderTabs label="Elements" items={elementTabs} value={shownElementsTab} onChange={setElementsTab} />}
        {section === 'print' && <BinderTabs label="Print" items={printTabs} value={printTab} onChange={setPrintTab} />}
      </div>
      <div className="inspector-body">
        {section === 'layout' && poster && posterTab === 'collage' && <PosterCollagePanel />}
        {section === 'layout' && poster && posterTab === 'templates' && <div className="stack"><TitleFields /><div className="section-title">Templates</div><PosterTemplates /></div>}
        {section === 'layout' && poster && posterTab === 'background' && <PosterBackgroundPanel />}
        {section === 'layout' && poster && posterTab === 'sheet' && <PosterSheetPanel />}
        {section === 'layout' && !poster && bookTab === 'page' && (onCover ? <CoverPanel /> : <SpreadPanel />)}
        {section === 'layout' && !poster && bookTab === 'draft' && <DraftPanel />}
        {section === 'layout' && !poster && bookTab === 'templates' && <BookTemplatePanel />}
        {section === 'layout' && !poster && bookTab === 'style' && <BookStyleSettings />}

        {section === 'photo' && photoTab === 'colour' && <ColourPanel />}
        {section === 'photo' && photoTab !== 'colour' && photosSelected && (
          photoTab === 'position' ? <MultiPanel /> : photoTab === 'effects' ? <SelectedPhotosEffects /> : (
            <div className="panel-empty">
              <Icon name="image" size={22} />
              <p>{multiCount} photos selected. Change them together in Colour and Effects, line them up in Position, or click one photo to crop or cut it.</p>
            </div>
          )
        )}
        {section === 'photo' && photoTab !== 'colour' && !photosSelected && (photoSelected ? <ElementPanel photoTab={photoTab} /> : (
          <div className="panel-empty">
            <Icon name="image" size={22} />
            <p>Click a photo on the {poster ? 'sheet' : 'page'} to crop, level, colour or cut it out.</p>
            <p className="muted small">Shift-click several photos to edit them together. Colour for a whole {poster ? 'poster' : 'page or book'} is on the Colour tab.</p>
          </div>
        ))}

        {section === 'text' && shownTextTab === 'add' && <AddPanel section="text" />}
        {section === 'text' && shownTextTab === 'looks' && <TextLooksPanel />}
        {section === 'text' && shownTextTab === 'type' && <div className="stack"><TextColorField /><TypeSection /></div>}
        {section === 'text' && (shownTextTab === 'text' || shownTextTab === 'effects' || shownTextTab === 'position') && <ElementPanel textTab={shownTextTab} />}

        {section === 'elements' && shownElementsTab === 'selected' && (multiCount > 1 ? <MultiPanel /> : <ElementPanel />)}
        {section === 'elements' && shownElementsTab === 'stickers' && <StickersPanel />}
        {section === 'elements' && shownElementsTab !== 'selected' && shownElementsTab !== 'stickers' && <AddPanel section={shownElementsTab} />}

        {section === 'print' && printTab === 'preflight' && <PreflightPanel />}
        {section === 'print' && printTab === 'setup' && <div className="stack"><PrintSettings /></div>}
        {section === 'print' && printTab === 'versions' && <VersionHistory />}
      </div>
      <LayersDock />
    </aside>
  );
}

type ColourScope = 'photo' | 'page' | 'book';

/**
 * Photo › Colour. Like the rest of the Photo section it works on the selected photo(s); the page
 * and the whole book are a choice you make, never what you get by surprise.
 */
function ColourPanel() {
  const doc = useEditor((s) => s.doc)!;
  const index = useEditor((s) => s.currentSpread);
  const assets = useEditor((s) => s.assetMap);
  const sel = useEditor((s) => s.selection);
  const multi = useEditor((s) => s.multi);
  const poster = doc.settings.product === 'poster';
  const surface = index === COVER_INDEX ? doc.cover : doc.spreads[index];
  const chosen = sel ? (multi.length ? multi : [sel.elementId]) : [];
  const els = sel ? (findSurface(doc, sel.spreadId)?.surface.elements ?? []).filter((e) => chosen.includes(e.id)) : [];
  // Only a selection that is all photos; an empty frame has no colours to change.
  const photos = els.length && els.every((e) => e.type === 'image' && e.assetId) ? els.filter((e): e is ImageElement => e.type === 'image') : [];
  const key = photos.map((e) => e.id).join('|');
  const [picked, setPicked] = useState<{ key: string; scope: ColourScope } | null>(null);
  const wide: ColourScope = poster || !surface ? 'book' : 'page';
  // Selecting a photo always starts with that photo.
  const scope: ColourScope = picked?.key === key ? picked.scope : photos.length ? 'photo' : wide;
  const pick = (to: ColourScope) => setPicked({ key, scope: to });

  const one = photos.length === 1 ? photos[0] : undefined;
  const asset = one?.assetId ? assets.get(one.assetId) : undefined;
  const pageName = index === COVER_INDEX ? 'cover' : 'spread';
  const whole = poster ? 'poster' : 'book';
  const says = scope === 'photo'
    ? (one ? `Only this photo changes${asset ? ` — ${asset.fileName}` : ''}.` : `Only the ${photos.length} selected photos change.`)
    : scope === 'page' ? `Every photo on this ${pageName} changes.` : `Every photo in the ${whole} changes.`;
  const alsoOn = scope === 'photo' ? [!poster && !isNeutralGrade(surface?.grade) ? `this ${pageName}` : '', !isNeutralGrade(doc.grade) ? `the whole ${whole}` : ''].filter(Boolean) : [];
  return (
    <div className="stack colour-panel">
      <div className="field">
        <span>Colour for</span>
        <div className="seg seg-wide" role="radiogroup" aria-label="Colour for">
          <button role="radio" aria-checked={scope === 'photo'} className={scope === 'photo' ? 'on' : ''} disabled={!photos.length} title={photos.length ? undefined : 'Select a photo first'} onClick={() => pick('photo')}>{photos.length > 1 ? `${photos.length} photos` : 'This photo'}</button>
          {!poster && <button role="radio" aria-checked={scope === 'page'} className={scope === 'page' ? 'on' : ''} disabled={!surface} onClick={() => pick('page')}>This {pageName}{!isNeutralGrade(surface?.grade) ? ' ●' : ''}</button>}
          <button role="radio" aria-checked={scope === 'book'} className={scope === 'book' ? 'on' : ''} onClick={() => pick('book')}>Whole {whole}{!isNeutralGrade(doc.grade) ? ' ●' : ''}</button>
        </div>
      </div>
      {/* Stays in view, so "before" is at hand whichever slider you're on. */}
      <div className="colour-bar">
        <p className="colour-scope small" role="status">{says}</p>
        <CompareButton scope={scope} />
      </div>
      {scope === 'photo' && photos.length > 0 && sel && <PhotoAdjustControls key={key} photos={photos} spreadId={sel.spreadId} />}
      {scope === 'page' && surface && <GradeControls key={surface.id} surfaceId={surface.id} />}
      {scope === 'book' && <GradeControls key="book" />}
      {alsoOn.length > 0 && (
        <p className="muted small">
          The colour set for {alsoOn.join(' and ')} shows on this photo too. <button className="link small" onClick={() => pick(alsoOn[0].startsWith('this') ? 'page' : 'book')}>Change that</button>
        </p>
      )}
    </div>
  );
}

const LAYERS_KEY = 'photobook:layersHeight';

/** Layers under the panel; drag the divider to give either more room. */
function LayersDock() {
  const [height, setHeight] = useState(() => {
    try {
      return Number(localStorage.getItem(LAYERS_KEY)) || 180;
    } catch {
      return 180;
    }
  });
  const ref = useRef<HTMLDivElement>(null);
  const onDown = (e: React.PointerEvent) => {
    const panel = ref.current?.parentElement;
    if (!panel) return;
    e.preventDefault();
    const startY = e.clientY;
    const startH = height;
    const max = panel.clientHeight - 160;
    let next = startH;
    const move = (ev: PointerEvent) => {
      next = Math.max(44, Math.min(max, startH + startY - ev.clientY));
      setHeight(next);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      try {
        localStorage.setItem(LAYERS_KEY, String(Math.round(next)));
      } catch {
        // storage unavailable
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  return (
    <div className="layers-dock" ref={ref} style={{ height }}>
      <div className="dock-divider" role="separator" aria-orientation="horizontal" aria-label="Resize layers" title="Drag to resize" onPointerDown={onDown} onDoubleClick={() => setHeight(height > 60 ? 44 : 180)}>
        <span />
      </div>
      <LayersPanel docked />
    </div>
  );
}

// ---- number field that commits on blur / Enter --------------------------------------------

/**
 * Number field. With `apply`, changes show on the page as you type or step (arrow keys, spinner)
 * and become one undo step when you leave the field; otherwise `onCommit` runs on blur / Enter.
 */
export function NumField({ label, value, onCommit, apply, undoLabel, step = 0.5, min, max, suffix }: {
  label: string; value: number; onCommit?: (v: number) => void; apply?: (d: BookDocument, v: number) => BookDocument; undoLabel?: string;
  step?: number; min?: number; max?: number; suffix?: string;
}) {
  const [text, setText] = useState(fmt(value));
  const editing = useRef(false);
  useEffect(() => {
    if (!editing.current) setText(fmt(value));
  }, [value]);
  const clampV = (v: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v));
  const commit = () => {
    editing.current = false;
    if (apply) {
      useEditor.getState().endGesture(undoLabel ?? label);
      return setText(fmt(value));
    }
    const v = Number(text);
    if (!Number.isFinite(v) || text.trim() === '') return setText(fmt(value));
    const clamped = clampV(v);
    if (Math.abs(clamped - value) > 1e-6) onCommit?.(clamped);
    else setText(fmt(value));
  };
  return (
    <label className="field">
      <span>{label}</span>
      <div className="field-input">
        <input
          type="number" value={text} step={step} min={min} max={max}
          onChange={(e) => {
            setText(e.target.value);
            const v = Number(e.target.value);
            if (apply && e.target.value.trim() !== '' && Number.isFinite(v)) {
              editing.current = true;
              useEditor.getState().gesture((d) => apply(d, clampV(v)));
            }
          }}
          onBlur={commit}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
        />
        {suffix && <em>{suffix}</em>}
      </div>
    </label>
  );
}

const fmt = (v: number) => String(Math.round(v * 100) / 100);

// ---- element ---------------------------------------------------------------------------------

/** The selected item's controls. Photos and text show one binder tab at a time; shapes and calendars fit on one sheet. */
function ElementPanel({ photoTab = 'photo', textTab = 'text' }: { photoTab?: Exclude<PhotoTab, 'colour'>; textTab?: 'text' | 'effects' | 'position' }) {
  const doc = useEditor((s) => s.doc)!;
  const sel = useEditor((s) => s.selection)!;
  const el = useEditor(selectedElement)!;
  const assets = useEditor((s) => s.assetMap);
  const cropId = useEditor((s) => s.cropElementId);
  const poster = doc.settings.product === 'poster';
  const levelling = useEditor((s) => s.levelling);
  const { run, select, setCrop, setSwapSource } = useEditor.getState();
  const upd = (label: string, patch: Partial<ImageElement> | Partial<TextElement>) => run(label, (d) => updateElement(d, sel.spreadId, el.id, patch));
  const showPosition = el.type === 'image' ? photoTab === 'position' : el.type === 'text' ? textTab === 'position' : true;

  return (
    <div className="stack">
      <div className="row between">
        <strong>{el.type === 'shape' && el.outline ? `Map · ${el.outline.name}` : ({ image: 'Photo frame', text: 'Text', shape: 'Shape', calendar: 'Calendar' } as const)[el.type]}</strong>
        <div className="row">
          <button className={`icon-btn ${el.locked ? 'on' : ''}`} title={el.locked ? 'Unlock (L)' : 'Lock (L)'} onClick={() => toggleLock(sel, el)}>
            <Icon name={el.locked ? 'lock' : 'unlock'} />
          </button>
          <button className="icon-btn" title="Duplicate (⌘D)" onClick={() => duplicate(sel)}>
            <Icon name="copy" />
          </button>
          <button className="icon-btn danger" title="Delete (⌫)" disabled={el.locked} onClick={() => remove(sel, el)}>
            <Icon name="trash" />
          </button>
        </div>
      </div>

      {el.type === 'image' && photoTab === 'cutout' && (
        <>
          <div className="section-title">Cut by hand</div>
          <div className="btn-grid">
            {(['keep', 'erase', 'circle'] as const).map((mode) => (
              <button key={mode} className="btn btn-small" disabled={!el.assetId || el.locked} onClick={() => useEditor.getState().setCanvasTool({ kind: 'cut', surfaceId: sel.spreadId, elementId: el.id, mode })}
                title={{ keep: 'Draw around the part to keep — e.g. along a mountain ridge', erase: 'Draw around parts to remove', circle: 'Drag out circles to remove' }[mode]}>
                <Icon name={mode === 'keep' ? 'crop' : mode === 'erase' ? 'x' : 'shape'} /> {{ keep: 'Keep an outline', erase: 'Erase', circle: 'Circle eraser' }[mode]}
              </button>
            ))}
            {el.mask?.kind === 'cut' && <button className="btn btn-small" onClick={() => upd('Undo cut-out', { mask: undefined } as Partial<ImageElement>)}>Clear cut</button>}
          </div>
          <p className="muted small">Cut a photo along any line so it overlaps the next one naturally — the cut moves and resizes with the frame.</p>
          <div className="section-title">Shapes</div>
          <PhotoShapeControls el={el} spreadId={sel.spreadId} />
        </>
      )}
      {el.type === 'image' && photoTab === 'effects' && <PhotoEffects photos={[el]} spreadId={sel.spreadId} />}
      {el.type === 'image' && photoTab === 'photo' && (() => {
        const asset = el.assetId ? assets.get(el.assetId) : undefined;
        const dpi = asset ? Math.round(effectiveDpi(el, asset)) : 0;
        const dpiClass = dpi >= doc.settings.minDpiWarning ? 'ok' : dpi >= doc.settings.minDpiError ? 'warn' : 'error';
        return (
          <>
            {asset ? (
              <div className="photo-info">
                <img src={thumbUrl(asset.id)} alt="" />
                <div>
                  <div className="ellipsis" title={asset.fileName}>{asset.fileName}</div>
                  <div className="muted small">{asset.widthPx} × {asset.heightPx}px</div>
                  <div className={`dpi dpi-${dpiClass}`}>{dpi} DPI at print size</div>
                </div>
              </div>
            ) : (
              <p className="muted">Empty frame — drag a photo from the library onto it.</p>
            )}
            {poster && (
              <div className="pin-box">
                <div className="btn-grid">
                  <button className={`btn btn-small ${el.pinned ? 'btn-on' : ''}`} onClick={() => togglePin(sel, el)} title="Keep this photo exactly where it is — position, size and crop. Arrange and Shuffle fill in around it. (P)">
                    <Icon name="pin" /> {el.pinned ? 'Pinned' : 'Pin in place'}
                  </button>
                  <button className={`btn btn-small ${el.keepCrop && !el.pinned ? 'btn-on' : ''}`} disabled={el.pinned || !asset} onClick={() => toggleKeepCrop(sel, el)} title="Arrange may move this photo, but keeps its crop, zoom, fit and border — and always keeps it on the sheet">
                    <Icon name="crop" /> {el.keepCrop && !el.pinned ? 'Crop kept' : 'Keep crop'}
                  </button>
                  <button className={`btn btn-small ${el.keepRotation && !el.pinned ? 'btn-on' : ''}`} disabled={el.pinned || !asset} onClick={() => toggleKeepRotation(sel, el)} title="Arrange may move this photo, but keeps its tilt — and always keeps it on the sheet">
                    <Icon name="rotate" /> {el.keepRotation && !el.pinned ? 'Rotation kept' : 'Keep rotation'}
                  </button>
                </div>
                {asset && (
                  <button className="btn btn-small" disabled={el.locked} title="Take this photo out of the collage and put it behind everything, filling the sheet" onClick={() => {
                    if (run('Use as background', (d) => useAsBackground(d, sel.spreadId, el.id, asset))) select(null);
                  }}>
                    <Icon name="image" /> Use as sheet background
                  </button>
                )}
                <p className="muted small">
                  {el.pinned || el.locked
                    ? 'Arrange and Shuffle leave this photo exactly as it is and fill in around it.'
                    : el.keepCrop || el.keepRotation
                      ? `Arrange can move this photo, but keeps its ${[el.keepCrop && 'crop', el.keepRotation && 'rotation'].filter(Boolean).join(' and ')} and keeps it on the sheet.`
                      : 'Arrange and Shuffle lay this photo out again. Pin it to keep your changes.'}
                </p>
              </div>
            )}
            <div className="seg">
              <button className={el.fit === 'cover' ? 'on' : ''} onClick={() => upd('Fill frame', { fit: 'cover' })}>Fill</button>
              <button className={el.fit === 'contain' ? 'on' : ''} onClick={() => upd('Fit whole photo', { fit: 'contain' })}>Fit</button>
            </div>
            <label className="field">
              <span>Zoom</span>
              <input
                type="range" min={1} max={4} step={0.01} value={el.crop.zoom}
                onChange={(e) => useEditor.getState().gesture((d) => updateElement(d, sel.spreadId, el.id, { crop: { ...el.crop, zoom: Number(e.target.value) } }))}
                onPointerUp={() => useEditor.getState().endGesture('Zoom photo')}
                onKeyUp={() => useEditor.getState().endGesture('Zoom photo')}
              />
            </label>
            <div className="btn-grid">
              <button className={`btn btn-small ${cropId === el.id ? 'btn-on' : ''}`} disabled={!asset || el.locked} onClick={() => setCrop(cropId === el.id ? null : el.id)}>
                <Icon name="crop" /> {cropId === el.id ? 'Done' : 'Adjust crop'}
              </button>
              <button className="btn btn-small" disabled={!asset || el.locked} onClick={() => upd('Reset crop', { crop: mirrorCrop(defaultCrop(asset), el), tiltDeg: undefined })}>Reset crop</button>
              <button className="btn btn-small" disabled={!asset || el.locked} onClick={() => asset && run('Fit frame to photo', (d) => fitFrameToPhoto(d, sel.spreadId, el.id, asset))}>
                <Icon name="fit" /> Frame to photo
              </button>
              <button className="btn btn-small" disabled={!asset || el.locked} onClick={() => setSwapSource(sel)} title="Then click another photo, on any spread">
                <Icon name="swap" /> Swap with…
              </button>
              <button className="btn btn-small" disabled={!asset || el.locked} onClick={() => run('Remove photo', (d) => setFramePhoto(d, sel.spreadId, el.id, null))}>
                Empty frame
              </button>
            </div>
            <div className="section-title">Rotate and level</div>
            <label className="slider">
              <span>Level</span>
              <input type="range" min={-MAX_TILT} max={MAX_TILT} step={0.1} value={el.tiltDeg ?? 0} aria-label="Level the photo" disabled={!asset || el.locked} title="Straighten a tilted horizon. Double-click for 0°"
                onChange={(e) => useEditor.getState().gesture((d) => editPhotos(d, sel.spreadId, [el.id], (x) => tiltImage(x, Number(e.target.value))))}
                onPointerUp={() => useEditor.getState().endGesture('Level photo')} onKeyUp={() => useEditor.getState().endGesture('Level photo')}
                onDoubleClick={() => upd('Level photo', { tiltDeg: undefined })} />
              <output className={el.tiltDeg ? 'set' : ''}>{(el.tiltDeg ?? 0).toFixed(1)}°</output>
            </label>
            <div className="btn-grid">
              <button className={`btn btn-small ${levelling && cropId === el.id ? 'btn-on' : ''}`} disabled={!asset || el.locked} onClick={() => levelPhoto(sel, el)} title="Draw a line along the horizon (or up the side of a building) and the photo turns to match"><Icon name="horizon" /> Draw the horizon</button>
              <button className="btn btn-small" disabled={!asset || el.locked || !el.tiltDeg} onClick={() => upd('Level photo', { tiltDeg: undefined })}><Icon name="undo" /> Back to 0°</button>
              <button className="btn btn-small" disabled={!asset || el.locked} onClick={() => turnPhoto(sel, -1)} title="Turn the photo a quarter left, inside its frame"><Icon name="rotate-left" /> Turn left</button>
              <button className="btn btn-small" disabled={!asset || el.locked} onClick={() => turnPhoto(sel, 1)} title="Turn the photo a quarter right, inside its frame"><Icon name="rotate" /> Turn right</button>
              <button className={`btn btn-small ${el.flipX ? 'btn-on' : ''}`} aria-pressed={!!el.flipX} disabled={!asset || el.locked} onClick={() => flip(sel, 'x')} title="Mirror the photo left to right"><Icon name="flip-h" /> Mirror</button>
              <button className={`btn btn-small ${el.flipY ? 'btn-on' : ''}`} aria-pressed={!!el.flipY} disabled={!asset || el.locked} onClick={() => flip(sel, 'y')} title="Flip the photo top to bottom"><Icon name="flip-v" /> Upside down</button>
            </div>
            <p className="muted small">These turn the photo inside its frame. To tilt the frame itself, drag just outside one of its corners.</p>
            <div className="section-title">Fill</div>
            <div className="btn-grid">
              <button className="btn btn-small" disabled={el.locked} onClick={() => snapToFit(sel, el)} title="Snap the photo to the area it’s closest to filling"><Icon name="magnet" /> Snap to fit</button>
              {fillAreas(doc, findSurface(doc, sel.spreadId)?.index ?? 0).map((a) => (
                <button key={a.id} className="btn btn-small" disabled={el.locked} onClick={() => fillTo(sel, a.id, a.label)}>{a.label}</button>
              ))}
            </div>
            <div className="section-title">Use it elsewhere</div>
            <SaveEdited el={el} disabled={!asset || asset.missing} />
            {(photoEdited(el) || el.mask) && <button className="link small" disabled={el.locked} title="Undoes its colour, flips, turns, levelling, cut-out, soft edges and shadow; the frame stays where it is" onClick={() => run('Back to the original photo', (d) => editPhotos(d, sel.spreadId, [el.id], (x) => ({ ...plainPhoto(x), mask: undefined })))}>Back to the original photo</button>}
          </>
        );
      })()}

      {el.type === 'text' && textTab !== 'position' && <TextControls el={el} spreadId={sel.spreadId} part={textTab} />}
      {el.type === 'shape' && <ShapeControls el={el} spreadId={sel.spreadId} />}
      {el.type === 'calendar' && <CalendarControls el={el} spreadId={sel.spreadId} />}

      {showPosition && (
        <>
      <div className="section-title">Align to page</div>
      <AlignTools spreadId={sel.spreadId} ids={[el.id]} />

      <div className="section-title">Position</div>
      <div className="field-row">
        <NumField label="X" value={el.xMm} suffix="mm" apply={(d, v) => updateElement(d, sel.spreadId, el.id, { xMm: v })} undoLabel="Move" />
        <NumField label="Y" value={el.yMm} suffix="mm" apply={(d, v) => updateElement(d, sel.spreadId, el.id, { yMm: v })} undoLabel="Move" />
      </div>
      <div className="field-row">
        <NumField label="W" value={el.widthMm} min={2} suffix="mm" apply={(d, v) => updateElement(d, sel.spreadId, el.id, { widthMm: v })} undoLabel="Resize" />
        <NumField label="H" value={el.heightMm} min={2} suffix="mm" apply={(d, v) => updateElement(d, sel.spreadId, el.id, { heightMm: v })} undoLabel="Resize" />
      </div>
      <RotationField spreadId={sel.spreadId} el={el} />
      <div className="field-row">
        <div className="field">
          <span>Arrange</span>
          <div className="row">
            <button className="icon-btn" title="Bring to front" onClick={() => run('Bring to front', (d) => reorderElement(d, sel.spreadId, el.id, 'front'))}><Icon name="front" /></button>
            <button className="icon-btn" title="Send to back" onClick={() => run('Send to back', (d) => reorderElement(d, sel.spreadId, el.id, 'back'))}><Icon name="down" /></button>
          </div>
        </div>
      </div>
      <p className="muted small">Double-click a photo to crop, or text to edit. Arrow keys nudge 0.5 mm (Shift: 5 mm). Hold Alt while dragging to turn off snapping.</p>
        </>
      )}
    </div>
  );
}

/** Effects for several photos at once. */
function SelectedPhotosEffects() {
  const doc = useEditor((s) => s.doc)!;
  const sel = useEditor((s) => s.selection)!;
  const multi = useEditor((s) => s.multi);
  const photos = (findSurface(doc, sel.spreadId)?.surface.elements ?? []).filter((e): e is ImageElement => e.type === 'image' && multi.includes(e.id));
  return photos.length ? <PhotoEffects photos={photos} spreadId={sel.spreadId} /> : null;
}

/** Save the photo as it looks here (cropped, cut out, flipped, coloured), for any project. */
function SaveEdited({ el, disabled }: { el: ImageElement; disabled: boolean }) {
  const [busy, setBusy] = useState(false);
  return (
    <>
      <div className="btn-grid">
        <button className="btn btn-small" disabled={disabled || busy} onClick={async () => {
          setBusy(true);
          await useEditor.getState().saveEdited(el);
          setBusy(false);
        }}>
          <Icon name="save" /> {busy ? 'Saving…' : 'Save edited photo'}
        </button>
      </div>
      <p className="muted small">Keeps the photo with this crop, level, cut-out, flip, colour and soft edges as a new photo, under Saved edits in every project’s library.</p>
    </>
  );
}

/** Rotation: a dial-like slider, quarter turns, straighten, and the exact angle. */
function RotationField({ spreadId, el }: { spreadId: string; el: { id: string; rotationDeg: number; locked: boolean } }) {
  const { run, gesture, endGesture } = useEditor.getState();
  const norm = (deg: number) => ((((deg % 360) + 540) % 360) - 180);
  const turn = (by: number) => run(by ? 'Rotate' : 'Straighten', (d) => updateElement(d, spreadId, el.id, { rotationDeg: by ? norm(el.rotationDeg + by) : 0 }));
  return (
    <div className="field rotation-field">
      <span>Rotation — {Math.round(el.rotationDeg * 10) / 10}°</span>
      <div className="row">
        <input type="range" min={-180} max={180} step={1} value={el.rotationDeg} aria-label="Rotation" disabled={el.locked}
          onChange={(e) => gesture((d) => updateElement(d, spreadId, el.id, { rotationDeg: Number(e.target.value) }))}
          onPointerUp={() => endGesture('Rotate')} onKeyUp={() => endGesture('Rotate')} onDoubleClick={() => turn(0)} />
        <button className="icon-btn" title="Turn left 90°" disabled={el.locked} onClick={() => turn(-90)}><Icon name="rotate-left" /></button>
        <button className="icon-btn" title="Turn right 90°" disabled={el.locked} onClick={() => turn(90)}><Icon name="rotate" /></button>
        <button className="icon-btn" title="Straighten" disabled={el.locked || !el.rotationDeg} onClick={() => turn(0)}>0°</button>
      </div>
      <p className="muted small">Or drag just outside any corner of the selection.</p>
    </div>
  );
}

// ---- text ------------------------------------------------------------------------------------

const SIZE_STEPS = [6, 7, 8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 42, 48, 56, 64, 72, 84, 96, 120, 144, 180, 220, 300];

function TextControls({ el, spreadId, part }: { el: TextElement; spreadId: string; part: 'text' | 'effects' }) {
  const doc = useEditor((s) => s.doc)!;
  const { run } = useEditor.getState();
  const upd = (label: string, patch: Partial<TextElement>) => run(label, (d) => updateElement(d, spreadId, el.id, patch));
  /** Hand edits to a text box's typography make it custom (it stops following its style). */
  const custom = (label: string, patch: Partial<TextElement>) => upd(label, { ...patch, styleLinked: false });
  const live = (patch: (v: number) => Partial<TextElement>) => (d: BookDocument, v: number) => updateElement(d, spreadId, el.id, { ...patch(v), styleLinked: false });
  /** A bigger size grows the box so the text still fits (it never shrinks a box you sized). */
  const sized = (sizePt: number): Partial<TextElement> => ({
    fontSizePt: sizePt,
    heightMm: Math.max(el.heightMm, estimateTextHeightMm(el.text, el.widthMm, sizePt, el.lineHeight, el.letterSpacingEm ?? 0, el.paddingMm ?? 0)),
  });
  const stepSize = (dir: 1 | -1) => {
    const cur = el.fontSizePt;
    const next = dir > 0 ? SIZE_STEPS.find((x) => x > cur + 0.01) ?? cur * 1.2 : [...SIZE_STEPS].reverse().find((x) => x < cur - 0.01) ?? Math.max(4, cur / 1.2);
    custom('Font size', sized(next));
  };
  const def = fontFamily(el.fontFamily);
  const bold = isBold(el.fontWeight);

  if (part === 'effects') return <TextEffectsPart el={el} spreadId={spreadId} />;
  return (
    <>
      {el.placeholder && (
        <div className="placeholder-note">
          <span>Suggested words. They don’t print until you change them.</span>
          <button className="link small" onClick={() => upd('Keep these words', { text: el.text })}>Keep these</button>
        </div>
      )}
      <textarea
        className="text-input" value={el.text} rows={3}
        onChange={(e) => useEditor.getState().gesture((d) => updateElement(d, spreadId, el.id, { text: e.target.value }))}
        onBlur={() => useEditor.getState().endGesture('Edit text')}
        onKeyDown={(e) => e.stopPropagation()}
      />

      <div className="field">
        <span>Quick styles</span>
        <div className="quick-styles">
          {TEXT_QUICK_STYLES.map((q) => (
            <button key={q.id} className="quick-style" title={q.name} onClick={() => run(`Quick style: ${q.name}`, (d) => applyQuickStyle(d, spreadId, el.id, q.id))}>
              <span
                style={{
                  fontFamily: `'${q.family}'`, fontWeight: q.weight, fontStyle: q.italic ? 'italic' : undefined,
                  textTransform: q.uppercase ? 'uppercase' : undefined, letterSpacing: q.letterSpacingEm ? `${Math.min(q.letterSpacingEm, 0.15)}em` : undefined,
                  fontSize: q.sizePt >= 30 ? 17 : q.sizePt >= 20 ? 15 : 11,
                  ...(q.background ? { background: q.background.tone === 'text' ? doc.style.textColor : doc.style.background, color: q.background.tone === 'text' ? doc.style.background : doc.style.textColor, padding: '1px 5px' } : {}),
                }}
              >
                {q.name}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <span>Style</span>
        <select value={el.role} onChange={(e) => run(`Style: ${roleLabel(e.target.value as TextRole)}`, (d) => setTextRole(d, spreadId, el.id, e.target.value as TextRole))}>
          {TEXT_ROLES.map((r) => <option key={r.role} value={r.role}>{r.label}</option>)}
        </select>
      </div>
      {el.styleLinked !== false ? (
        <p className="muted small style-status">Follows the {roleLabel(el.role)} style — change it everywhere in Text › Type.</p>
      ) : (
        <div className="style-status custom">
          <span className="small">Custom look</span>
          <div className="row">
            <button className="link small" onClick={() => run('Reset to style', (d) => resetTextToStyle(d, spreadId, el.id))}>Reset to {roleLabel(el.role)}</button>
            <button className="link small" onClick={() => run(`Update ${roleLabel(el.role)} style`, (d) => saveTextAsRoleStyle(d, spreadId, el.id))}>Use for all {roleLabel(el.role).toLowerCase().replace(/y$/, 'ie')}s</button>
          </div>
        </div>
      )}
      <div className="field">
        <span>Font</span>
        <FontPicker value={el.fontFamily} onChange={(family) => custom('Font', { fontFamily: family, fontWeight: nearestWeight(family, el.fontWeight) })} />
      </div>
      <div className="type-toolbar">
        <button className={`tt-btn ${bold ? 'on' : ''}`} title="Bold" aria-pressed={bold} onClick={() => custom(bold ? 'Not bold' : 'Bold', { fontWeight: bold ? nearestWeight(el.fontFamily, 400) : boldWeight(el.fontFamily) })} style={{ fontWeight: 800 }}>B</button>
        <button className={`tt-btn ${el.italic ? 'on' : ''}`} title={def.italic ? 'Italic' : `${def.family} has no italic`} aria-pressed={!!el.italic} disabled={!def.italic && !el.italic} onClick={() => custom(el.italic ? 'Not italic' : 'Italic', { italic: !el.italic })} style={{ fontStyle: 'italic', fontFamily: 'Georgia, serif' }}>I</button>
        <button className={`tt-btn ${el.uppercase ? 'on' : ''}`} title="All capitals" aria-pressed={el.uppercase} onClick={() => custom('Case', { uppercase: !el.uppercase })}>AA</button>
        <select className="tt-weight" value={el.fontWeight} onChange={(e) => custom('Font weight', { fontWeight: Number(e.target.value) })} title="Weight">
          {def.weights.map((w) => <option key={w} value={w}>{weightName(w)}</option>)}
        </select>
      </div>
      <div className="size-row">
        <button className="icon-btn" title="Smaller" onClick={() => stepSize(-1)} style={{ fontSize: 11 }}>A−</button>
        <NumField label="Size" value={el.fontSizePt} min={4} max={400} suffix="pt" apply={live(sized)} undoLabel="Font size" />
        <button className="icon-btn" title="Larger" onClick={() => stepSize(1)} style={{ fontSize: 14 }}>A+</button>
      </div>
      <input
        type="range" aria-label="Font size" min={0} max={SIZE_STEPS.length - 1} step={1}
        value={SIZE_STEPS.reduce((bi, x, i) => (Math.abs(x - el.fontSizePt) < Math.abs(SIZE_STEPS[bi] - el.fontSizePt) ? i : bi), 0)}
        onChange={(e) => useEditor.getState().gesture((d) => updateElement(d, spreadId, el.id, { ...sized(SIZE_STEPS[Number(e.target.value)]), styleLinked: false }))}
        onPointerUp={() => useEditor.getState().endGesture('Font size')}
        onKeyUp={() => useEditor.getState().endGesture('Font size')}
      />
      <div className="field-row">
        <NumField label="Letter spacing" value={Math.round((el.letterSpacingEm ?? 0) * 100)} min={-10} max={60} step={1} suffix="%" apply={live((v) => ({ letterSpacingEm: v / 100 }))} undoLabel="Letter spacing" />
        <NumField label="Line height" value={el.lineHeight} step={0.05} min={0.8} max={3} apply={live((v) => ({ lineHeight: v }))} undoLabel="Line height" />
      </div>
      <TextFill el={el} spreadId={spreadId} />
      <div className="field">
        <span>Align</span>
        <div className="seg">
          {(['left', 'center', 'right'] as const).map((a) => (
            <button key={a} className={el.align === a ? 'on' : ''} aria-pressed={el.align === a} title={{ left: 'Left', center: 'Centre', right: 'Right' }[a]} aria-label={{ left: 'Left', center: 'Centre', right: 'Right' }[a]} onClick={() => upd('Align text', { align: a })}><Icon name={`align-${a}`} size={15} /></button>
          ))}
        </div>
      </div>
      <TextDirection el={el} spreadId={spreadId} />

    </>
  );
}

/**
 * Which way the text runs: across, letters stacked down the page, or turned sideways (reading up or
 * down). Stacking resizes the box around its centre to fit a column of letters.
 */
function TextDirection({ el, spreadId }: { el: TextElement; spreadId: string }) {
  const { run } = useEditor.getState();
  const rot = Math.round(el.rotationDeg);
  const current = el.vertical ? 'stacked' : rot === -90 ? 'up' : rot === 90 ? 'down' : rot === 0 ? 'across' : null;
  const set = (dir: 'across' | 'stacked' | 'up' | 'down') => run(`Text: ${dir}`, (d) => {
    const vertical = dir === 'stacked';
    const size = vertical !== !!el.vertical ? textBoxForDirection(el, vertical) : { widthMm: el.widthMm, heightMm: el.heightMm };
    const cx = el.xMm + el.widthMm / 2;
    const cy = el.yMm + el.heightMm / 2;
    return updateElement(d, spreadId, el.id, {
      vertical: vertical || undefined, arch: vertical ? undefined : el.arch,
      rotationDeg: dir === 'up' ? -90 : dir === 'down' ? 90 : 0,
      ...size, xMm: cx - size.widthMm / 2, yMm: cy - size.heightMm / 2,
    });
  });
  return (
    <div className="field">
      <span>Direction</span>
      <div className="seg seg-wide text-direction">
        <button className={current === 'across' ? 'on' : ''} onClick={() => set('across')} title="Left to right">Across</button>
        <button className={current === 'stacked' ? 'on' : ''} onClick={() => set('stacked')} title="Letters stacked top to bottom">Stacked</button>
        <button className={current === 'up' ? 'on' : ''} onClick={() => set('up')} title="Turned sideways, reading upwards">Up ↑</button>
        <button className={current === 'down' ? 'on' : ''} onClick={() => set('down')} title="Turned sideways, reading downwards">Down ↓</button>
      </div>
    </div>
  );
}

/** Text panel → Effects: background fill, curve, outline, shadow. */
function TextEffectsPart({ el, spreadId }: { el: TextElement; spreadId: string }) {
  const doc = useEditor((s) => s.doc)!;
  const { run } = useEditor.getState();
  const upd = (label: string, patch: Partial<TextElement>) => run(label, (d) => updateElement(d, spreadId, el.id, patch));
  const hasBg = !!el.backgroundColor;
  return (
    <>
      <OpacitySlider spreadId={spreadId} ids={[el.id]} value={el.opacity ?? 1} label="Opacity (whole box)" />
      <div className="section-title">Background</div>
      <div className="field-row">
        <div className="field">
          <span>Fill</span>
          <div className="seg">
            <button className={!hasBg ? 'on' : ''} onClick={() => upd('No text background', { backgroundColor: undefined, paddingMm: 0 })}>None</button>
            <button className={hasBg ? 'on' : ''} onClick={() => !hasBg && upd('Text background', { backgroundColor: el.color === doc.style.background ? doc.style.textColor : doc.style.background, backgroundOpacity: 0.8, paddingMm: Math.round(el.fontSizePt * MM_PER_PT * 0.35 * 10) / 10 })}>Colour</button>
          </div>
        </div>
        {hasBg && (
          <label className="field">
            <span>Colour</span>
            <ColorInput value={el.backgroundColor!} label="Text background" apply={(d, c) => updateElement(d, spreadId, el.id, { backgroundColor: c })} />
          </label>
        )}
      </div>
      {hasBg && (
        <>
          <label className="field">
            <span>Opacity — {Math.round((el.backgroundOpacity ?? 1) * 100)}%</span>
            <input
              type="range" min={0.05} max={1} step={0.01} value={el.backgroundOpacity ?? 1}
              onChange={(e) => useEditor.getState().gesture((d) => updateElement(d, spreadId, el.id, { backgroundOpacity: Number(e.target.value) }))}
              onPointerUp={() => useEditor.getState().endGesture('Background opacity')}
              onKeyUp={() => useEditor.getState().endGesture('Background opacity')}
            />
          </label>
          <div className="field-row">
            <NumField label="Padding" value={el.paddingMm ?? 0} min={0} max={50} step={0.5} suffix="mm" apply={(d, v) => updateElement(d, spreadId, el.id, { paddingMm: v })} undoLabel="Text padding" />
            <NumField label="Corners" value={el.backgroundRadiusMm ?? 0} min={0} max={100} step={0.5} suffix="mm" apply={(d, v) => updateElement(d, spreadId, el.id, { backgroundRadiusMm: v })} undoLabel="Background corners" />
          </div>
        </>
      )}

      <div className="section-title">Letters</div>
      <TextEffects el={el} spreadId={spreadId} />
    </>
  );
}

// ---- spread ----------------------------------------------------------------------------------

function SpreadPanel() {
  const doc = useEditor((s) => s.doc)!;
  const i = useEditor((s) => s.currentSpread);
  const assets = useEditor((s) => s.assetMap);
  const { run, goToSpread } = useEditor.getState();
  const spread = doc.spreads[i];
  const n = doc.spreads.length;
  const inner = i > 0 && i < n - 1;
  const [seed, setSeed] = useState(1);
  const imagesOn = (side: 'left' | 'right') =>
    spread.elements.filter((e) => e.type === 'image' && (side === 'left' ? e.xMm + e.widthMm / 2 < doc.settings.trimWidthMm : e.xMm + e.widthMm / 2 >= doc.settings.trimWidthMm)).length;

  return (
    <div className="stack">
      <div className="row between">
        <strong>Spread · {spreadPagesLabel(i, n)}</strong>
        <button className={`btn btn-small ${spread.locked ? 'btn-on' : ''}`} onClick={() => run(spread.locked ? 'Unlock spread' : 'Lock spread', (d) => setSpreadLocked(d, spread.id, !spread.locked))} title="Locked spreads are kept exactly as they are when you regenerate">
          <Icon name={spread.locked ? 'lock' : 'unlock'} /> {spread.locked ? 'Locked' : 'Lock'}
        </button>
      </div>
      {spread.locked && <p className="muted small">This spread is locked. Regenerating the book keeps it exactly as it is.</p>}
      <TextPageNotice spreadId={spread.id} />

      <div className="btn-grid">
        <button className="btn btn-small" disabled={spread.locked} onClick={() => {
          const next = seed + 1;
          setSeed(next);
          run('Shuffle layout', (d) => shuffleSpreadLayout(d, i, assets, Date.now() % 100000 + next));
        }}>
          <Icon name="shuffle" /> Shuffle layout
        </button>
        <button className="btn btn-small" onClick={() => {
          if (run('Insert spread', (d) => insertSpreadAfter(d, i))) goToSpread(Math.min(i + 1, n - 1));
        }}>
          <Icon name="plus" /> Insert spread after
        </button>
        <button className="btn btn-small" disabled={!inner} onClick={() => run('Duplicate spread', (d) => duplicateSpread(d, i)) && goToSpread(i + 1)}>
          <Icon name="copy" /> Duplicate
        </button>
        <button className="btn btn-small danger" disabled={!inner || spread.locked} onClick={() => run('Delete spread', (d) => removeSpread(d, i)) && goToSpread(Math.min(i, n - 2))}>
          <Icon name="trash" /> Delete spread
        </button>
      </div>

      <p className="muted small">Add words in the <strong>Text</strong> section; shapes, calendars, maps and ready-made pages (contents, quotes…) are in <strong>Elements</strong>.</p>

      <label className="field">
        <span>Chapter</span>
        <select
          value={spread.chapterId ?? ''}
          onChange={(e) => {
            if (e.target.value === '__new') {
              const title = window.prompt('Chapter title');
              if (!title) return;
              run('Add chapter', (d) => {
                const r = addChapter(d, title);
                return setSpreadChapter(r.doc, spread.id, r.newId);
              });
            } else run('Set chapter', (d) => setSpreadChapter(d, spread.id, e.target.value || undefined));
          }}
        >
          <option value="">None</option>
          {doc.chapters.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          <option value="__new">New chapter…</option>
        </select>
      </label>

      <label className="field">
        <span>Background</span>
        <div className="row">
          <ColorInput value={spread.background ?? doc.style.background} label="Spread background" apply={(d, c) => setSurfaceBackground(d, spread.id, c)} />
          {spread.background && <button className="link" onClick={() => run('Reset background', (d) => setSurfaceBackground(d, spread.id, undefined))}>Use book colour</button>}
        </div>
      </label>
      <div className="field">
        <span>Pattern</span>
        <PatternField surfaceId={spread.id} />
      </div>

      {!spread.locked && (
        <>
          {n > 2 && inner && (
            <>
              <div className="section-title">Whole spread</div>
              <TemplatePicker scope="spread" current={spread.layout?.spread} onPick={(id) => run(`Layout: ${templateName(id)}`, (d) => applyTemplate(d, i, 'spread', id, assets))} />
            </>
          )}
          {(['left', 'right'] as const).filter((side) => isPrintable(i, side, n)).map((side) => (
            <div key={side}>
              <div className="section-title">{side === 'left' ? 'Left' : 'Right'} page layout · <span className="muted">{templateName(spread.layout?.[side])}</span></div>
              <TemplatePicker
                scope="page" imageCount={imagesOn(side)} current={spread.layout?.[side]}
                onPick={(id) => run(`Layout: ${templateName(id)}`, (d) => applyTemplate(d, i, side, id, assets))}
                onMosaic={imagesOn(side) >= 2 ? () => run('Layout: Mosaic', (d) => applyMosaicLayout(d, i, side, assets, Date.now() % 1000)) : undefined}
              />
            </div>
          ))}
          <p className="muted small">Highlighted layouts fit the number of photos already on the page. Extra photos go back to the library; extra frames start empty.</p>
        </>
      )}
    </div>
  );
}

export type { ImageElement };
