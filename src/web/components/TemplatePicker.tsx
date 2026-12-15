import { fitInside, type LayoutTemplate } from '../../core';

/** A miniature diagram of a layout template (used by the layout chooser and Build your own). */
export function TemplateDiagram({ t, wide }: { t: LayoutTemplate; wide?: boolean }) {
  const W = wide ? 64 : 32;
  const H = 32;
  const m = 3;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
      <rect x="0.5" y="0.5" width={W - 1} height={H - 1} rx="1.5" className="tpl-page" />
      {t.slots.map((s, i) => {
        const inner = s.box === 'bleed' ? 0 : m;
        const slot = { x: inner + s.x * (W - 2 * inner), y: inner + s.y * (H - 2 * inner), w: s.w * (W - 2 * inner), h: s.h * (H - 2 * inner) };
        const { x, y, w, h } = typeof s.fit === 'number' ? fitInside(slot, s.fit, s.anchor) : s.fit === 'photo' ? fitInside(slot, 1.3, s.anchor) : slot;
        const transform = s.rotationDeg ? `rotate(${s.rotationDeg} ${x + w / 2} ${y + h / 2})` : undefined;
        if (s.kind === 'panel') return <rect key={i} x={x} y={y} width={Math.max(0.5, w)} height={Math.max(0.5, h)} className={s.fill === 'outline' ? 'tpl-line' : 'tpl-panel'} />;
        return s.kind === 'image' ? (
          <rect key={i} x={x + 0.6} y={y + 0.6} width={Math.max(1, w - 1.2)} height={Math.max(1, h - 1.2)} className="tpl-img" transform={transform} />
        ) : (
          <rect key={i} x={x + w * 0.2} y={y + h * 0.35} width={w * 0.6} height={Math.max(1, h * 0.3)} className="tpl-text" transform={transform} />
        );
      })}
    </svg>
  );
}
