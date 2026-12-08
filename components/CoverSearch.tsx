'use client';
import { useEffect, useRef, useState } from 'react';
import type { Album, Item, Ranking } from '@/lib/types';

type Result = Album & { type?: string };
type State =
  | { kind: 'idle' }
  | { kind: 'loading'; slow: boolean }
  | { kind: 'error'; message: string }
  | { kind: 'done'; albums: Result[]; total: number; more: boolean };

const PERIODS: { id: keyof Ranking; label: string }[] = [
  { id: 'long_term', label: 'Sempre' },
  { id: 'medium_term', label: '6 meses' },
  { id: 'short_term', label: 'Último mês' },
];

type Props = {
  items: Item[];
  ranking: Ranking;
  /** índice da capa que será trocada; null = adicionar nova */
  target: number | null;
  onPick: (album: Album) => void;
};

export default function CoverSearch({ items, ranking, target, onPick }: Props) {
  const [q, setQ] = useState('');
  const [state, setState] = useState<State>({ kind: 'idle' });
  const [period, setPeriod] = useState<keyof Ranking>('long_term');
  const reqId = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);

  async function run(query: string, offset = 0, prev: Result[] = []) {
    const id = ++reqId.current;
    if (!offset) setState({ kind: 'loading', slow: false });
    const slow = setTimeout(() => id === reqId.current && setState(s => (s.kind === 'loading' ? { kind: 'loading', slow: true } : s)), 2000);
    try {
      const res = await fetch(`/api/search?${new URLSearchParams({ q: query, offset: String(offset) })}`);
      const data = await res.json();
      if (id !== reqId.current) return;
      if (!res.ok) throw new Error(data.error || 'Falha na busca');
      const albums = [...prev, ...data.albums];
      setState({ kind: 'done', albums, total: data.total, more: albums.length < Math.min(data.total, 200) });
    } catch (e) {
      if (id === reqId.current) setState({ kind: 'error', message: e instanceof Error ? e.message : 'Falha na busca' });
    } finally {
      clearTimeout(slow);
    }
  }

  useEffect(() => {
    const query = q.trim();
    if (!query) { reqId.current++; setState({ kind: 'idle' }); return; }
    const t = setTimeout(() => run(query), 350);
    return () => clearTimeout(t);
  }, [q]);

  const inPoster = new Map(items.map((it, i) => [it.album.id, i]));
  const suggestions = ranking[period].filter(a => !inPoster.has(a.id));

  const row = (a: Result) => {
    const pos = inPoster.get(a.id);
    const isTarget = pos !== undefined && pos === target;
    const action = isTarget ? 'Já está aqui' : pos !== undefined ? (target !== null ? 'Trocar de lugar' : 'Já no pôster') : target !== null ? 'Usar esta' : 'Adicionar';
    const disabled = isTarget || (pos !== undefined && target === null);
    return (
      <li key={a.id}>
        <button type="button" className="result" onClick={() => onPick(a)} disabled={disabled}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={a.image} alt="" width={48} height={48} loading="lazy" />
          <span className="result-text">
            <b className="clamp2">{a.name}</b>
            <span className="muted clamp1">{a.artists.join(', ')}{a.year ? ` · ${a.year}` : ''}{a.type === 'single' ? ' · single' : ''}</span>
            {pos !== undefined && <span className="tag">no pôster · posição {pos + 1}</span>}
          </span>
          <span className="result-action">{action}</span>
        </button>
      </li>
    );
  };

  return (
    <div className="search">
      <label className="search-box">
        <span className="sr-only">{target !== null ? 'Buscar a nova capa' : 'Adicionar capa'}</span>
        <svg viewBox="0 0 24 24" aria-hidden><path d="M10.5 3a7.5 7.5 0 0 1 5.92 12.1l4.24 4.24-1.41 1.41-4.24-4.24A7.5 7.5 0 1 1 10.5 3Zm0 2a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11Z" /></svg>
        <input id="cover-search" ref={inputRef} type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar álbum ou artista no Spotify" />
      </label>

      {state.kind === 'idle' && (
        <>
          <div className="row-between">
            <span className="field-label">Do seu ranking</span>
            <div className="chips chips-sm" role="group" aria-label="Período do ranking">
              {PERIODS.map(p => (
                <button key={p.id} type="button" className="chip" aria-pressed={period === p.id} onClick={() => setPeriod(p.id)}>{p.label}</button>
              ))}
            </div>
          </div>
          {suggestions.length ? <ul className="results">{suggestions.slice(0, 30).map(row)}</ul>
            : <p className="empty">Todos os álbuns desse período já estão no pôster. Busque outro acima.</p>}
        </>
      )}

      {state.kind === 'loading' && (
        <>
          {state.slow && <p className="muted small">Ainda buscando…</p>}
          <ul className="results" aria-busy="true">{Array.from({ length: 6 }, (_, i) => <li key={i} className="result skeleton"><span /><span /></li>)}</ul>
        </>
      )}

      {state.kind === 'error' && (
        <div className="notice notice-error" role="alert">
          <p>Não consegui buscar no Spotify. {state.message}</p>
          <button type="button" className="btn btn-sm" onClick={() => run(q.trim())}>Tentar de novo</button>
        </div>
      )}

      {state.kind === 'done' && (state.albums.length ? (
        <>
          <ul className="results">{state.albums.map(row)}</ul>
          {state.more && <button type="button" className="btn btn-block" onClick={() => run(q.trim(), state.albums.length, state.albums)}>Ver mais resultados</button>}
        </>
      ) : (
        <p className="empty">Nenhum álbum para “{q.trim()}”. Tente buscar só pelo nome do artista.</p>
      ))}
    </div>
  );
}
