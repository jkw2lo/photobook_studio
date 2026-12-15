import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { guidesOn, pageGuideLines, removeGuide, shareGuide, COVER_INDEX, type BookDocument, type Guide, type Rect, type SurfaceGeometry } from '../../core';
import { useEditor } from '../store';
import { UNIT_MM, inUnit, useView, type RulerUnit } from '../viewPrefs';
import { Icon } from './Icon';

// Rulers along the top and left of the canvas, and the guide lines dragged out of them. 0 is the
// top-left corner of the page (its trim), like the X and Y in the Position tab.

export const RULER_PX = 20;

/** A guide being dragged: new (no id) or an existing one. `mm` null = off the page (let go to delete). */
export interface GuideDrag {
  axis: 'x' | 'y';
  id?: string;
  everywhere?: boolean;
  mm: number | null;
}

/** Gaps between numbered marks, and how many small marks between them. */
const STEPS: Record<RulerUnit, [number, number][]> = {
  mm: [[5, 5], [10, 10], [20, 4], [50, 5], [100, 10], [200, 4]],
  cm: [[0.5, 5], [1, 10], [2, 4], [5, 5], [10, 10], [20, 4]],
  in: [[0.25, 4], [0.5, 4], [1, 8], [2, 8], [4, 4], [8, 8]],
};

function ticks(unit: RulerUnit, scale: number, fromPx: number, toPx: number) {
  const k = UNIT_MM[unit] * scale;
  const [step, parts] = STEPS[unit].find(([s]) => s * k >= 46) ?? STEPS[unit][STEPS[unit].length - 1];
  const small = step / parts;
  const out: { px: number; label?: string; mid: boolean }[] = [];
  for (let i = Math.floor(fromPx / (small * k)); i * small * k <= toPx; i++) {
    const major = i % parts === 0;
    out.push({ px: i * small * k, mid: !major && parts % 2 === 0 && i % (parts / 2) === 0, label: major ? String(Math.round(i * small * 100) / 100) : undefined });
  }
  return out;
}

export function Rulers({ wrapRef, scrollRef, pageRef, pad, bleed, scale, span, onStart }: {
  wrapRef: RefObject<HTMLDivElement | null>;
  scrollRef: RefObject<HTMLDivElement | null>;
  /** The pointer overlay; the page's trim starts `pad` px + `bleed` mm inside it. */
  pageRef: RefObject<HTMLDivElement | null>;
  pad: number;
  bleed: number;
  scale: number;
  /** What's selected, shaded on both rulers. */
  span: Rect | null;
  onStart: (axis: 'x' | 'y', e: React.PointerEvent) => void;
}) {
  const unit = useView((s) => s.unit);
  const [box, setBox] = useState({ x: 0, y: 0, w: 0, h: 0 });
  const markX = useRef<HTMLDivElement>(null);
  const markY = useRef<HTMLDivElement>(null);
  const measure = () => {
    const wrap = wrapRef.current?.getBoundingClientRect();
    const page = pageRef.current?.getBoundingClientRect();
    if (!wrap || !page) return;
    const next = { x: page.left - wrap.left + pad + bleed * scale, y: page.top - wrap.top + pad + bleed * scale, w: wrap.width, h: wrap.height };
    setBox((b) => (Math.abs(b.x - next.x) + Math.abs(b.y - next.y) + Math.abs(b.w - next.w) + Math.abs(b.h - next.h) < 0.5 ? b : next));
  };
  const latest = useRef(measure);
  latest.current = measure;
  // The page moves with zoom, window size and scrolling.
  useLayoutEffect(measure);
  useEffect(() => {
    const el = scrollRef.current;
    const wrap = wrapRef.current;
    if (!el || !wrap) return;
    const onScroll = () => latest.current();
    const onMove = (e: PointerEvent) => {
      const r = wrap.getBoundingClientRect();
      if (markX.current) markX.current.style.transform = `translateX(${e.clientX - r.left}px)`;
      if (markY.current) markY.current.style.transform = `translateY(${e.clientY - r.top}px)`;
    };
    const ro = new ResizeObserver(onScroll);
    ro.observe(el);
    el.addEventListener('scroll', onScroll, { passive: true });
    wrap.addEventListener('pointermove', onMove);
    return () => {
      ro.disconnect();
      el.removeEventListener('scroll', onScroll);
      wrap.removeEventListener('pointermove', onMove);
    };
  }, [scrollRef, wrapRef]);

  const units: RulerUnit[] = ['mm', 'cm', 'in'];
  return (
    <>
      <div className="ruler ruler-x" onPointerDown={(e) => onStart('y', e)} title="Drag down for a guide">
        <svg width={box.w} height={RULER_PX} aria-hidden>
          {span && <rect className="ruler-span" x={box.x + span.x * scale} y={0} width={Math.max(1, span.w * scale)} height={RULER_PX} />}
          {ticks(unit, scale, RULER_PX - box.x, box.w - box.x).map((t) => (
            <g key={t.px} transform={`translate(${Math.round(box.x + t.px) + 0.5} 0)`}>
              <line y1={t.label ? 0 : t.mid ? 11 : 14} y2={RULER_PX} />
              {t.label && <text x={3} y={10}>{t.label}</text>}
            </g>
          ))}
        </svg>
        <div className="ruler-mark" ref={markX} />
      </div>
      <div className="ruler ruler-y" onPointerDown={(e) => onStart('x', e)} title="Drag right for a guide">
        <svg width={RULER_PX} height={box.h} aria-hidden>
          {span && <rect className="ruler-span" x={0} y={box.y + span.y * scale} width={RULER_PX} height={Math.max(1, span.h * scale)} />}
          {ticks(unit, scale, RULER_PX - box.y, box.h - box.y).map((t) => (
            <g key={t.px} transform={`translate(0 ${Math.round(box.y + t.px) + 0.5})`}>
              <line x1={t.label ? 0 : t.mid ? 11 : 14} x2={RULER_PX} />
              {t.label && <text transform="translate(10 -3) rotate(-90)" textAnchor="start" x={0} y={0}>{t.label}</text>}
            </g>
          ))}
        </svg>
        <div className="ruler-mark" ref={markY} />
      </div>
      <button className="ruler-corner" title="Change units" aria-label={`Ruler units: ${unit}`} onClick={() => useView.getState().set({ unit: units[(units.indexOf(unit) + 1) % 3] })}>{unit}</button>
    </>
  );
}

/** Page guides and the user's own guide lines, drawn over a surface. */
export function GuideLines({ doc, index, surfaceId, g, scale, pad, drag, live, onGrab }: {
  doc: BookDocument;
  index: number;
  surfaceId: string;
  g: SurfaceGeometry;
  scale: number;
  pad: number;
  drag: GuideDrag | null;
  /** Guides can be grabbed (no other tool is using the pointer). */
  live: boolean;
  onGrab: (guide: Guide & { everywhere: boolean }, e: React.PointerEvent) => void;
}) {
  const spec = useView((s) => s.pageGuides);
  const locked = useView((s) => s.lockGuides);
  const unit = useView((s) => s.unit);
  const [menu, setMenu] = useState<{ guide: Guide & { everywhere: boolean }; x: number; y: number } | null>(null);
  const b = g.bleed;
  const at = (mm: number) => (mm + b) * scale;
  const owner = (gd: { everywhere: boolean }) => (gd.everywhere ? null : surfaceId);
  const own = guidesOn(doc, index);
  return (
    <>
      <div className="page-guides">
        {pageGuideLines(doc, g, spec).map((l, i) => (
          <div key={i} className={`page-guide page-guide-${l.axis} ${spec.kind === 'grid' ? 'faint' : ''}`} style={l.axis === 'x' ? { left: at(l.at), top: at(l.from), height: (l.to - l.from) * scale } : { top: at(l.at), left: at(l.from), width: (l.to - l.from) * scale }} />
        ))}
      </div>
      {own.map((gd) => {
        const dragging = drag?.id === gd.id;
        const mm = dragging ? drag!.mm : gd.mm;
        if (mm === null) return null;
        return (
          <div
            key={gd.id}
            className={`my-guide my-guide-${gd.axis} ${gd.everywhere ? 'everywhere' : ''} ${live && !locked ? 'live' : ''}`}
            style={gd.axis === 'x' ? { left: at(mm), top: -pad, bottom: -pad } : { top: at(mm), left: -pad, right: -pad }}
            title={locked ? undefined : `${inUnit(gd.mm, unit)} — drag to move, double-click to remove`}
            onPointerDown={(e) => {
              if (e.button === 0) onGrab(gd, e);
            }}
            onDoubleClick={() => useEditor.getState().run('Remove guide', (d) => removeGuide(d, owner(gd), gd.id))}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setMenu({ guide: gd, x: e.clientX, y: e.clientY });
            }}
          >
            {dragging && <span className="guide-mm">{inUnit(mm, unit)}</span>}
          </div>
        );
      })}
      {drag && !drag.id && drag.mm !== null && (
        <div className={`my-guide my-guide-${drag.axis}`} style={drag.axis === 'x' ? { left: at(drag.mm), top: -pad, bottom: -pad } : { top: at(drag.mm), left: -pad, right: -pad }}>
          <span className="guide-mm">{inUnit(drag.mm, unit)}</span>
        </div>
      )}
      {menu && (
        <GuideMenu x={menu.x} y={menu.y} onClose={() => setMenu(null)}>
          {index !== COVER_INDEX && doc.spreads.length > 1 && (
            <button className="ctx-item" role="menuitem" onClick={() => useEditor.getState().run(menu.guide.everywhere ? 'Guide on this spread only' : 'Guide on every spread', (d) => shareGuide(d, surfaceId, menu.guide.id, !menu.guide.everywhere))}>
              <Icon name="grid" size={14} /><span>{menu.guide.everywhere ? 'Only on this spread' : 'Show on every spread'}</span>
            </button>
          )}
          <button className="ctx-item danger" role="menuitem" onClick={() => useEditor.getState().run('Remove guide', (d) => removeGuide(d, owner(menu.guide), menu.guide.id))}>
            <Icon name="trash" size={14} /><span>Remove guide</span>
          </button>
        </GuideMenu>
      )}
    </>
  );
}

function GuideMenu({ x, y, onClose, children }: { x: number; y: number; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const close = () => onClose();
    // After the click reaches the menu's own buttons.
    window.addEventListener('click', close);
    window.addEventListener('blur', close);
    window.addEventListener('keydown', close);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('blur', close);
      window.removeEventListener('keydown', close);
    };
  }, [onClose]);
  return <div className="ctx-menu" role="menu" style={{ left: Math.min(x, window.innerWidth - 230), top: Math.min(y, window.innerHeight - 90) }} onPointerDown={(e) => e.stopPropagation()}>{children}</div>;
}
