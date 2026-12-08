'use client';
import { useEffect, useRef, useState } from 'react';
import type { PosterKind } from '@/lib/types';
import { KINDS } from '@/lib/scene';

/** Tipo de pôster (colagem ou um álbum só), no meio da barra do topo. */
export default function KindMenu({ kind, onChange }: { kind: PosterKind; onChange: (k: PosterKind) => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const current = KINDS.find(k => k.id === kind) ?? KINDS[0];

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); root.current?.querySelector<HTMLButtonElement>('.kind-switch')?.focus(); } };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc, true); };
  }, [open]);

  return (
    <div className="kind-menu" ref={root}>
      <button type="button" className="kind-switch" aria-expanded={open} aria-controls="kind-menu-panel" aria-label={`Tipo de pôster: ${current.label}`} onClick={() => setOpen(o => !o)}>
        <KindIcon kind={current.id} />
        <span>{current.label}</span>
        <svg className="chev" viewBox="0 0 16 16" aria-hidden><path d="M14 6 8 12 2 6l1.06-1.06L8 9.88l4.94-4.94L14 6Z" /></svg>
      </button>
      {open && (
        <div id="kind-menu-panel" className="menu-panel kind-panel" role="dialog" aria-label="Tipo de pôster">
          <p className="menu-heading">Tipo de pôster</p>
          <ul className="menu-list">
            {KINDS.map(k => (
              <li key={k.id}>
                <button type="button" className="menu-item poster-row" aria-current={k.id === kind ? 'true' : undefined} autoFocus={k.id === kind} onClick={() => { onChange(k.id); setOpen(false); }}>
                  <KindIcon kind={k.id} />
                  <span className="poster-row-text">
                    <b>{k.label}</b>
                    <span className="muted">{k.hint}</span>
                  </span>
                  {k.id === kind && <svg className="check" viewBox="0 0 16 16" aria-label="escolhido"><path d="M13.98 3.96 6 11.94 2.02 7.96l1.06-1.06L6 9.82l6.92-6.92 1.06 1.06Z" /></svg>}
                </button>
              </li>
            ))}
          </ul>
          <p className="menu-note">Os tipos de um álbum mostram a capa nº 1 da lista. As outras capas continuam guardadas para a colagem.</p>
        </div>
      )}
    </div>
  );
}

/** Miniatura de cada tipo (mesma linguagem das miniaturas dos modelos). */
function KindIcon({ kind }: { kind: PosterKind }) {
  return (
    <svg className="kind-icon" viewBox="0 0 14 18" aria-hidden>
      {kind === 'colagem' && <><rect x="1" y="1" width="7" height="7" /><rect x="9" y="1" width="4" height="4" /><rect x="9" y="6" width="4" height="4" /><rect x="1" y="9" width="4" height="4" /><rect x="6" y="11" width="7" height="6" /><rect x="1" y="14" width="4" height="3" /></>}
      {kind === 'player' && <><rect x="1" y="1" width="12" height="10" rx="1" /><rect x="1" y="12.5" width="8" height="1.3" /><rect x="1" y="15" width="12" height="1" opacity=".6" /></>}
      {kind === 'album' && <><rect x="1" y="1" width="12" height="9" /><rect x="1" y="11.5" width="5" height="1" opacity=".7" /><rect x="1" y="13.5" width="5" height="1" opacity=".7" /><rect x="1" y="15.5" width="5" height="1" opacity=".7" /><rect x="8" y="11.5" width="5" height="2.2" /></>}
      {kind === 'disco' && <><rect x="1" y="3" width="12" height="12" rx="1" fill="none" stroke="currentColor" strokeWidth="1" /><circle cx="7.5" cy="9" r="4.6" /><circle cx="7.5" cy="9" r="1.2" fill="var(--bg, #000)" /></>}
    </svg>
  );
}
