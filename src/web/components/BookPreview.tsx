import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { COVER_INDEX, coverDims, geometryFor, signatureSpread, spreadPagesLabel, type BookDocument, type PhotoAsset } from '../../core';
import { SpreadView } from './SpreadView';

// Previews of a book that is not (yet) the one being edited: the same renderer as the editor, so
// what they show is exactly what applying it gives.

type Assets = Map<string, PhotoAsset>;

/** One surface (a spread, the cover, a poster) drawn `width` px wide. */
export const Surface = memo(function Surface({ doc, index, width, assets, size = 's' }: { doc: BookDocument; index: number; width: number; assets: Assets; size?: 's' | 'm' }) {
  const n = doc.spreads.length;
  const g = geometryFor(doc.settings, n, index);
  const surface = index === COVER_INDEX ? doc.cover : doc.spreads[index];
  if (!surface) return null;
  return <SpreadView settings={doc.settings} style={doc.style} spreadCount={n} index={index} surface={surface} scale={width / (g.width + 2 * g.bleed)} assets={assets} grade={doc.grade} thumbSize={size} />;
});

/** Only the front cover, `height` px tall. */
export function FrontCover({ doc, height, assets }: { doc: BookDocument; height: number; assets: Assets }) {
  const d = coverDims(doc);
  const g = geometryFor(doc.settings, doc.spreads.length, COVER_INDEX);
  const scale = height / d.panelH;
  if (!doc.cover) return null;
  return (
    <div className="front-cover" style={{ width: d.panelW * scale, height }}>
      <div style={{ position: 'absolute', left: -(d.panelW + d.spine.mm + g.bleed) * scale, top: -g.bleed * scale }}>
        <Surface doc={doc} index={COVER_INDEX} width={(g.width + 2 * g.bleed) * scale} assets={assets} />
      </div>
    </div>
  );
}

/** An inside spread that shows a design off: its signature one, or a decorated one with a few photos. */
function showcase(doc: BookDocument, nth: number): number {
  const own = signatureSpread(doc, nth);
  if (own !== undefined) return own;
  let best = Math.min(1, doc.spreads.length - 1);
  let bestScore = -1;
  for (let i = 1; i < Math.min(8, doc.spreads.length - 1); i++) {
    const s = doc.spreads[i];
    const photos = s.elements.filter((e) => e.type === 'image' && e.assetId).length;
    const score = Math.min(photos, 4) + (s.elements.some((e) => e.decor) ? 4 : 0) + (s.pattern ? 2 : 0);
    if (score > bestScore) [best, bestScore] = [i, score];
  }
  return best;
}

/** Two more spreads, laid out differently from `first` and from each other where the book allows. */
function others(doc: BookDocument, first: number): number[] {
  const key = (i: number) => {
    const l = doc.spreads[i].layout;
    return l?.spread ?? [l?.left, l?.right].sort().join();
  };
  const inside = doc.spreads.map((_, i) => i).slice(1, -1).filter((i) => i !== first && doc.spreads[i].elements.some((e) => e.type === 'image'));
  const seen = new Set([key(first)]);
  const fresh = inside.filter((i) => !seen.has(key(i)) && seen.add(key(i)));
  // A panorama says little about the design, so it comes last.
  const plain = (i: number) => (doc.spreads[i].layout?.spread ? 1 : 0);
  return [...fresh, ...inside.filter((i) => !fresh.includes(i))].sort((a, b) => plain(a) - plain(b)).slice(0, 2);
}

/**
 * The front cover and a spread side by side, filling `width` px; with `more`, two other spreads
 * below. `nth` picks which of its best spreads, so a wall of previews isn't all the same photos.
 */
export function TemplateStrip({ doc, assets, width, more, nth = 0 }: { doc: BookDocument; assets: PhotoAsset[] | Assets; width: number; more?: boolean; nth?: number }) {
  const map = useMemo(() => (assets instanceof Map ? assets : new Map(assets.map((a) => [a.id, a]))), [assets]);
  const index = useMemo(() => showcase(doc, nth), [doc, nth]);
  const below = useMemo(() => (more ? others(doc, index) : []), [doc, index, more]);
  const d = coverDims(doc);
  const g = geometryFor(doc.settings, doc.spreads.length, index);
  const gap = 8;
  // Cover and spread come out the same height.
  const coverRatio = doc.cover ? d.panelW / d.panelH : 0;
  const spreadRatio = (g.width + 2 * g.bleed) / (g.height + 2 * g.bleed);
  const height = (width - (doc.cover ? gap : 0)) / (coverRatio + spreadRatio);
  return (
    <div className="template-strips" style={{ gap }} aria-hidden>
      <div className="template-strip" style={{ height, gap }}>
        <FrontCover doc={doc} height={height} assets={map} />
        <Surface doc={doc} index={index} width={height * spreadRatio} assets={map} />
      </div>
      {below.length > 1 && (
        <div className="template-strip" style={{ gap }}>
          {below.map((i) => <Surface key={i} doc={doc} index={i} width={(width - gap) / 2} assets={map} />)}
        </div>
      )}
    </div>
  );
}

/** Every page of a book, cover first, two spreads across. */
export function BookPages({ doc, assets }: { doc: BookDocument; assets: Assets }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    if (ref.current) ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  const n = doc.spreads.length;
  const gap = 18;
  const cols = width > 620 ? 2 : 1;
  const cell = (width - gap * (cols - 1)) / cols;
  const items = [...(doc.cover ? [COVER_INDEX] : []), ...doc.spreads.map((_, i) => i)];
  return (
    <div ref={ref} className="book-pages" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap }}>
      {cell > 0 && items.map((i) => (
        <div key={i} className="book-pages-item">
          <Surface doc={doc} index={i} width={cell} assets={assets} />
          <span className="muted small">{i === COVER_INDEX ? 'Cover' : spreadPagesLabel(i, n).replace(/^p/, 'P')}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * Work out several previews without freezing the page: one at a time, between frames, in order.
 * Starts again whenever `sig` changes; earlier results stay up until theirs is replaced.
 */
export function usePreviews(sig: string, ids: string[], make: (id: string) => BookDocument | null): Map<string, BookDocument> {
  const [docs, setDocs] = useState<Map<string, BookDocument>>(new Map());
  const makeRef = useRef(make);
  makeRef.current = make;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const queue = [...ids];
    const next = () => {
      const id = queue.shift();
      if (id === undefined) return;
      const doc = makeRef.current(id);
      if (doc) setDocs((m) => new Map(m).set(id, doc));
      timer = setTimeout(next, 0);
    };
    timer = setTimeout(next, 0);
    return () => clearTimeout(timer);
  }, [sig, ids.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  return docs;
}
