import { memo, useId, useMemo, type CSSProperties, type ReactNode } from 'react';
import {
  COVER_INDEX, archGeometry, artOf, backgroundFrame, displayText, gradeHex, patternPath, type SurfacePattern, gradeSurfaceColours, pageGrades, textLayers, type TextLayer, elementPlacement, geometryFor, affineSvg, gradeSteps, gradientCss, gradientLine, gradientStops, photoDetail, photoPose, softEdgeMm, vignetteCss, vignetteStops, washCss, washesOf, hexRgb, isNeutralChain, isNeutralGrade, maskPath, pageNumberRect,
  roleStyle, shapePath, type BookSettings, type BookStyle, type ColorGrade, type Element, type Gradient, type ImageElement, type PhotoAsset,
  type ShapeElement, type Spread, type TextElement, type CalendarElement, calendarLayout, calendarMark, mapPath, MM_PER_PT,
} from '../../core';
import { photoUrl } from '../api';

// Renders a spread or the cover at a given scale (px per mm). Used by the editor canvas (the
// interactive layer is drawn on top by Canvas) and by filmstrip/overview thumbnails.
// Props are deliberately narrow and identity-stable (settings, style, the surface itself), so a
// drag on one spread re-renders only that spread — not every thumbnail in the book.

interface Props {
  settings: BookSettings;
  style: BookStyle;
  spreadCount: number;
  index: number;
  surface: Spread;
  scale: number;
  assets: Map<string, PhotoAsset>;
  thumbSize?: 's' | 'm';
  /** Overlay drawn inside the surface's coordinate box (guides, handles). */
  children?: ReactNode;
  hiddenElementId?: string | null;
  /** Colour grade for the photos (the document's). */
  grade?: ColorGrade;
  /** Editing canvas only: explain, on the unprinted inside covers, why they are there. Never printed. */
  coverNotes?: boolean;
}

export const SpreadView = memo(function SpreadView({ settings, style, spreadCount, index, surface, scale, assets, thumbSize = 'm', children, hiddenElementId, grade, coverNotes }: Props) {
  const uid = useId().replace(/:/g, '');
  const filterId = `grade${uid}`;
  const bgFilterId = `bggrade${uid}`;
  // The page's own grade, then the document's. Photos take both; grades for the whole page also
  // recolour the background (colour and photo), text and shapes.
  const chain = [surface.grade, grade];
  const graded = !isNeutralChain(chain);
  const whole = useMemo(() => pageGrades([surface.grade, grade]), [surface.grade, grade]);
  const shown = useMemo(() => (whole.length ? gradeSurfaceColours(surface, style.background, whole) : surface), [surface, style.background, whole]);
  const g = useMemo(() => geometryFor(settings, spreadCount, index), [settings, spreadCount, index]);
  const b = g.bleed;
  const bg = shown.background ?? style.background;
  const px = (mm: number) => mm * scale;
  // Covers and posters are one continuous sheet; spreads are two pages (with inside covers).
  const isCover = index === COVER_INDEX || g.kind === 'poster';
  const bgFrame = backgroundFrame(surface, g);
  return (
    <div className="spread" style={{ width: px(g.width + 2 * b), height: px(g.height + 2 * b), background: isCover ? bg : undefined }}>
      {graded && (
        <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden>
          <GradeFilter id={filterId} chain={chain} scale={scale} />
        </svg>
      )}
      {whole.length > 0 && (
        <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden>
          <GradeFilter id={bgFilterId} chain={whole} scale={scale} />
        </svg>
      )}
      {!isCover &&
        g.panels.map((p, i) => (
          <div
            key={p.id}
            className={`page ${p.printable ? '' : 'page-cover'}`}
            style={{
              left: px(i === 0 ? 0 : p.x + b),
              width: px(p.w + b),
              top: 0,
              height: px(g.height + 2 * b),
              background: p.printable ? bg : undefined,
            }}
          >
            {coverNotes && !p.printable && px(p.w) >= 150 && <InsideCoverNote front={index === 0} />}
          </div>
        ))}
      {/* The background photo is part of the page: only whole-page grades change it. */}
      {bgFrame && <ElementView el={bgFrame} scale={scale} offset={b} asset={assets.get(bgFrame.assetId!)} thumbSize={thumbSize} filter={whole.length ? `url(#${bgFilterId})` : undefined} grade={whole[1]} surfaceGrade={whole[0]} />}
      {shown.pattern && <PatternLayer pattern={shown.pattern} w={g.width + 2 * b} h={g.height + 2 * b} bleed={b} scale={scale} />}
      {shown.elements.map((el) =>
        el.id === hiddenElementId ? null : (
          <ElementView key={el.id} el={el} scale={scale} offset={b} asset={el.type === 'image' && el.assetId ? assets.get(el.assetId) : undefined} thumbSize={thumbSize} filter={graded ? `url(#${filterId})` : undefined} grade={grade} surfaceGrade={surface.grade} />
        ),
      )}
      {!isCover && settings.pageNumbers &&
        g.panels.map((p) => {
          const num = Number(p.label.replace('Page ', ''));
          if (!p.printable || !num || num === 1) return null;
          const r = pageNumberRect(p.id as 'left' | 'right', settings);
          return (
            <div
              key={p.id}
              className="page-number"
              style={{
                left: px(r.x + b), top: px(r.y + b), width: px(r.w), height: px(r.h),
                fontSize: px(8 * MM_PER_PT), textAlign: p.id === 'left' ? 'left' : 'right',
                color: gradeHex(style.textColor, whole), fontFamily: `'${roleStyle(style, 'caption').family}'`,
              }}
            >
              {num}
            </div>
          );
        })}
      {children}
    </div>
  );
});

/**
 * Why a page is unprinted: a bound book opens on page 1 as a right-hand page, facing the inside of
 * the front cover, and ends on a left-hand page facing the inside of the back cover. Printers don't
 * print the inside covers (in a hardcover they are glued down), so nothing designed there would appear.
 */
function InsideCoverNote({ front }: { front: boolean }) {
  return (
    <div className="inside-cover-note" role="note">
      <strong>{front ? 'Inside front cover' : 'Inside back cover'} · not printed</strong>
      {front ? (
        <>
          <p>In a bound book, page 1 is always a right-hand page. This side is the inside of the cover, which printers leave blank. In a hardcover the printer adds endpapers here: one half is glued to the board, the other is a loose blank leaf before your page 1.</p>
          <p>Page 1 itself is printed and turns like any page. To open on a two-page spread, design it across pages 2–3 and keep page 1 simple: the title on its own, a single photo, or left blank.</p>
        </>
      ) : (
        <p>The last page is always a left-hand page. This side is the inside of the back cover, which printers leave blank.</p>
      )}
    </div>
  );
}

export const ElementView = memo(function ElementView({ el, scale, offset, asset, thumbSize, filter, grade, surfaceGrade }: { el: Element; scale: number; offset: number; asset?: PhotoAsset; thumbSize: 's' | 'm'; filter?: string; grade?: ColorGrade; surfaceGrade?: ColorGrade }) {
  const style: CSSProperties = {
    left: (el.xMm + offset) * scale,
    top: (el.yMm + offset) * scale,
    width: el.widthMm * scale,
    height: el.heightMm * scale,
    transform: el.rotationDeg ? `rotate(${el.rotationDeg}deg)` : undefined,
  };
  if (el.type === 'image') return <ImageView el={el} scale={scale} style={style} asset={asset} thumbSize={thumbSize} filter={filter} grade={grade} surfaceGrade={surfaceGrade} />;
  if (el.type === 'shape') return <ShapeView el={el} scale={scale} style={style} />;
  if (el.type === 'calendar') return <CalendarView el={el} scale={scale} style={style} />;
  return <TextView el={el} scale={scale} style={style} />;
});

/** A calendar: same layout as the PDF (core/calendar), drawn in SVG. */
function CalendarView({ el, scale, style }: { el: CalendarElement; scale: number; style: CSSProperties }) {
  const lay = calendarLayout(el);
  const k = scale;
  return (
    <div className="el el-calendar" style={{ ...style, opacity: el.opacity }}>
      <svg width={el.widthMm * k} height={el.heightMm * k} style={{ overflow: 'visible', display: 'block' }} fontFamily={`'${el.fontFamily}'`} fontWeight={el.fontWeight}>
        {lay.cells.map((c, i) => {
          const cx = (c.x + c.w / 2) * k;
          const cy = (c.y + c.h / 2) * k;
          const size = (c.kind === 'title' ? lay.titleMm : c.kind === 'weekday' ? lay.weekdayMm : lay.dayMm) * k;
          const mark = c.marked ? calendarMark(el.markStyle, c, lay.dayMm) : null;
          const markOn = !!mark?.knockout;
          return (
            <g key={i} opacity={c.faint ? 0.32 : c.kind === 'weekday' ? 0.6 : 1}>
              {mark && (
                <path
                  d={mapPath(mark.d, (x, y) => [x * k, y * k])} opacity={mark.opacity}
                  fill={mark.fill ? el.accent : 'none'} stroke={mark.fill ? undefined : el.accent} strokeWidth={mark.strokeMm ? mark.strokeMm * k : undefined} strokeLinecap="round"
                />
              )}
              <text x={cx} y={cy + size * 0.35} fontSize={c.text.length > 3 && c.kind === 'day' ? size * 0.72 : size} textAnchor="middle" fill={markOn ? '#ffffff' : el.color}>{c.text}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/**
 * A grade as an SVG filter: its colour steps, then how crisp or soft it is. The exporters take the
 * same steps over the pixels (server/photo.ts).
 */
export function GradeFilter({ id, chain, scale }: { id: string; chain: (ColorGrade | undefined)[]; scale: number }) {
  const steps = gradeSteps(chain);
  const detail = photoDetail(chain);
  return (
    <filter id={id} colorInterpolationFilters="sRGB">
      {/* A filter with nothing in it hides the picture: a grade may only draw over the photo. */}
      {!steps.length && <feOffset result="g" />}
      {steps.map((st, i) => (st.kind === 'matrix' ? <feColorMatrix key={i} type="matrix" values={affineSvg(st)} result="g" /> : (
        <feComponentTransfer key={i} result="g">
          <feFuncR type="table" tableValues={st.values.join(' ')} />
          <feFuncG type="table" tableValues={st.values.join(' ')} />
          <feFuncB type="table" tableValues={st.values.join(' ')} />
        </feComponentTransfer>
      )))}
      {detail && 'blurMm' in detail && (
        <>
          <feGaussianBlur in="g" stdDeviation={detail.blurMm * scale} result="b" />
          {/* Over the sharp picture, so the photo's own edges don't fade out. */}
          <feMerge><feMergeNode in="g" /><feMergeNode in="b" /></feMerge>
        </>
      )}
      {detail && 'amount' in detail && (
        <>
          <feGaussianBlur in="g" stdDeviation={detail.radiusMm * scale} result="b" />
          <feComposite in="g" in2="b" operator="arithmetic" k1={0} k2={1 + detail.amount} k3={-detail.amount} k4={0} />
        </>
      )}
    </filter>
  );
}

type Pose = ReturnType<typeof photoPose>;

/** CSS for a photo placed by `pose`, inside something whose top-left is at `from` (box-local mm). */
export function poseCss(pose: Pose, scale: number, from = { x: 0, y: 0 }): CSSProperties {
  const turned = pose.rotateDeg ? `rotate(${pose.rotateDeg}deg)` : '';
  const mirrored = pose.scaleX < 0 || pose.scaleY < 0 ? `scale(${pose.scaleX}, ${pose.scaleY})` : '';
  return {
    left: (pose.cx - pose.w / 2 - from.x) * scale,
    top: (pose.cy - pose.h / 2 - from.y) * scale,
    width: pose.w * scale,
    height: pose.h * scale,
    transform: [turned, mirrored].filter(Boolean).join(' ') || undefined,
  };
}

/** Edges that fade away over `px` pixels. */
function softEdgeCss(px: number): CSSProperties {
  const ramp = (dir: string) => `linear-gradient(to ${dir}, transparent, #000 ${px}px, #000 calc(100% - ${px}px), transparent)`;
  const mask = `${ramp('right')}, ${ramp('bottom')}`;
  return { maskImage: mask, maskComposite: 'intersect', WebkitMaskImage: mask, WebkitMaskComposite: 'source-in' } as CSSProperties;
}

/**
 * Colour drawn over a photo (a gradient, a vignette), across what shows of it (`dest`). When the
 * photo doesn't cover that — it's see-through, or shown whole at an angle — it's cut to the photo.
 */
function PhotoOverlay({ css, opacity, blend, cut, pose, dest, scale }: { css: string; opacity: number; blend?: string; cut: { src: string | null } | null; pose: Pose; dest: { x: number; y: number; w: number; h: number }; scale: number }) {
  const mixBlendMode = blend as CSSProperties['mixBlendMode'];
  if (!cut) return <div className="el-wash" aria-hidden style={{ inset: 0, background: css, opacity, mixBlendMode }} />;
  // A window placed exactly as the photo is, with the gradient put back upright inside it.
  const c = { x: dest.x + dest.w / 2 - pose.cx, y: dest.y + dest.h / 2 - pose.cy };
  const r = (-pose.rotateDeg * Math.PI) / 180;
  const x = (c.x * Math.cos(r) - c.y * Math.sin(r)) * pose.scaleX;
  const y = (c.x * Math.sin(r) + c.y * Math.cos(r)) * pose.scaleY;
  const mask = cut.src ? `url("${cut.src}")` : undefined;
  return (
    <div className="el-wash" aria-hidden style={{ ...poseCss(pose, scale, dest), overflow: 'hidden', opacity, mixBlendMode, ...(mask ? { maskImage: mask, maskSize: '100% 100%', WebkitMaskImage: mask, WebkitMaskSize: '100% 100%' } : {}) }}>
      <div style={{
        position: 'absolute', left: (pose.w / 2 + x - dest.w / 2) * scale, top: (pose.h / 2 + y - dest.h / 2) * scale, width: dest.w * scale, height: dest.h * scale,
        transform: `scale(${pose.scaleX}, ${pose.scaleY}) rotate(${-pose.rotateDeg}deg)`, background: css,
      }} />
    </div>
  );
}

function ImageView({ el, scale, style, asset, thumbSize, filter, grade, surfaceGrade }: { el: ImageElement; scale: number; style: CSSProperties; asset?: PhotoAsset; thumbSize: 's' | 'm'; filter?: string; grade?: ColorGrade; surfaceGrade?: ColorGrade }) {
  // A photo with its own adjustments gets its own filter: its adjustment, then the document's grade.
  const ownId = `adj${useId().replace(/:/g, '')}`;
  const own = !isNeutralGrade(el.adjust);
  if (own) filter = `url(#${ownId})`;
  // A photo cut to a shape or to text: clip the frame to that outline (borders don't apply).
  const clip = el.mask ? maskPath(el.mask, el.widthMm * scale, el.heightMm * scale) : null;
  const border = clip ? 0 : el.borderMm;
  const clipPath = clip ? `path(${clip.evenOdd ? 'evenodd, ' : ''}'${clip.d}')` : undefined;
  const sh = el.photoShadow && el.photoShadow.opacity > 0 && (border > 0 || (el.assetId && asset)) ? el.photoShadow : undefined;
  const look: CSSProperties = {
    background: border > 0 ? el.borderColor : undefined,
    opacity: el.opacity,
    filter: sh ? `drop-shadow(${sh.dxMm * scale}px ${sh.dyMm * scale}px ${(sh.blurMm * scale) / 2}px ${hexToRgba(sh.color, sh.opacity)})` : undefined,
  };
  // The shadow falls outside the frame, so the frame can't clip; its photo area still does. A
  // cut-out's clip would cut its own shadow off, so that goes on the photo area instead.
  const frameStyle: CSSProperties = sh ? { ...style, ...look, overflow: 'visible' } : { ...style, ...look, clipPath };
  const print = border > 0 && !sh ? 'el-print' : '';
  if (!el.assetId || !asset) {
    return (
      <div className={`el el-image el-empty ${print}`} style={frameStyle}>
        {el.assetId && !asset ? <span>Photo not in library</span> : <span>Drop a photo here</span>}
      </div>
    );
  }
  const { box, placement, visible } = elementPlacement(clip ? { ...el, borderMm: 0 } : el, asset);
  const pose = photoPose(box, placement, el);
  // What shows of it (all of the box, unless the photo is shown whole).
  const dest = visible?.dest ?? { x: 0, y: 0, w: box.w, h: box.h };
  const soft = softEdgeMm(el, dest) * scale;
  const chain = [el.adjust, surfaceGrade, grade];
  const washes = washesOf(chain);
  const corners = vignetteStops(chain);
  const src = photoUrl(asset.id, thumbSize, artOf(chain));
  const cutout = !!asset.analysis?.transparent;
  const cut = cutout ? { src } : el.fit === 'contain' && el.tiltDeg ? { src: null } : null;
  const photo = (
    <div className="el-image-inner" style={{ left: (box.x + dest.x) * scale, top: (box.y + dest.y) * scale, width: dest.w * scale, height: dest.h * scale, ...(soft ? softEdgeCss(soft) : {}) }}>
      <img src={src} alt={asset.fileName} draggable={false} decoding="async" loading={thumbSize === 's' ? 'lazy' : 'eager'} style={{ ...poseCss(pose, scale, dest), filter }} />
      {washes.map((w, i) => <PhotoOverlay key={i} css={washCss(w)} opacity={w.opacity} blend={w.blend} cut={cut} pose={pose} dest={dest} scale={scale} />)}
      {corners && <PhotoOverlay css={vignetteCss(corners)} opacity={1} cut={cut} pose={pose} dest={dest} scale={scale} />}
    </div>
  );
  return (
    <div className={`el el-image ${print}`} style={frameStyle}>
      {own && (
        <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden>
          <GradeFilter id={ownId} chain={chain} scale={scale} />
        </svg>
      )}
      {sh && clipPath ? <div style={{ position: 'absolute', inset: 0, clipPath }}>{photo}</div> : photo}
      {asset.missing && <div className="el-badge el-badge-error">Missing original</div>}
    </div>
  );
}

/** A background pattern across the whole surface (bleed included), from the same path the PDF draws. */
const PatternLayer = memo(function PatternLayer({ pattern, w, h, bleed, scale }: { pattern: SurfacePattern; w: number; h: number; bleed: number; scale: number }) {
  const uid = `pg${useId().replace(/:/g, '')}`;
  const d = useMemo(() => patternPath(pattern, { x: -bleed, y: -bleed, w, h }), [pattern, w, h, bleed]);
  return (
    <svg className="pattern-layer" width={w * scale} height={h * scale} aria-hidden>
      <g transform={`scale(${scale})`} opacity={pattern.opacity}>
        {pattern.gradient && <defs><GradientDef id={uid} gradient={pattern.gradient} w={w} h={h} /></defs>}
        <path d={d} fill={pattern.gradient ? `url(#${uid})` : pattern.color} />
      </g>
    </svg>
  );
});

/** An SVG gradient across a w × h box, as CSS and the PDF draw it. */
export function GradientDef({ id, gradient, w, h }: { id: string; gradient: Gradient; w: number; h: number }) {
  const stops = gradientStops(gradient).map((s) => <stop key={s.at} offset={s.at} stopColor={s.color} />);
  if (gradient.radial) {
    return <radialGradient id={id} gradientUnits="userSpaceOnUse" cx={0} cy={0} r={1} gradientTransform={`translate(${w / 2} ${h / 2}) scale(${w * Math.SQRT1_2} ${h * Math.SQRT1_2})`}>{stops}</radialGradient>;
  }
  const l = gradientLine(gradient.angleDeg, w, h);
  return (
    <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2}>
      {stops}
    </linearGradient>
  );
}

function ShapeView({ el, scale, style }: { el: ShapeElement; scale: number; style: CSSProperties }) {
  const gid = `sg${useId().replace(/:/g, '')}`;
  const w = el.widthMm * scale;
  const h = el.heightMm * scale;
  const layers = textLayers(el);
  if (!el.shape && !el.outline && !el.gradient && !el.strokeWidthMm && el.fill !== 'none' && !layers.length) return <div className="el el-shape" style={{ ...style, background: el.fill, opacity: el.opacity }} />;
  const path = shapePath(el, w, h);
  return (
    <div className="el el-shape" style={{ ...style, opacity: el.opacity }}>
      <svg width={w} height={h} style={{ overflow: 'visible', display: 'block' }}>
        {el.gradient && <defs><GradientDef id={gid} gradient={el.gradient} w={w} h={h} /></defs>}
        {/* Sticker effects behind the shape: glow, shadow, 3D depth, die-cut outline (as the PDF). */}
        {layers.map((l, i) => (
          <path key={i} d={path.d} fillRule={path.evenOdd ? 'evenodd' : 'nonzero'} transform={l.dxMm || l.dyMm ? `translate(${l.dxMm * scale} ${l.dyMm * scale})` : undefined}
            fill={l.color} fillOpacity={l.opacity} stroke={l.strokeMm ? l.color : undefined} strokeWidth={l.strokeMm ? l.strokeMm * scale : undefined} strokeOpacity={l.opacity} strokeLinejoin="round"
            style={l.blurMm ? { filter: `blur(${l.blurMm * scale * 0.5}px)` } : undefined} />
        ))}
        <path
          d={path.d} fillRule={path.evenOdd ? 'evenodd' : 'nonzero'} fill={el.gradient ? `url(#${gid})` : el.fill}
          stroke={el.strokeWidthMm ? el.strokeColor ?? '#000000' : undefined} strokeWidth={el.strokeWidthMm ? el.strokeWidthMm * scale : undefined} strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

/** Typography and box styling of a text element, shared by the page view and the inline editor. */
export function textCss(el: TextElement, scale: number): CSSProperties {
  return {
    fontFamily: `'${el.fontFamily}'`,
    fontWeight: el.fontWeight,
    fontStyle: el.italic ? 'italic' : undefined,
    fontSize: el.fontSizePt * MM_PER_PT * scale,
    lineHeight: el.lineHeight,
    letterSpacing: el.letterSpacingEm ? `${el.letterSpacingEm}em` : undefined,
    textTransform: el.uppercase ? 'uppercase' : undefined,
    textAlign: el.align,
    color: el.color,
    background: el.backgroundColor ? hexToRgba(el.backgroundColor, el.backgroundOpacity ?? 1) : undefined,
    borderRadius: el.backgroundColor && el.backgroundRadiusMm ? el.backgroundRadiusMm * scale : undefined,
    padding: el.paddingMm ? el.paddingMm * scale : undefined,
    boxSizing: 'border-box',
  };
}

export function hexToRgba(hex: string, alpha: number): string {
  const [r, g, b] = hexRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Letter effects (gradient fill, outline) for straight text, on an inner span so the box
 * background stays separate. Outlines are drawn under the fill, as in the PDF. */
function letterCss(el: TextElement, scale: number): CSSProperties {
  const css: CSSProperties = { display: 'block' };
  if (el.gradient) {
    // Only as big as the words, so all of the gradient's colours show in them.
    css.width = 'fit-content';
    css.maxWidth = '100%';
    css.marginLeft = el.align === 'left' && !el.vertical ? undefined : 'auto';
    css.marginRight = el.align === 'right' && !el.vertical ? undefined : 'auto';
    css.backgroundImage = gradientCss(el.gradient);
    css.WebkitBackgroundClip = 'text';
    css.backgroundClip = 'text';
    css.color = 'transparent';
  }
  if (el.strokeWidthMm && !el.gradient) {
    css.WebkitTextStroke = `${el.strokeWidthMm * scale}px ${el.strokeColor ?? '#000000'}`;
    css.paintOrder = 'stroke fill';
  }
  return css;
}

/** One effect layer (glow, shadow, extrusion, outer outline) as a copy of the letters behind them. */
function layerCss(layer: TextLayer, scale: number, pad: number): CSSProperties {
  return {
    position: 'absolute', left: pad, top: pad, right: pad, bottom: pad,
    color: layer.color, opacity: layer.opacity,
    transform: layer.dxMm || layer.dyMm ? `translate(${layer.dxMm * scale}px, ${layer.dyMm * scale}px)` : undefined,
    WebkitTextStroke: layer.strokeMm ? `${layer.strokeMm * scale}px ${layer.color}` : undefined,
    paintOrder: 'stroke fill',
    filter: layer.blurMm ? `blur(${layer.blurMm * scale * 0.5}px)` : undefined,
    pointerEvents: 'none',
  };
}

function TextView({ el, scale, style }: { el: TextElement; scale: number; style: CSSProperties }) {
  const css = textCss(el, scale);
  const arch = archGeometry(el.widthMm, el.heightMm, el.arch ?? 0, el.fontSizePt * MM_PER_PT);
  if (arch) return <ArchedText el={el} scale={scale} style={{ ...style, ...css, padding: 0 }} />;
  const text = displayText(el);
  const pad = (el.paddingMm ?? 0) * scale;
  const skew = el.skewDeg ? `skewX(${-el.skewDeg}deg)` : undefined;
  const layers = textLayers(el);
  // Gradient letters are see-through with the gradient behind them, so their outline would show on
  // top of it: draw that as one more copy underneath instead.
  if (el.gradient && el.strokeWidthMm) layers.push({ dxMm: 0, dyMm: 0, color: el.strokeColor ?? '#000000', opacity: 1, strokeMm: el.strokeWidthMm, blurMm: 0 });
  return (
    <div className={`el el-text ${el.placeholder ? 'el-placeholder' : ''}`} style={{ ...style, ...css, textAlign: el.vertical ? 'center' : css.textAlign, opacity: el.opacity }}>
      {layers.map((layer, i) => <span key={i} aria-hidden style={{ ...layerCss(layer, scale, pad), transform: [skew, layerCss(layer, scale, pad).transform].filter(Boolean).join(' ') || undefined }}>{text}</span>)}
      <span style={{ display: 'block', minHeight: '100%', position: 'relative', transform: skew }}><span style={letterCss(el, scale)}>{text}</span></span>
    </div>
  );
}

/** Text on an arc: SVG textPath on the same circle the PDF uses. */
function ArchedText({ el, scale, style }: { el: TextElement; scale: number; style: CSSProperties }) {
  const uid = useId().replace(/:/g, '');
  const w = el.widthMm * scale;
  const h = el.heightMm * scale;
  const arch = archGeometry(w, h, el.arch ?? 0, el.fontSizePt * MM_PER_PT * scale)!;
  const text = displayText({ ...el, vertical: false }).replace(/\n/g, ' ');
  const common = {
    fontFamily: `'${el.fontFamily}'`, fontWeight: el.fontWeight, fontStyle: el.italic ? 'italic' : undefined,
    fontSize: el.fontSizePt * MM_PER_PT * scale, letterSpacing: el.letterSpacingEm ? `${el.letterSpacingEm}em` : undefined,
  };
  const path = <textPath href={`#p${uid}`} startOffset="50%" textAnchor="middle">{text}</textPath>;
  return (
    <div className="el el-text" style={{ ...style, color: undefined, opacity: el.opacity }}>
      <svg width={w} height={h} style={{ overflow: 'visible', display: 'block' }}>
        <defs>
          <path id={`p${uid}`} d={arch.path} />
          {el.gradient && <GradientDef id={`g${uid}`} gradient={el.gradient} w={w} h={h} />}
        </defs>
        {textLayers(el).map((layer, i) => (
          <text key={i} style={{ ...common, filter: layer.blurMm ? `blur(${layer.blurMm * scale * 0.5}px)` : undefined }} fill={layer.color} fillOpacity={layer.opacity} transform={`translate(${layer.dxMm * scale} ${layer.dyMm * scale})`}
            stroke={layer.strokeMm ? layer.color : undefined} strokeWidth={layer.strokeMm ? layer.strokeMm * scale : undefined} strokeOpacity={layer.opacity} strokeLinejoin="round" paintOrder="stroke fill">
            {path}
          </text>
        ))}
        <text style={common} fill={el.gradient ? `url(#g${uid})` : el.color} stroke={el.strokeWidthMm ? el.strokeColor ?? '#000000' : undefined}
          strokeWidth={el.strokeWidthMm ? el.strokeWidthMm * scale : undefined} paintOrder="stroke fill" strokeLinejoin="round">
          {path}
        </text>
      </svg>
    </div>
  );
}
