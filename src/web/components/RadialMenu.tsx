import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';

// A ring of actions around the pointer. The inner ring is the kinds of edit; pointing at one fans
// its actions out in an outer ring, so any edit is two short moves from where you clicked.

export interface RadialItem {
  id: string;
  label: string;
  icon: string;
  /** Colours drawn in place of the icon. */
  swatch?: string[];
  on?: boolean;
  danger?: boolean;
  disabled?: boolean;
  run?: () => void;
  items?: RadialItem[];
}

const HUB = 32;
const INNER = [36, 100] as const;
const OUTER = [104, 168] as const;
/** From the centre to the edge of everything. */
export const RADIAL_RADIUS = OUTER[1] + 6;
/** Pause before another kind takes over, so moving out to an action can clip a neighbour. */
const SWITCH_MS = 110;

const point = (r: number, deg: number) => [r * Math.cos((deg * Math.PI) / 180), r * Math.sin((deg * Math.PI) / 180)] as const;

/** A slice of a ring between two angles, with a hairline gap either side. */
function slice([r0, r1]: readonly [number, number], a0: number, a1: number): string {
  const gap = (r: number) => (1.1 / r) * (180 / Math.PI);
  const f = (r: number, a: number) => point(r, a).map((v) => v.toFixed(2)).join(' ');
  const big = a1 - a0 > 180 ? 1 : 0;
  return `M${f(r1, a0 + gap(r1))} A${r1} ${r1} 0 ${big} 1 ${f(r1, a1 - gap(r1))} L${f(r0, a1 - gap(r0))} A${r0} ${r0} 0 ${big} 0 ${f(r0, a0 + gap(r0))} Z`;
}

export function RadialMenu({ x, y, items, onClose }: { x: number; y: number; items: RadialItem[]; onClose: () => void }) {
  const [cat, setCat] = useState<number | null>(null);
  const [sub, setSub] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);

  const step = 360 / items.length;
  const centre = (i: number) => -90 + i * step;
  const open = cat === null ? undefined : items[cat];
  const subs = open?.items ?? [];
  const subStep = Math.min(44, 360 / Math.max(1, subs.length));
  const subCentre = (i: number) => (cat === null ? 0 : centre(cat)) + (i - (subs.length - 1) / 2) * subStep;

  const show = (i: number | null) => {
    stop();
    setCat(i);
    setSub(null);
  };
  const point2 = (i: number) => {
    if (i === cat) {
      stop();
      setSub(null);
    } else if (cat === null) show(i);
    else {
      stop();
      timer.current = setTimeout(() => show(i), SWITCH_MS);
    }
  };
  const fire = (item: RadialItem) => {
    if (item.disabled || !item.run) return;
    item.run();
    onClose();
  };

  // Arrow keys: round the ring, out to an action (up) and back (down); Enter picks.
  const state = useRef({ cat, sub, items, subs });
  state.current = { cat, sub, items, subs };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = state.current;
      const round = (i: number | null, by: number, n: number) => (i === null ? (by > 0 ? 0 : n - 1) : (i + by + n) % n);
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        const by = e.key === 'ArrowRight' ? 1 : -1;
        if (s.sub !== null) setSub(round(s.sub, by, s.subs.length));
        else show(round(s.cat, by, s.items.length));
      } else if (e.key === 'ArrowUp' || (e.key === 'Enter' && s.cat !== null && s.sub === null && s.subs.length)) {
        if (s.cat === null) show(0);
        else if (s.sub === null && s.subs.length) setSub(Math.floor((s.subs.length - 1) / 2));
      } else if (e.key === 'ArrowDown') {
        if (s.sub !== null) setSub(null);
        else show(null);
      } else if (e.key === 'Enter') {
        const item = s.sub !== null ? s.subs[s.sub] : s.cat !== null ? s.items[s.cat] : undefined;
        if (!item) return;
        fire(item);
      } else return;
      e.preventDefault();
      e.stopPropagation();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const R = RADIAL_RADIUS;
  const hub = sub !== null ? subs[sub]?.label : open?.label;
  const wedge = (item: RadialItem, ring: readonly [number, number], mid: number, width: number, active: boolean, enter: () => void, click: () => void) => {
    const [lx, ly] = point((ring[0] + ring[1]) / 2 + 1, mid);
    return (
      <g key={item.id} role="menuitem" aria-label={item.label} aria-disabled={item.disabled || undefined} aria-haspopup={item.items ? 'menu' : undefined} aria-expanded={item.items ? active : undefined}
        className={`radial-item ${active ? 'active' : ''} ${item.on ? 'on' : ''} ${item.danger ? 'danger' : ''} ${item.disabled ? 'disabled' : ''}`}
        onPointerEnter={enter} onClick={click}>
        <path d={slice(ring, mid - width / 2, mid + width / 2)} />
        <g transform={`translate(${lx.toFixed(1)} ${ly.toFixed(1)})`} pointerEvents="none">
          {item.swatch
            ? item.swatch.map((c, k) => <rect key={k} x={-12 + (k * 24) / item.swatch!.length} y={-15} width={24 / item.swatch!.length + 0.3} height={13} fill={c} />)
            : <foreignObject x={-9} y={-18} width={18} height={18}><Icon name={item.icon} size={18} /></foreignObject>}
          <text y={12} textAnchor="middle">{item.label}</text>
        </g>
        {item.items && !active && <circle className="radial-more" r={1.6} cx={point(ring[1] - 5, mid)[0]} cy={point(ring[1] - 5, mid)[1]} pointerEvents="none" />}
      </g>
    );
  };

  return (
    <svg className="radial" role="menu" aria-label="Edit photo" width={R * 2} height={R * 2} viewBox={`${-R} ${-R} ${R * 2} ${R * 2}`} style={{ left: x - R, top: y - R }} onContextMenu={(e) => e.preventDefault()}>
      <g className="radial-inner">
        {items.map((item, i) => wedge(item, INNER, centre(i), step, i === cat, () => point2(i), () => (item.items ? show(i) : fire(item))))}
      </g>
      {subs.length > 0 && (
        <g className="radial-outer" key={cat}>
          {subs.map((item, i) => wedge(item, OUTER, subCentre(i), subStep, i === sub, () => { stop(); setSub(i); }, () => fire(item)))}
        </g>
      )}
      <g className="radial-hub" onClick={onClose} onPointerEnter={stop}>
        <circle r={HUB} />
        {hub ? <text textAnchor="middle" y={4}>{hub}</text> : <foreignObject x={-8} y={-8} width={16} height={16} pointerEvents="none"><Icon name="x" size={16} /></foreignObject>}
      </g>
    </svg>
  );
}
