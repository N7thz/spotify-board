'use client';
import type { Item, Settings } from '@/lib/types';
import { cropBox, hdUrl, type Layout } from '@/lib/layout';

type Props = {
  layout: Layout;
  items: Item[];
  settings: Settings;
  hd?: boolean; // capas em resolução original (para imprimir)
  selected?: number | null;
  onSelect?: (i: number) => void;
};

export default function Poster({ layout, items, settings, hd, selected = null, onSelect }: Props) {
  const shadow = `0 0 ${8 + settings.shadow / 6}px rgba(0,0,0,${(settings.shadow / 100) * 0.85})`;
  return (
    <div className="poster" style={{ width: layout.W, height: layout.H, background: settings.background }}>
      <div className="poster-inner" style={{ inset: layout.inset }}>
        {layout.covers.map(c => {
          const it = items[c.i];
          if (!it) return null;
          const label = `${c.i + 1}. ${it.album.name} — ${it.album.artists.join(', ')}`;
          const style = {
            left: c.x, top: c.y, width: c.s, height: c.s, zIndex: 1000 - c.i,
            boxShadow: settings.shadow ? shadow : 'none',
          };
          const box = cropBox(it.crop);
          const img = (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              style={box.side < 1 ? { position: 'absolute', width: `${100 / box.side}%`, height: `${100 / box.side}%`, left: `${(-box.left / box.side) * 100}%`, top: `${(-box.top / box.side) * 100}%` } : undefined}
              src={hd ? hdUrl(it.album.image) : it.album.image}
              alt={onSelect ? '' : label}
              draggable={false}
              onError={e => { if (hd && e.currentTarget.src !== it.album.image) e.currentTarget.src = it.album.image; }}
            />
          );
          if (!onSelect) return <div key={c.i} className="cover" style={style}>{img}</div>;
          const state = selected === null ? '' : selected === c.i ? ' is-selected' : ' is-dimmed';
          return (
            <button key={c.i} type="button" className={'cover cover-btn' + state} style={style} onClick={() => onSelect(c.i)} aria-label={`Selecionar ${label}`} aria-pressed={selected === c.i}>
              {img}
              <span className="cover-num">{c.i + 1}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
