import { useEffect, useMemo, useState } from 'react';
import { bestOfEach, isPicking, nextPick, pickOf, photoSets, type PhotoAsset, type PhotoPick, type PhotoSet } from '../../core';
import { thumbUrl } from '../api';
import { useEditor } from '../store';
import { Icon } from './Icon';

// Choosing photos before the design questions (core/picks). Similar shots are gathered into sets
// with the best one marked. Two ways through: every photo in a grid (one click keeps, a second
// excludes, a third clears), or one set of look-alikes at a time, from the keyboard if you like.
// Kept photos are what the draft uses; excluded ones stay in the library, under Excluded.

type View = 'grid' | 'sets';
const SIZES = { s: 112, m: 160, l: 230 } as const;

export function PhotoPicker({ what }: { what: string }) {
  const assets = useEditor((s) => s.assets);
  const sets = useMemo(() => photoSets(assets), [assets]);
  const similar = useMemo(() => sets.filter((s) => s.photos.length > 1), [sets]);
  const shown = sets.flatMap((s) => s.photos);
  const picking = isPicking(assets);
  const [way, setWay] = useState<'all' | 'choose'>(picking ? 'choose' : 'all');
  const [view, setView] = useState<View>('grid');
  const [size, setSize] = useState<keyof typeof SIZES>('m');
  const pick = (m: Map<string, PhotoPick>) => void useEditor.getState().setPicks(m);
  const kept = shown.filter((a) => a.kept && !a.excluded).length;
  const excluded = shown.filter((a) => a.excluded).length;
  const undecided = shown.length - kept - excluded;

  const useAll = () => {
    setWay('all');
    // Everything not excluded is a candidate again; what you excluded stays out.
    pick(new Map(shown.filter((a) => a.kept).map((a) => [a.id, 'none' as const])));
  };
  const bestOfSets = () => {
    setWay('choose');
    pick(bestOfEach(sets));
  };

  return (
    <div className="picker">
      <div className="pick-ways" role="radiogroup" aria-label="Which photos to use">
        <button className={`pick-way ${way === 'all' ? 'on' : ''}`} role="radio" aria-checked={way === 'all'} onClick={useAll}>
          <strong>Use them all</strong>
          <span className="muted small">I’ve already chosen these {shown.length - excluded} photos. The {what} uses the best of them.</span>
        </button>
        <button className={`pick-way ${way === 'choose' ? 'on' : ''}`} role="radio" aria-checked={way === 'choose'} onClick={() => setWay('choose')}>
          <strong>Choose them now</strong>
          <span className="muted small">
            {similar.length ? `${similar.length} set${similar.length === 1 ? '' : 's'} of similar shots found, the best of each marked.` : 'Go through them in a grid.'} Keep the ones you want.
          </span>
        </button>
      </div>

      {way === 'choose' && (
        <>
          <div className="pick-bar">
            <div className="seg" role="tablist" aria-label="How to go through them">
              <button role="tab" aria-selected={view === 'grid'} className={view === 'grid' ? 'on' : ''} onClick={() => setView('grid')}><Icon name="grid" size={13} /> All photos</button>
              <button role="tab" aria-selected={view === 'sets'} className={view === 'sets' ? 'on' : ''} disabled={!similar.length} onClick={() => setView('sets')}><Icon name="copy" size={13} /> Similar shots{similar.length ? ` (${similar.length})` : ''}</button>
            </div>
            {similar.length > 0 && <button className="btn btn-small" onClick={bestOfSets} title="Keeps the best of each set and every photo with no look-alike, and excludes the other shots. Photos you already decided stay as they are."><Icon name="sparkle" size={13} /> Keep the best of each set</button>}
            <button className="btn btn-small" onClick={() => pick(new Map(shown.filter((a) => !a.excluded).map((a) => [a.id, 'keep' as const])))}>Keep all</button>
            <button className="link small" disabled={!kept && !excluded} onClick={() => pick(new Map(shown.map((a) => [a.id, 'none' as const])))}>Clear choices</button>
            {view === 'grid' && (
              <div className="seg seg-compact pick-size" aria-label="Photo size">
                {(['s', 'm', 'l'] as const).map((k) => <button key={k} className={size === k ? 'on' : ''} aria-pressed={size === k} onClick={() => setSize(k)}>{k.toUpperCase()}</button>)}
              </div>
            )}
          </div>
          <p className="pick-count small" aria-live="polite">
            <span className="pick-kept"><Icon name="check" size={12} /> {kept} kept</span>
            <span className="pick-out"><Icon name="x" size={12} /> {excluded} excluded</span>
            <span className="muted">{undecided} undecided</span>
            <span className="muted">
              {kept
                ? ` · The ${what} is drafted from the kept photos only. Undecided ones stay in the library.`
                : ' · Click a photo once to keep it, twice to exclude it. Excluded photos stay in the library.'}
            </span>
          </p>
          {view === 'grid'
            ? <PickGrid sets={sets} px={SIZES[size]} onPick={pick} />
            : <PickSets sets={similar} onPick={pick} />}
        </>
      )}
    </div>
  );
}

function Tile({ a, best, px, onClick }: { a: PhotoAsset; best: boolean; px: number; onClick: () => void }) {
  const p = pickOf(a);
  const label = p === 'keep' ? 'kept' : p === 'exclude' ? 'excluded' : 'not decided';
  return (
    <button className={`pick-tile pick-${p}`} style={{ height: px, aspectRatio: `${a.widthPx} / ${a.heightPx}` }}
      aria-label={`${a.fileName}: ${label}${best ? ', best of its set' : ''}`} title={`${a.fileName}: click to ${p === 'none' ? 'keep' : p === 'keep' ? 'exclude' : 'clear'}`} onClick={onClick}>
      <img src={thumbUrl(a.id, px > 140 ? 'm' : 's')} alt="" draggable={false} />
      {best && <span className="pick-best">Best</span>}
      {p !== 'none' && <span className="pick-mark"><Icon name={p === 'keep' ? 'check' : 'x'} size={14} /></span>}
    </button>
  );
}

function PickGrid({ sets, px, onPick }: { sets: PhotoSet[]; px: number; onPick: (m: Map<string, PhotoPick>) => void }) {
  const cycle = (a: PhotoAsset) => onPick(new Map([[a.id, nextPick(pickOf(a))]]));
  return (
    <div className="pick-grid">
      {sets.map((s) => s.photos.length === 1
        ? <Tile key={s.id} a={s.photos[0]} best={false} px={px} onClick={() => cycle(s.photos[0])} />
        : (
          <div key={s.id} className="pick-set" role="group" aria-label={`${s.photos.length} similar shots`}>
            <span className="pick-set-label">{s.photos.length} similar</span>
            {s.photos.map((a) => <Tile key={a.id} a={a} best={a === s.best} px={px} onClick={() => cycle(a)} />)}
          </div>
        ))}
    </div>
  );
}

/** One set of look-alikes at a time: keep the best (Enter), keep them all (A), or click the ones you want. */
function PickSets({ sets, onPick }: { sets: PhotoSet[]; onPick: (m: Map<string, PhotoPick>) => void }) {
  const [i, setI] = useState(0);
  const at = Math.min(i, sets.length - 1);
  const s = sets[at];
  const go = (d: number) => setI((n) => Math.max(0, Math.min(sets.length - 1, n + d)));
  const keepOnly = (ids: Set<string>) => {
    onPick(new Map(s.photos.map((a) => [a.id, ids.has(a.id) ? 'keep' : 'exclude'])));
    go(1);
  };
  const toggle = (a: PhotoAsset) => onPick(new Map([[a.id, a.kept && !a.excluded ? 'exclude' : 'keep']]));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!s || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest('input, textarea, select')) return;
      const n = Number(e.key);
      if (e.key === 'Enter') keepOnly(new Set([s.best.id]));
      else if (e.key.toLowerCase() === 'a') keepOnly(new Set(s.photos.map((a) => a.id)));
      else if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
      else if (n >= 1 && n <= s.photos.length) toggle(s.photos[n - 1]);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  if (!s) return null;
  const decided = sets.filter((x) => x.photos.some((a) => a.kept || a.excluded)).length;
  return (
    <div className="pick-one">
      <div className="pick-one-head">
        <button className="icon-btn" disabled={at === 0} onClick={() => go(-1)} aria-label="Previous set"><Icon name="left" /></button>
        <strong>Set {at + 1} of {sets.length}</strong>
        <span className="muted small">{decided} decided</span>
        <button className="icon-btn" disabled={at === sets.length - 1} onClick={() => go(1)} aria-label="Next set"><Icon name="right" /></button>
      </div>
      <div className="row pick-one-actions">
        <button className="btn btn-primary" onClick={() => keepOnly(new Set([s.best.id]))}>Keep the best only <kbd>⏎</kbd></button>
        <button className="btn" onClick={() => keepOnly(new Set(s.photos.map((a) => a.id)))}>Keep all {s.photos.length} <kbd>A</kbd></button>
        <button className="btn" onClick={() => go(1)}>Decide later <kbd>→</kbd></button>
      </div>
      <div className="pick-one-photos">
        {s.photos.map((a, k) => (
          <div key={a.id} className="pick-one-photo">
            <Tile a={a} best={a === s.best} px={240} onClick={() => toggle(a)} />
            <span className="muted small"><kbd>{k + 1}</kbd> {a.fileName}</span>
          </div>
        ))}
      </div>
      <p className="muted small">Click a photo (or press its number) to keep or exclude it. Photos with no look-alike are in All photos.</p>
    </div>
  );
}
