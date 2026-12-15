import type { SideTableItem } from '../../core';
import { clearItem, placeItem, TABLE_MIME } from '../sideTableActions';
import { useEditor } from '../store';
import { Icon } from './Icon';
import { ElementView } from './SpreadView';

// The side table, under the page: things set aside while rearranging the book. Drag something from
// the page onto it (or ⌘X to move, ⌘C to copy), go to another page, then drag it back on, click
// Place, or ⌘V for a copy. Saved with the book; never printed.

const NONE: SideTableItem[] = [];
const CARD_H = 64;
const CARD_MAX_W = 120;

export function SideTable() {
  const items = useEditor((s) => s.doc?.sideTable ?? NONE);
  const open = useEditor((s) => s.sideTableOpen);
  const toggle = () => useEditor.setState({ sideTableOpen: !open });
  return (
    <section className={`side-table ${open ? 'open' : ''}`} aria-label="Side table">
      <button className="side-table-head" onClick={toggle} aria-expanded={open}>
        <Icon name={open ? 'down' : 'right'} size={12} />
        <strong>Side table</strong>
        {items.length > 0 && <span className="chip-count">{items.length}</span>}
        <span className="muted small side-table-hint">
          {items.length
            ? 'Drag onto any page, or click Place. ⌘V puts down a copy of the newest.'
            : 'Drop things here from the page to move them to another page. ⌘X moves, ⌘C copies, ⌘V puts down.'}
        </span>
      </button>
      {open && items.length > 0 && (
        <div className="side-table-items" role="list">
          {items.map((it, i) => <Card key={it.id} item={it} newest={i === 0} />)}
        </div>
      )}
    </section>
  );
}

function Card({ item, newest }: { item: SideTableItem; newest: boolean }) {
  const assets = useEditor((s) => s.assetMap);
  const scale = Math.min(CARD_H / item.h, CARD_MAX_W / item.w);
  return (
    <div
      className="side-table-card" role="listitem" draggable
      title={`${item.label}, from ${item.from}. Drag onto a page (hold ⌥ to leave a copy here), or click Place.`}
      onDragStart={(e) => {
        e.dataTransfer.setData(TABLE_MIME, item.id);
        e.dataTransfer.effectAllowed = 'copyMove';
      }}
    >
      <div className="side-table-preview" style={{ width: item.w * scale, height: item.h * scale }}>
        {item.elements.map((el) => (
          <ElementView key={el.id} el={el} scale={scale} offset={0} asset={el.type === 'image' && el.assetId ? assets.get(el.assetId) : undefined} thumbSize="s" />
        ))}
      </div>
      <div className="side-table-meta">
        <span className="small">{item.label}{newest && <em className="muted"> · newest</em>}</span>
        <span className="muted small">from {item.from}</span>
        <span className="row side-table-actions">
          <button className="btn btn-small" onClick={() => placeItem(item.id)} title="Put it on the page in view, where it was on its own page">Place</button>
          <button className="icon-btn" onClick={() => placeItem(item.id, { keep: true })} title="Put down a copy and keep this one here" aria-label={`Place a copy of ${item.label}`}><Icon name="copy" size={13} /></button>
          <button className="icon-btn" onClick={() => clearItem(item.id)} title="Clear it from the side table (⌘Z brings it back)" aria-label={`Clear ${item.label}`}><Icon name="x" size={13} /></button>
        </span>
      </div>
    </div>
  );
}
