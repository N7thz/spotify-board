'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Config } from '@/lib/types';

export type PosterMeta = { id: string; name: string; count: number; mtime: number };

type Props = {
  posterId: string;
  posterName: string;
  posters: PosterMeta[];
  config: Config;
  dirty: boolean;
  /** grava o pôster aberto; devolve false se não deu */
  save: () => Promise<boolean>;
};

type Mode = 'list' | 'new' | 'duplicate' | 'rename' | 'delete';

const when = (ms: number) =>
  new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

async function call(body: object) {
  const res = await fetch('/api/posters', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Não deu certo');
  return data;
}

export default function PosterMenu({ posterId, posterName, posters, config, dirty, save }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>('list');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = posters.some(p => p.id === posterId) ? posters : [{ id: posterId, name: posterName, count: config.items.length, mtime: 0 }, ...posters];

  const close = (refocus = true) => {
    setOpen(false); setMode('list'); setError('');
    if (refocus) button.current?.focus();
  };

  // fecha ao clicar fora ou com Esc
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) close(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key, true); };
  }, [open]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : 'Não deu certo'); } finally { setBusy(false); }
  };
  const go = (id: string) => { close(false); router.push(`/?p=${encodeURIComponent(id)}`); };

  const openPoster = (id: string) => run(async () => {
    if (id === posterId) return close();
    // as alterações do pôster aberto são gravadas antes de trocar
    if (dirty && !(await save())) throw new Error('Não consegui salvar este pôster; a troca foi cancelada.');
    go(id);
  });
  const create = (duplicate: boolean) => run(async () => {
    if (dirty && !(await save())) throw new Error('Não consegui salvar este pôster antes de criar outro.');
    const { id } = await call({ action: 'create', name, ...(duplicate ? { config } : {}) });
    go(id);
  });
  const rename = () => run(async () => {
    if (dirty && !(await save())) throw new Error('Não consegui salvar este pôster.');
    await call({ action: 'rename', id: posterId, name });
    close(); router.refresh();
  });
  const remove = () => run(async () => {
    await call({ action: 'delete', id: posterId });
    close(false); router.push('/');
  });

  const startMode = (m: Mode, preset = '') => { setMode(m); setName(preset); setError(''); };

  return (
    <div className="poster-menu" ref={root}>
      <button
        ref={button}
        type="button"
        className="poster-switch"
        aria-expanded={open}
        aria-controls="poster-menu-panel"
        onClick={() => (open ? close() : (setOpen(true), setMode('list')))}
        title="Seus pôsteres"
      >
        <h1 className="clamp1">{posterName}</h1>
        <svg viewBox="0 0 16 16" aria-hidden><path d="M14 6 8 12 2 6l1.06-1.06L8 9.88l4.94-4.94L14 6Z" /></svg>
      </button>

      {open && (
        <div id="poster-menu-panel" className="menu-panel" role="dialog" aria-label="Seus pôsteres">
          {mode === 'list' && (
            <>
              <p className="menu-heading">Seus pôsteres</p>
              <ul className="menu-list">
                {list.map(p => (
                  <li key={p.id}>
                    <button type="button" className="menu-item poster-row" aria-current={p.id === posterId ? 'true' : undefined} onClick={() => openPoster(p.id)} disabled={busy} autoFocus={p.id === posterId}>
                      <span className="poster-row-text">
                        <b className="clamp1">{p.name}</b>
                        <span className="muted clamp1">{p.count} {p.count === 1 ? 'capa' : 'capas'}{p.mtime ? ` · salvo ${when(p.mtime)}` : ' · ainda não salvo'}</span>
                      </span>
                      {p.id === posterId && <svg className="check" viewBox="0 0 16 16" aria-label="aberto"><path d="M13.98 3.96 6 11.94 2.02 7.96l1.06-1.06L6 9.82l6.92-6.92 1.06 1.06Z" /></svg>}
                    </button>
                  </li>
                ))}
              </ul>
              {dirty && <p className="menu-note">As alterações deste pôster são salvas antes de abrir outro.</p>}
              <hr />
              <button type="button" className="menu-item" onClick={() => startMode('new', 'Novo pôster')} disabled={busy}>Novo pôster</button>
              <button type="button" className="menu-item" onClick={() => startMode('duplicate', `${posterName} (cópia)`)} disabled={busy}>Duplicar este pôster</button>
              <button type="button" className="menu-item" onClick={() => startMode('rename', posterName)} disabled={busy}>Renomear</button>
              <button type="button" className="menu-item menu-danger" onClick={() => startMode('delete')} disabled={busy || list.length <= 1} title={list.length <= 1 ? 'É o único pôster: crie outro antes de apagar' : undefined}>Apagar este pôster</button>
            </>
          )}

          {(mode === 'new' || mode === 'duplicate' || mode === 'rename') && (
            <form
              className="menu-form"
              onSubmit={e => { e.preventDefault(); if (mode === 'rename') rename(); else create(mode === 'duplicate'); }}
            >
              <p className="menu-heading">{mode === 'rename' ? 'Renomear pôster' : mode === 'duplicate' ? 'Duplicar pôster' : 'Novo pôster'}</p>
              <label className="field">
                <span className="field-label">Nome</span>
                <input className="text-input" value={name} onChange={e => setName(e.target.value)} maxLength={80} autoFocus onFocus={e => e.currentTarget.select()} />
              </label>
              {mode !== 'rename' && <p className="menu-note">{mode === 'duplicate' ? 'Começa igual ao pôster aberto, com as alterações ainda não salvas.' : 'Começa com os 20 álbuns mais ouvidos e o modelo Destaques.'}</p>}
              <div className="row-gap">
                <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !name.trim()}>{busy ? 'Salvando…' : mode === 'rename' ? 'Salvar nome' : 'Criar'}</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => startMode('list')} disabled={busy}>Cancelar</button>
              </div>
            </form>
          )}

          {mode === 'delete' && (
            <div className="menu-form">
              <p className="menu-heading">Apagar “{posterName}”?</p>
              <p className="menu-note">Ele some da lista e o arquivo vai para <code>posters/.lixeira</code>, de onde dá para recuperar à mão.</p>
              <div className="row-gap">
                <button type="button" className="btn btn-sm btn-delete" onClick={remove} disabled={busy} autoFocus>{busy ? 'Apagando…' : 'Apagar'}</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => startMode('list')} disabled={busy}>Cancelar</button>
              </div>
            </div>
          )}

          {error && <p className="menu-error" role="alert">{error}</p>}
        </div>
      )}
    </div>
  );
}
