'use client';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import Poster from './Poster';
import CoverSearch from './CoverSearch';
import CoverCrop from './CoverCrop';
import PosterMenu, { type PosterMeta } from './PosterMenu';
import KindMenu from './KindMenu';
import { CoverListHandle, CoverListItem, CoverListRoot } from './CoverListParts';
import type { Album, AlbumInfo, Config, CoverShape, Crop, Fx, Item, Orientation, PosterFormat, PresetId, Ranking, Settings, Tone } from '@/lib/types';
import { isSingle, KINDS, playerTrack, releaseText } from '@/lib/scene';
import { DEFAULT_MAT, FRAME_STYLES, frameOn, fxIsDefault, isEdited, matOn, matStatus, TEXTURES, TONES } from '@/lib/look';
import { canMoveLayer, computeLayout, FORMATS, paper, freezeAll, placeNew, sideFor, stackRanks, sizeName, SIZES, moveLayer, formatLabel, hdUrl, isSquare, PRESETS, SCALE } from '@/lib/layout';
import { rangeFill } from '@/lib/range-fill';
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from '@ui-sdk/react/segmented-control';

type Tab = 'capas' | 'ajustes';
type Toast = { msg: string; undo: Config } | null;
type SaveState = 'idle' | 'saving' | 'saved' | 'error';

type Props = {
  posterId: string; posterName: string; posters: PosterMeta[]; initial: Config; ranking: Ranking; initialMtime: number; saved: boolean;
  /** menu de contas do Spotify, montado pela página (fica no canto direito da barra do topo) */
  accountSlot?: React.ReactNode;
};

export default function Editor({ posterId, posterName, posters, initial, ranking, initialMtime, saved, accountSlot }: Props) {
  const [config, setConfig] = useState<Config>(initial);
  const [tab, setTab] = useState<Tab>('capas');
  const [selected, setSelected] = useState<number | null>(null);
  const [changes, setChanges] = useState(saved ? 0 : 1);
  const [save, setSave] = useState<SaveState>('idle');
  const [toast, setToast] = useState<Toast>(null);
  const [stale, setStale] = useState(false);
  const [lowRes, setLowRes] = useState<Record<string, boolean>>({});
  const mtime = useRef(initialMtime);
  const { items, settings } = config;

  // o layout pode levar ~150 ms com tamanhos quebrados: o controle responde na hora e o poster acompanha
  const shown = useDeferredValue(config);
  const layout = useMemo(() => computeLayout(shown.items, shown.settings), [shown]);

  // ---- mudanças ----
  const update = useCallback((fn: (c: Config) => Config, toastMsg?: string) => {
    setConfig(prev => {
      const next = fn(prev);
      if (toastMsg) setToast({ msg: toastMsg, undo: prev });
      return next;
    });
    setChanges(n => n + 1);
    setSave(s => (s === 'saved' ? 'idle' : s));
  }, []);

  const setItems = (fn: (items: Item[]) => Item[], toastMsg?: string, custom = true) =>
    update(c => ({ items: fn(c.items), settings: custom ? { ...c.settings, preset: 'custom' } : c.settings }), toastMsg);
  const setSettings = (patch: Partial<Settings>) => update(c => ({ ...c, settings: { ...c.settings, ...patch } }));

  const setCrop = (i: number, crop: Crop | undefined) =>
    setItems(list => list.map((it, k) => {
      if (k !== i) return it;
      const { crop: _old, ...rest } = it;
      return crop ? { ...rest, crop } : rest;
    }), undefined, false);
  // arrastar muda só o centro; o tamanho fixo (pos.s), se houver, continua
  const moveCover = (i: number, pos: { x: number; y: number }) =>
    setItems(list => list.map((it, k) => (k === i ? { ...it, pos: { ...it.pos, ...pos } } : it)), undefined, false);
  /** Antes de adicionar, remover ou redimensionar: todas as capas ficam onde estão, para nada se mexer sozinho. */
  const frozen = (list: Item[]) => (layout && list === items ? freezeAll(list, layout) : list);
  const unpin = (i: number | 'all') =>
    setItems(list => list.map((it, k) => {
      if (i !== 'all' && k !== i) return it;
      const { pos: _p, ...rest } = it;
      return rest;
    }), i === 'all' ? 'As capas foram rearrumadas automaticamente' : undefined, false);
  /** Edições de uma capa (imagem, giro, sombra…): não mexem no lugar de ninguém. */
  const setItem = (i: number, patch: Partial<Item>) =>
    setItems(list => list.map((it, k) => (k === i ? { ...it, ...patch } : it)), undefined, false);
  const setCoverScale = (i: number, scale: number) => setItems(list => frozen(list).map((it, k) => {
    if (k !== i) return it;
    // a capa cresce ou diminui em volta do próprio centro; as outras não se mexem
    const s = it.pos?.s;
    return { ...it, scale, ...(it.pos && s ? { pos: { ...it.pos, s: (s * scale) / it.scale } } : {}) };
  }));
  const reorderTo = (ids: string[]) => {
    const selectedId = selected === null ? null : items[selected]?.album.id;
    const byId = new Map(items.map(it => [it.album.id, it]));
    setItems(() => ids.map(id => byId.get(id)!).filter(Boolean), undefined, false);
    if (selectedId) setSelected(ids.indexOf(selectedId));
  };
  const remove = (i: number) => {
    const name = items[i].album.name;
    setItems(list => frozen(list).filter((_, k) => k !== i), `“${name}” saiu do pôster`, false);
    setSelected(null);
  };
  const pick = (album: Album) => {
    const existing = items.findIndex(it => it.album.id === album.id);
    if (selected === null) {
      if (existing >= 0) return;
      const scale = settings.preset === 'custom' ? 100 : PRESETS[settings.preset].scale(items.length);
      if (!layout || !items.length) {
        setItems(list => [...list, { album, scale }], `“${album.name}” entrou na posição ${items.length + 1}`, false);
        return;
      }
      // as capas que já estão ficam paradas; a nova entra no espaço mais livre, por cima das outras
      setItems(list => {
        const fixed = frozen(list);
        const rank = stackRanks(fixed);
        const n = fixed.length;
        const withZ = fixed.map((it, k) => ({ ...it, z: n - rank[k] }));
        return [...withZ, { album, scale, z: n + 1, pos: placeNew(fixed, layout, sideFor(fixed, layout, scale)) }];
      }, `“${album.name}” entrou no espaço mais livre: arraste para ajustar`, false);
      return;
    }
    const i = selected;
    if (existing === i) return;
    if (existing >= 0) {
      // trocam de lugar de verdade: o lugar posto à mão e a camada ficam onde estavam
      // o lugar leva junto o tamanho, a posição fixa e a camada
      const place = (it: Item) => ({ pos: it.pos, z: it.z, scale: it.scale });
      const put = (it: Item, p: ReturnType<typeof place>): Item => {
        const { pos: _p, z: _z, ...rest } = it;
        return { ...rest, scale: p.scale, ...(p.pos ? { pos: p.pos } : {}), ...(p.z !== undefined ? { z: p.z } : {}) };
      };
      setItems(list => { const n = [...list]; const a = place(n[i]), b = place(n[existing]); [n[i], n[existing]] = [put(n[existing], a), put(n[i], b)]; return n; }, `Capas ${i + 1} e ${existing + 1} trocaram de lugar`, false);
    } else {
      const old = items[i].album.name;
      setItems(list => list.map((it, k) => (k === i ? { album, scale: it.scale, ...(it.z !== undefined ? { z: it.z } : {}), ...(it.pos ? { pos: it.pos } : {}) } : it)), `“${old}” trocada por “${album.name}”`, false);
    }
  };
  const shiftLayer = (i: number, dir: 1 | -1) => {
    if (!layout) return;
    const next = moveLayer(items, layout.covers, i, dir);
    if (next) setItems(() => next, undefined, false);
  };
  // modelos e sorteio refazem a arrumação do zero: as posições fixas saem (dá para desfazer)
  const loose = (it: Item): Item => { const { pos: _p, ...rest } = it; return rest; };
  const hadFixed = () => items.some(it => it.pos);
  const applyPreset = (id: PresetId) =>
    update(c => ({ items: c.items.map((it, i) => ({ ...loose(it), scale: PRESETS[id].scale(i) })), settings: { ...c.settings, preset: id } }),
      hadFixed() ? `Modelo “${PRESETS[id].label}” aplicado: as capas foram rearrumadas` : undefined);
  const reroll = () =>
    update(c => ({ items: c.items.map(loose), settings: { ...c.settings, seed: Math.floor(Math.random() * 1e6) } }),
      hadFixed() ? 'Nova arrumação sorteada: as capas saíram dos lugares fixos' : undefined);

  // ---- pôster de um álbum só: ficha do álbum nº 1 (faixas, data, mais ouvida), buscada uma vez e salva no pôster ----
  const single = isSingle(settings);
  const first = items[0];
  const [infoLoad, setInfoLoad] = useState<{ id: string; state: 'loading' | 'error'; msg?: string } | null>(null);
  const fetchInfo = useCallback(async (id: string) => {
    setInfoLoad({ id, state: 'loading' });
    try {
      const res = await fetch(`/api/album?id=${encodeURIComponent(id)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      const info = data as AlbumInfo;
      setConfig(c => ({ ...c, items: c.items.map(it => (it.album.id === id ? { ...it, info } : it)) }));
      setChanges(n => n + 1);
      setInfoLoad(null);
    } catch (e) {
      setInfoLoad({ id, state: 'error', msg: e instanceof Error ? e.message : undefined });
    }
  }, []);
  const needInfo = single && !!first && first.info?.albumId !== first.album.id;
  useEffect(() => {
    if (needInfo && infoLoad?.id !== first!.album.id) fetchInfo(first!.album.id);
  }, [needInfo, first, infoLoad, fetchInfo]);
  const infoState = single && first && infoLoad?.id === first.album.id ? infoLoad.state : 'ok';

  // ---- desfazer: some em 8 s ----
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 8000);
    return () => clearTimeout(t);
  }, [toast]);
  const undo = () => { if (toast) { setConfig(toast.undo); setChanges(n => n + 1); setToast(null); setSelected(null); } };

  // ---- salvar ----
  const doSave = async () => {
    setSave('saving');
    try {
      const res = await fetch(`/api/config?p=${encodeURIComponent(posterId)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(config) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      mtime.current = data.mtime;
      setChanges(0);
      setSave('saved');
      setStale(false);
      return true;
    } catch {
      setSave('error');
      return false;
    }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); doSave(); }
      if (e.key === 'Escape') setSelected(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ---- mudou em outro lugar? (checa quando a aba volta ao foco) ----
  useEffect(() => {
    const check = async () => {
      try {
        const { mtime: m } = await (await fetch(`/api/config?p=${encodeURIComponent(posterId)}`)).json();
        if (m && m > mtime.current + 1) setStale(true);
      } catch { /* sem rede local: ignora */ }
    };
    window.addEventListener('focus', check);
    return () => window.removeEventListener('focus', check);
  }, [posterId]);

  // ---- capa em alta existe? ----
  useEffect(() => {
    for (const it of items) {
      const id = it.album.id;
      if (id in lowRes) continue;
      const img = new Image();
      img.onload = () => setLowRes(r => ({ ...r, [id]: img.naturalWidth < 1000 }));
      img.onerror = () => setLowRes(r => ({ ...r, [id]: true }));
      img.src = hdUrl(it.album.image);
    }
  }, [items, lowRes]);

  // ---- encaixar o poster no palco ----
  const stageRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  useEffect(() => {
    const el = stageRef.current;
    if (!el || !layout) return;
    const fit = () => setScale(Math.min((el.clientWidth - 48) / layout.W, (el.clientHeight - 48) / layout.H));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [layout?.W, layout?.H, layout]);

  const selectFromPoster = (i: number) => setSelected(s => (s === i ? null : i));
  const lowCount = items.filter(it => lowRes[it.album.id]).length;
  const sel = selected !== null ? items[selected] : undefined;
  const pinned = items.filter(it => it.pos).length;
  const swapSearch = () => {
    setTab('capas');
    requestAnimationFrame(() => document.getElementById('cover-search')?.focus());
  };

  return (
    <div className={sel ? 'app has-detail' : 'app'}>
      <header className="topbar">
        <div className="topbar-start">
          <PosterMenu posterId={posterId} posterName={posterName} posters={posters} config={config} dirty={changes > 0} save={doSave} />
          <p className="muted small side-status" aria-live="polite">
            {changes > 0 && save !== 'saving' && <span className="dot" aria-hidden />}
            {save === 'saving' ? 'Salvando…' : save === 'error' ? 'Não salvo' : changes ? `${changes} ${changes === 1 ? 'alteração não salva' : 'alterações não salvas'}` : 'Tudo salvo'}
          </p>
        </div>
        <div className="topbar-center" role="group" aria-label="Tipo e modelo do pôster">
          <KindMenu kind={settings.kind ?? 'colagem'} onChange={kind => setSettings({ kind: kind === 'colagem' ? undefined : kind })} />
          {!single && <>
          <div className="presets-bar">
            {(Object.keys(PRESETS) as PresetId[]).map(id => (
              <button key={id} type="button" className="preset-pill" aria-pressed={settings.preset === id} onClick={() => applyPreset(id)} title={PRESETS[id].hint}>
                <PresetThumb id={id} />
                <span>{PRESETS[id].label}</span>
              </button>
            ))}
            {settings.preset === 'custom' && (
              <span className="preset-pill is-custom" title="Você mudou o tamanho de alguma capa. Escolher um modelo refaz todos os tamanhos.">Personalizado</span>
            )}
          </div>
          <button type="button" className="round-btn" onClick={reroll} aria-label={`Sortear outra arrumação (sorteio nº ${settings.seed})`} title="Sortear outra arrumação: as capas e os tamanhos continuam, só muda onde cada uma fica">
            <svg viewBox="0 0 16 16" aria-hidden><path d="M13.15 1.35a.75.75 0 0 1 1.06 0l1.5 1.5a.75.75 0 0 1 0 1.06l-1.5 1.5a.75.75 0 1 1-1.06-1.06l.22-.22H12a3.25 3.25 0 0 0-2.6 1.3L5.8 10.4A4.75 4.75 0 0 1 2 12.3H.75a.75.75 0 0 1 0-1.5H2a3.25 3.25 0 0 0 2.6-1.3l3.6-4.8A4.75 4.75 0 0 1 12 2.8h1.37l-.22-.22a.75.75 0 0 1 0-1.06ZM.75 3.7H2c1.5 0 2.9.7 3.8 1.9l.2.27-.94 1.25-.46-.62A3.25 3.25 0 0 0 2 5.2H.75a.75.75 0 0 1 0-1.5Zm8.2 6.68.94-1.25.46.62a3.25 3.25 0 0 0 2.6 1.3h1.37l-.22-.22a.75.75 0 1 1 1.06-1.06l1.5 1.5a.75.75 0 0 1 0 1.06l-1.5 1.5a.75.75 0 1 1-1.06-1.06l.22-.22H12c-1.5 0-2.9-.7-3.8-1.9l-.2-.27Z" /></svg>
          </button>
          </>}
        </div>
        <div className="topbar-end">
          {accountSlot}
          {settings.mat && !matOn(settings) ? (
            <button type="button" className="btn" disabled title="Corrija as medidas do passe-partout (Ajustes) para imprimir">Imprimir</button>
          ) : <a className="btn" href={`/print?p=${encodeURIComponent(posterId)}`} target="_blank" rel="noopener" title={changes ? 'A impressão usa a última versão salva' : undefined}>Imprimir</a>}
          <button type="button" className="btn btn-primary btn-save" onClick={doSave} disabled={save === 'saving'}>
            {save === 'saving' ? 'Salvando…' : save === 'saved' && !changes ? 'Salvo ✓' : 'Salvar'}
          </button>
        </div>
      </header>

      <aside className="pane sidebar" aria-label="Capas e ajustes">
        {save === 'error' && (
          <div className="notice notice-error" role="alert">
            <p>Não consegui salvar “{posterName}”.</p>
            <button type="button" className="btn btn-sm" onClick={doSave}>Tentar de novo</button>
          </div>
        )}
        {stale && (
          <div className="notice" role="status">
            <p>O pôster foi salvo em outro lugar depois que você abriu esta página.</p>
            <div className="row-gap">
              <button type="button" className="btn btn-sm" onClick={() => location.reload()}>Recarregar (perde o que não salvou)</button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setStale(false)}>Manter o meu</button>
            </div>
          </div>
        )}

        <nav className="tabs chips" role="tablist" aria-label="Seções">
          {(['capas', 'ajustes'] as Tab[]).map(t => (
            <button key={t} role="tab" type="button" className="chip" aria-selected={tab === t} onClick={() => setTab(t)}>
              {t === 'capas' ? `Capas · ${items.length}` : 'Ajustes'}
            </button>
          ))}
        </nav>

        <div className="side-body">
          {tab === 'capas' && (
            <>
              {single && first && <p className="notice small"><span>O pôster “{KINDS.find(k => k.id === settings.kind)!.label}” mostra só a capa nº 1, <b>{first.album.name}</b>. Para mudar, arraste outra capa para o topo da lista ou selecione a nº 1 e troque. As outras continuam guardadas para a colagem.</span></p>}
              {lowCount > 0 && <p className="notice small">{lowCount} {lowCount === 1 ? 'capa só existe' : 'capas só existem'} em baixa resolução (640 px): vão sair menos nítidas na impressão.</p>}
              <CoverListRoot
                className="items"
                aria-label="Ordem das capas"
                value={items.map(it => it.album.id)}
                names={Object.fromEntries(items.map(it => [it.album.id, it.album.name]))}
                onValueChange={ids => reorderTo(ids)}
              >
                {({ order }) => order.map((id, pos) => {
                  const i = items.findIndex(it => it.album.id === id);
                  const it = items[i];
                  if (!it) return null;
                  return (
                    <CoverListItem key={id} value={id} className={selected === i ? 'item is-selected' : 'item'}>
                      <CoverListHandle value={id} className="grip" aria-label={`Arrastar “${it.album.name}” para mudar a ordem`} title="Arraste para mudar a ordem (ou Espaço e setas)">
                        <svg viewBox="0 0 10 16" width="10" height="16" aria-hidden><circle cx="2.5" cy="3" r="1.4" /><circle cx="7.5" cy="3" r="1.4" /><circle cx="2.5" cy="8" r="1.4" /><circle cx="7.5" cy="8" r="1.4" /><circle cx="2.5" cy="13" r="1.4" /><circle cx="7.5" cy="13" r="1.4" /></svg>
                      </CoverListHandle>
                      <button type="button" className="item-main" onClick={() => setSelected(s => (s === i ? null : i))} aria-pressed={selected === i}>
                        <span className="item-num">{pos + 1}</span>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={it.album.image} alt="" width={48} height={48} draggable={false} />
                        <span className="item-text">
                          <b className="clamp1">{it.album.name}</b>
                          <span className="muted clamp1">{it.album.artists.join(', ')} · {sizeName(it.scale)} · {it.scale}%</span>
                          {(lowRes[it.album.id] || isEdited(it)) && <span className="tags">{lowRes[it.album.id] && <span className="tag tag-warn">baixa resolução</span>}{isEdited(it) && <span className="tag">editada</span>}</span>}
                        </span>
                      </button>
                      <button type="button" className="icon" onClick={() => remove(i)} aria-label={`Remover ${it.album.name}`} title="Remover do pôster">×</button>
                    </CoverListItem>
                  );
                })}
              </CoverListRoot>
              {!items.length && <p className="empty">O pôster está vazio. Adicione capas pela busca abaixo.</p>}

              <h2 className="section-title">{sel ? 'Trocar a capa' : 'Adicionar capas'}</h2>
              {sel && (
                <div className="swap-bar">
                  <span className="small clamp1">Trocando <b>{sel.album.name}</b></span>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => setSelected(null)}>Adicionar em vez de trocar</button>
                </div>
              )}
              <CoverSearch items={items} ranking={ranking} target={selected} onPick={pick} />
            </>
          )}

          {tab === 'ajustes' && (
            <div className="settings">
              {single && (
                <section className="settings-group" aria-labelledby="aj-single">
                  <h3 id="aj-single" className="group-title">{KINDS.find(k => k.id === settings.kind)!.label}</h3>
                  {settings.kind === 'player' && (() => {
                    const t = first && playerTrack(first);
                    const p = settings.single?.progress ?? 30;
                    const at = t ? `${Math.floor((t.ms * p) / 100 / 60000)}:${String(Math.round(((t.ms * p) / 100 / 1000) % 60)).padStart(2, '0')}` : null;
                    return <Range label="Ponto da música" value={p} min={0} max={100} unit="%" onChange={v => setSettings({ single: { ...settings.single, progress: v } })} hint={t ? `${at} de “${t.name}”` : undefined} />;
                  })()}
                  {settings.kind !== 'album' ? (
                    <div className="field">
                      <span className="field-label">Cor do fundo</span>
                      <div className="row-gap">
                        <div className="chips chips-sm" role="group" aria-label="Cor do fundo">
                          <button type="button" className="chip" aria-pressed={!settings.single?.accent} onClick={() => setSettings({ single: { ...settings.single, accent: undefined } })}>Da capa</button>
                          <button type="button" className="chip" aria-pressed={!!settings.single?.accent} onClick={() => setSettings({ single: { ...settings.single, accent: settings.single?.accent ?? '#7a1f1f' } })}>Escolher</button>
                        </div>
                        {settings.single?.accent && <input type="color" aria-label="Cor escolhida" value={settings.single.accent} onChange={e => setSettings({ single: { ...settings.single, accent: e.target.value } })} />}
                      </div>
                      <span className="muted small">“Da capa” tira a cor da própria capa e escurece até o texto ficar legível.</span>
                    </div>
                  ) : (
                    <label className="field field-inline">
                      <span className="field-label">Cor do papel</span>
                      <input type="color" value={settings.single?.paper ?? '#efece6'} onChange={e => setSettings({ single: { ...settings.single, paper: e.target.value } })} />
                    </label>
                  )}
                  {settings.kind !== 'disco' && first && (
                    <div className="field">
                      <span className="field-label">Dados do álbum</span>
                      {infoState === 'loading' ? <span className="muted small" role="status">Buscando faixas no Spotify…</span>
                        : infoState === 'error' ? <span className="small warn" role="alert">Não consegui buscar as faixas no Spotify{infoLoad?.msg ? ` (${infoLoad.msg})` : ''}. O pôster sai só com capa, título e artista.</span>
                        : first.info?.albumId === first.album.id ? (
                          <span className="muted small">
                            {first.info.tracks.length} {first.info.tracks.length === 1 ? 'faixa' : 'faixas'}{first.info.release ? ` · ${releaseText(first.info.release)}` : ''}. Salvos no pôster.
                            {settings.kind === 'player' && !first.info.topTrack && ' Sem dados de quanto você ouviu este álbum: mostrando a 1ª faixa.'}
                          </span>
                        ) : null}
                      <button type="button" className="btn btn-sm" style={{ justifySelf: 'start' }} disabled={infoState === 'loading'} onClick={() => fetchInfo(first.album.id)}>
                        {infoState === 'error' ? 'Tentar de novo' : 'Atualizar dados do álbum'}
                      </button>
                    </div>
                  )}
                </section>
              )}
              <section className="settings-group" aria-labelledby="aj-poster">
                <h3 id="aj-poster" className="group-title">Pôster</h3>
                <label className="field">
                  <span className="field-label">Tamanho do pôster</span>
                  <select value={settings.format} onChange={e => setSettings({ format: e.target.value as PosterFormat })} disabled={matOn(settings)}>
                    {(Object.keys(FORMATS) as PosterFormat[]).map(f => <option key={f} value={f}>{formatLabel(f, settings.orientation)}</option>)}
                  </select>
                  {matOn(settings) && <span className="muted small">Com passe-partout, o papel sai no tamanho da moldura.</span>}
                </label>
                {!isSquare(settings.format) && !matOn(settings) && (
                  <div className="field">
                    <span className="field-label">Orientação</span>
                    <SegmentedControl
                      aria-label="Orientação do pôster"
                      value={settings.orientation ?? 'retrato'}
                      onValueChange={v => { if (v) setSettings({ orientation: v as Orientation }); }}
                    >
                      <SegmentedControlIndicator />
                      <SegmentedControlItem value="retrato">Vertical</SegmentedControlItem>
                      <SegmentedControlItem value="paisagem">Horizontal</SegmentedControlItem>
                    </SegmentedControl>
                  </div>
                )}
                <Range label="Borda" value={settings.border} min={0} max={60} unit=" mm" onChange={v => setSettings({ border: v })} disabled={matOn(settings)}
                  hint={matOn(settings) ? 'O passe-partout define a margem.' : 'Margem lisa em volta da colagem (0 = sangrado)'} />
                <label className="field field-inline">
                  <span className="field-label">Cor do fundo{matOn(settings) ? '' : ' e da borda'}</span>
                  <input type="color" value={settings.background} onChange={e => setSettings({ background: e.target.value })} />
                </label>
              </section>

              <section className="settings-group" aria-labelledby="aj-mat">
                <div className="row-between">
                  <h3 id="aj-mat" className="group-title">Passe-partout</h3>
                  <Switch label="Usar passe-partout" checked={!!settings.mat} onChange={on => setSettings({ mat: on ? { ...DEFAULT_MAT, frameW: paper(settings).w, frameH: paper(settings).h, windowW: paper(settings).w - 100, windowH: paper(settings).h - 100 } : undefined })} />
                </div>
                {!settings.mat ? (
                  <p className="muted small">Para usar uma moldura comprada pronta: informe a medida da moldura e da janela, e a margem sai impressa no tamanho certo.</p>
                ) : (
                  <>
                    <div className="num-grid">
                      <NumField label="Moldura · largura" unit="cm" value={settings.mat.frameW / 10} onChange={v => setSettings({ mat: { ...settings.mat!, frameW: v * 10 } })} />
                      <NumField label="Moldura · altura" unit="cm" value={settings.mat.frameH / 10} onChange={v => setSettings({ mat: { ...settings.mat!, frameH: v * 10 } })} />
                      <NumField label="Janela · largura" unit="cm" value={settings.mat.windowW / 10} onChange={v => setSettings({ mat: { ...settings.mat!, windowW: v * 10 } })} />
                      <NumField label="Janela · altura" unit="cm" value={settings.mat.windowH / 10} onChange={v => setSettings({ mat: { ...settings.mat!, windowH: v * 10 } })} />
                      <NumField label="Aba da moldura" unit="mm" value={settings.mat.lip} onChange={v => setSettings({ mat: { ...settings.mat!, lip: v } })} hint="Quanto a moldura cobre da borda (3–6 mm)" />
                      <label className="field">
                        <span className="field-label">Cor</span>
                        <input type="color" value={settings.mat.color} onChange={e => setSettings({ mat: { ...settings.mat!, color: e.target.value } })} />
                      </label>
                    </div>
                    {(() => {
                      const st = matStatus(settings.mat)!;
                      return st.ok ? (
                        <p className="muted small" role="status">
                          Papel {fmtCm(settings.mat.frameW)} × {fmtCm(settings.mat.frameH)} cm. Margem impressa de {fmtMm(st.marginX)} mm nas laterais e {fmtMm(st.marginY)} mm em cima e embaixo; depois da aba ficam à vista {fmtMm(st.visibleX)} × {fmtMm(st.visibleY)} mm.
                        </p>
                      ) : <p className="notice notice-error small" role="alert">{st.error} Enquanto isso, o pôster usa o tamanho de cima.</p>;
                    })()}
                  </>
                )}
              </section>

              <section className="settings-group" aria-labelledby="aj-frame">
                <h3 id="aj-frame" className="group-title">Moldura desenhada</h3>
                <div className="chips chips-sm" role="group" aria-label="Estilo da moldura">
                  {FRAME_STYLES.map(f => (
                    <button key={f.id} type="button" className="chip" aria-pressed={(settings.frame?.style ?? 'none') === f.id}
                      onClick={() => setSettings({ frame: f.id === 'none' ? undefined : { style: f.id, color: settings.frame?.style === f.id ? settings.frame.color : f.color, width: settings.frame?.style === f.id ? settings.frame.width : f.width } })}>
                      {f.label}
                    </button>
                  ))}
                </div>
                {frameOn(settings) ? (
                  <>
                    <Range label="Espessura" value={settings.frame!.width} min={2} max={60} unit=" mm" onChange={v => setSettings({ frame: { ...settings.frame!, width: v } })} />
                    <label className="field field-inline">
                      <span className="field-label">Cor da moldura</span>
                      <input type="color" value={settings.frame!.color} onChange={e => setSettings({ frame: { ...settings.frame!, color: e.target.value } })} />
                    </label>
                  </>
                ) : <p className="muted small">Impressa em volta do pôster, para pendurar sem moldura de verdade.</p>}
              </section>

              {!single && <section className="settings-group" aria-labelledby="aj-covers">
                <h3 id="aj-covers" className="group-title">Capas</h3>
                <div className="field">
                  <span className="field-label">Formato</span>
                  <div className="chips chips-sm" role="group" aria-label="Formato das capas">
                    {SHAPES.map(sh => <button key={sh.id} type="button" className="chip" aria-pressed={(settings.shape ?? 'quadrado') === sh.id} onClick={() => setSettings({ shape: sh.id === 'quadrado' ? undefined : sh.id })}>{sh.label}</button>)}
                  </div>
                  <span className="muted small">Capas com formato próprio (no painel da capa) não mudam.</span>
                </div>
                <Range label="Espaço entre capas" value={settings.gap ?? 0} min={0} max={20} unit=" mm" onChange={v => setSettings({ gap: v || undefined })} hint="Com espaço, as capas deixam de se sobrepor" />
                <Range label="Sobreposição" value={(settings.gap ?? 0) > 0 ? 0 : settings.overlap} min={0} max={30} unit="%" onChange={v => setSettings({ overlap: v })} disabled={(settings.gap ?? 0) > 0}
                  hint={(settings.gap ?? 0) > 0 ? 'Desligada enquanto houver espaço entre as capas.' : 'Quanto cada capa avança sobre as vizinhas'} />
                <Range label="Borda das capas" value={settings.coverBorder?.width ?? 0} min={0} max={15} unit=" mm" onChange={v => setSettings({ coverBorder: { color: '#ffffff', radius: 0, ...settings.coverBorder, width: v } })} hint="Filete em volta de cada capa (0 = sem borda)" />
                {(settings.coverBorder?.width ?? 0) > 0 && (
                  <label className="field field-inline">
                    <span className="field-label">Cor da borda das capas</span>
                    <input type="color" value={settings.coverBorder!.color} onChange={e => setSettings({ coverBorder: { ...settings.coverBorder!, color: e.target.value } })} />
                  </label>
                )}
                <Range label="Cantos arredondados" value={settings.coverBorder?.radius ?? 0} min={0} max={20} unit=" mm" onChange={v => setSettings({ coverBorder: { color: '#ffffff', width: 0, ...settings.coverBorder, radius: v } })} />
                <Range label="Sombra" value={settings.shadow} min={0} max={100} unit="%" onChange={v => setSettings({ shadow: v })} hint="Capas com sombra própria não mudam" />
              </section>}

              <section className="settings-group" aria-labelledby="aj-fx">
                <h3 id="aj-fx" className="group-title">Imagem do pôster todo</h3>
                <FxControls fx={settings.fx} onChange={fx => setSettings({ fx })} />
              </section>

              <section className="settings-group" aria-labelledby="aj-tex">
                <h3 id="aj-tex" className="group-title">Textura</h3>
                <div className="chips chips-sm" role="group" aria-label="Textura">
                  {TEXTURES.map(t => (
                    <button key={t.id} type="button" className="chip" title={t.hint || undefined} aria-pressed={(settings.texture?.kind ?? 'none') === t.id}
                      onClick={() => setSettings({ texture: t.id === 'none' ? undefined : { kind: t.id, amount: settings.texture?.amount ?? 40 } })}>
                      {t.label}
                    </button>
                  ))}
                </div>
                {settings.texture && settings.texture.kind !== 'none' && (
                  <Range label="Intensidade" value={settings.texture.amount} min={5} max={100} unit="%" onChange={v => setSettings({ texture: { ...settings.texture!, amount: v } })} />
                )}
              </section>
            </div>
          )}
        </div>
      </aside>

      <main className="pane stage">
        <div className="stage-fit" ref={stageRef} onClick={e => { if (e.target === e.currentTarget) setSelected(null); }}>
          {layout ? (
            <div className="stage-poster" style={{ width: layout.W * scale, height: layout.H * scale }}>
              <div style={{ transform: `scale(${scale})`, transformOrigin: '0 0' }}>
                <Poster layout={layout} items={shown.items} settings={shown.settings} selected={selected} onSelect={selectFromPoster} onMove={moveCover} infoState={infoState} />
              </div>
            </div>
          ) : (
            <div className="notice notice-error stage-msg" role="alert">
              <p>Essas capas não cabem nesse formato. Diminua o tamanho de alguma capa ou troque o formato em Ajustes.</p>
              <button type="button" className="btn btn-sm" onClick={() => setTab('ajustes')}>Abrir Ajustes</button>
            </div>
          )}
        </div>
        <p className="stage-info">
          {single ? (
            first ? <>
              <span>{KINDS.find(k => k.id === settings.kind)!.label} · {first.album.name} · {matOn(settings) ? paper(settings).label : formatLabel(settings.format, isSquare(settings.format) ? 'retrato' : settings.orientation)}</span>
              {infoState === 'loading' && settings.kind !== 'disco' && <span>Buscando faixas no Spotify…</span>}
              {infoState === 'error' && settings.kind !== 'disco' && <span className="warn">Não consegui buscar as faixas no Spotify · <button type="button" className="link-btn" onClick={() => fetchInfo(first.album.id)}>tentar de novo</button></span>}
            </> : <span>Pôster vazio: adicione uma capa pela busca à esquerda.</span>
          ) : items.length ? (
            <>
              <span>{items.length} capas · {matOn(settings) ? paper(settings).label : formatLabel(settings.format, isSquare(settings.format) ? 'retrato' : settings.orientation)}{layout && ` · grade ${layout.cols}×${layout.rows}`} · {settings.preset === 'custom' ? 'personalizado' : PRESETS[settings.preset].label.toLowerCase()}, sorteio nº {settings.seed}</span>
              {pinned > 0 && (
                <span>
                  {pinned === items.length ? 'Todas as capas com lugar fixo' : `${pinned} ${pinned === 1 ? 'capa' : 'capas'} com lugar fixo`} ·{' '}
                  <button type="button" className="link-btn" onClick={() => unpin('all')}>rearrumar automaticamente</button>
                </span>
              )}
              {layout && layout.minVisible < 0.3 && <span className="warn">Uma capa está com só {Math.round(layout.minVisible * 100)}% à mostra: sorteie de novo ou diminua a sobreposição</span>}
            </>
          ) : <span>Pôster vazio: adicione capas pela busca à esquerda.</span>}
        </p>
      </main>

      {sel && selected !== null && (
        <aside className="pane detail" aria-label="Capa selecionada">
          <header className="detail-head">
            <h2>Capa selecionada</h2>
            <button type="button" className="icon" onClick={() => setSelected(null)} aria-label="Fechar (Esc)" title="Fechar (Esc)">×</button>
          </header>
          <div className="detail-body">
            <CoverCrop
              item={sel}
              onChange={crop => setCrop(selected, crop)}
              title={
                <div className="detail-title">
                  <h3>{sel.album.name}</h3>
                  <p>{sel.album.artists.join(', ')}{sel.album.year ? ` · ${sel.album.year}` : ''}</p>
                  <p className="small">Nº {selected + 1} no pôster{lowRes[sel.album.id] ? ' · ' : ''}{lowRes[sel.album.id] && <span className="tag tag-warn">baixa resolução</span>}</p>
                </div>
              }
            />
            {!single && <section className="card" aria-label="Formato">
              <span className="card-title">Formato</span>
              <div className="chips chips-sm" role="group" aria-label="Formato desta capa">
                <button type="button" className="chip" aria-pressed={!sel.shape} onClick={() => setItem(selected, { shape: undefined })}>Igual ao pôster</button>
                {SHAPES.map(sh => <button key={sh.id} type="button" className="chip" aria-pressed={sel.shape === sh.id} onClick={() => setItem(selected, { shape: sh.id })}>{sh.label}</button>)}
              </div>
            </section>}
            {!single && <section className="card" aria-label="Tamanho">
              <div className="row-between">
                <span className="card-title">Tamanho</span>
                <output className="small tabular muted">{sizeName(sel.scale)} · {sel.scale}%</output>
              </div>
              <div className="chips chips-sm size-chips" role="group" aria-label="Tamanhos prontos">
                {SIZES.map(z => (
                  <button key={z.id} type="button" className="chip" aria-pressed={sel.scale === z.scale} onClick={() => setCoverScale(selected, z.scale)} title={`${z.id} · ${z.scale}%: ${z.hint}`}>{z.id}</button>
                ))}
              </div>
              <label className="field">
                <span className="sr-only">Tamanho em porcentagem</span>
                <input
                  type="range"
                  min={SCALE.min}
                  max={SCALE.max}
                  step={SCALE.step}
                  value={sel.scale}
                  aria-valuetext={`${sel.scale}%, ${sizeName(sel.scale).replace('–', ' a ')}`}
                  style={rangeFill(sel.scale, SCALE.min, SCALE.max)}
                  onChange={e => setCoverScale(selected, Number(e.target.value))}
                />
                <span className="hint">PP 50% · P 100% · M 200% · G 300% · GG 400%. O controle vai de 25 em 25% entre eles.</span>
              </label>
            </section>}
            <section className="card" aria-label="Imagem desta capa">
              <span className="card-title">Imagem</span>
              <FxControls fx={sel.fx} onChange={fx => setItem(selected, { fx })} />
              {!fxIsDefault(settings.fx) && <span className="hint">Soma com os ajustes do pôster todo (Ajustes › Imagem).</span>}
            </section>
            {!single && <><section className="card" aria-label="Girar e espelhar">
              <span className="card-title">Girar e espelhar</span>
              <Range label="Inclinação" value={sel.tilt ?? 0} min={-15} max={15} unit="°" onChange={v => setItem(selected, { tilt: v || undefined })} />
              <div className="row-gap">
                <button type="button" className="btn btn-sm" onClick={() => setItem(selected, { rot90: (((sel.rot90 ?? 0) + 90) % 360 || undefined) as Item['rot90'] })}>Girar 90°{sel.rot90 ? ` (${sel.rot90}°)` : ''}</button>
                <button type="button" className="btn btn-sm" aria-pressed={!!sel.flip} onClick={() => setItem(selected, { flip: !sel.flip || undefined })}>{sel.flip ? 'Espelhada ✓' : 'Espelhar'}</button>
                <button type="button" className="btn btn-sm btn-ghost" disabled={!sel.tilt && !sel.rot90 && !sel.flip} onClick={() => setItem(selected, { tilt: undefined, rot90: undefined, flip: undefined })}>Restaurar</button>
              </div>
            </section>
            <section className="card" aria-label="Sombra e opacidade">
              <div className="row-between">
                <span className="card-title">Sombra igual ao pôster</span>
                <Switch label="Sombra igual à do pôster" checked={sel.shadow === undefined} onChange={on => setItem(selected, { shadow: on ? undefined : settings.shadow })} />
              </div>
              {sel.shadow !== undefined && <Range label="Sombra desta capa" value={sel.shadow} min={0} max={100} unit="%" onChange={v => setItem(selected, { shadow: v })} />}
              <Range label="Opacidade" value={sel.opacity ?? 100} min={10} max={100} unit="%" onChange={v => setItem(selected, { opacity: v === 100 ? undefined : v })} />
            </section>
            <section className="card" aria-label="Posição">
              <span className="row-between"><span className="card-title">Posição</span><span className="small muted">{sel.pos ? 'fixa' : 'automática'}</span></span>
              <span className="hint">Arraste a capa no pôster para qualquer lugar do quadro: ela gruda nas linhas de alinhamento (segure Alt para soltar livre). Com a capa selecionada, as setas também movem (Shift move mais). Adicionar, remover ou mudar o tamanho de uma capa não mexe nas outras.</span>
              <button type="button" className="btn btn-sm" style={{ justifySelf: 'start' }} disabled={!sel.pos} onClick={() => unpin(selected)}>Voltar ao lugar automático</button>
            </section>
            <section className="card" aria-label="Camada">
              <span className="card-title">Camada</span>
              <div className="row-gap">
                <button type="button" className="btn btn-sm" onClick={() => shiftLayer(selected, 1)} disabled={!layout || !canMoveLayer(items, layout.covers, selected, 1)}>Subir camada</button>
                <button type="button" className="btn btn-sm" onClick={() => shiftLayer(selected, -1)} disabled={!layout || !canMoveLayer(items, layout.covers, selected, -1)}>Descer camada</button>
              </div>
              <span className="hint">Passa por cima (ou por baixo) da próxima capa que encosta nesta.</span>
            </section></>}
            <div className="detail-actions">
              <button type="button" className="btn" onClick={swapSearch}>Trocar por outra</button>
              <button type="button" className="btn btn-danger" onClick={() => remove(selected)}>Remover do pôster</button>
            </div>
          </div>
        </aside>
      )}

      {toast && (
        <div className="toast" role="status">
          <span>{toast.msg}</span>
          <button type="button" className="btn btn-sm" onClick={undo}>Desfazer</button>
        </div>
      )}
    </div>
  );
}

const SHAPES: { id: CoverShape; label: string }[] = [
  { id: 'quadrado', label: 'Quadrado' },
  { id: 'disco', label: 'Disco' },
  { id: 'caixa', label: 'Disco na caixa' },
];

function Range({ label, value, min, max, unit, hint, step = 1, disabled, onChange }: { label: string; value: number; min: number; max: number; unit: string; hint?: string; step?: number; disabled?: boolean; onChange: (v: number) => void }) {
  return (
    <label className={disabled ? 'field is-disabled' : 'field'}>
      <span className="row-between"><span className="field-label">{label}</span><span className="small tabular">{value > 0 && min < 0 ? '+' : ''}{value}{unit}</span></span>
      <input type="range" min={min} max={max} step={step} value={value} disabled={disabled} style={rangeFill(value, min, max)} onChange={e => onChange(Number(e.target.value))} />
      {hint && <span className="muted small">{hint}</span>}
    </label>
  );
}

/** Liga/desliga no estilo do Spotify. */
function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} title={label} className="switch" onClick={() => onChange(!checked)}>
      <span className="switch-knob" />
    </button>
  );
}

/** Campo numérico com unidade; aceita vírgula. */
function NumField({ label, unit, value, hint, onChange }: { label: string; unit: string; value: number; hint?: string; onChange: (v: number) => void }) {
  const [text, setText] = useState(String(value).replace('.', ','));
  useEffect(() => { setText(t => (Number(t.replace(',', '.')) === value ? t : String(value).replace('.', ','))); }, [value]);
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <span className="num-input">
        <input
          inputMode="decimal"
          value={text}
          onChange={e => {
            setText(e.target.value);
            const v = Number(e.target.value.replace(',', '.'));
            if (e.target.value.trim() && Number.isFinite(v) && v >= 0) onChange(Math.round(v * 10) / 10);
          }}
        />
        <span className="muted small">{unit}</span>
      </span>
      {hint && <span className="muted small">{hint}</span>}
    </label>
  );
}

/** Brilho, contraste, saturação, preto e branco e tom; usado no pôster todo e em cada capa. */
function FxControls({ fx, onChange }: { fx?: Fx; onChange: (fx: Fx | undefined) => void }) {
  const v = { brightness: 100, contrast: 100, saturate: 100, gray: 0, tone: 'none' as Tone, ...fx };
  const set = (patch: Partial<Fx>) => { const next = { ...v, ...patch }; onChange(fxIsDefault(next) ? undefined : next); };
  return (
    <div className="fx">
      <Range label="Brilho" value={v.brightness} min={50} max={150} unit="%" onChange={x => set({ brightness: x })} />
      <Range label="Contraste" value={v.contrast} min={50} max={150} unit="%" onChange={x => set({ contrast: x })} />
      <Range label="Saturação" value={v.saturate} min={0} max={200} unit="%" onChange={x => set({ saturate: x })} />
      <Range label="Preto e branco" value={v.gray} min={0} max={100} unit="%" onChange={x => set({ gray: x })} />
      <div className="field">
        <span className="field-label">Tom</span>
        <div className="chips chips-sm" role="group" aria-label="Tom">
          {TONES.map(t => <button key={t.id} type="button" className="chip" aria-pressed={v.tone === t.id} onClick={() => set({ tone: t.id })}>{t.label}</button>)}
        </div>
      </div>
      <button type="button" className="btn btn-sm btn-ghost fx-reset" disabled={fxIsDefault(fx)} onClick={() => onChange(undefined)}>Restaurar imagem</button>
    </div>
  );
}

const fmtCm = (mm: number) => (mm / 10).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const fmtMm = (mm: number) => mm.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/** Miniatura esquemática de cada modelo de layout. */
function PresetThumb({ id }: { id: PresetId }) {
  const blocks: Record<PresetId, [number, number, number][]> = {
    destaques: [[1, 2, 2], [3, 0, 2], [0, 5, 2], [3, 4, 2], [0, 0, 1]],
    gigante: [[0, 2, 3]],
    uniforme: [],
    mosaico: [[1, 2, 3], [0, 0, 2], [3, 5, 2], [0, 5, 2]],
  };
  const cell = 9;
  return (
    <svg className="preset-thumb" viewBox={`0 0 ${5 * cell} ${7 * cell}`} aria-hidden>
      {Array.from({ length: 35 }, (_, k) => <rect key={k} x={(k % 5) * cell + 0.5} y={Math.floor(k / 5) * cell + 0.5} width={cell - 1} height={cell - 1} rx={1} className="pt-cell" />)}
      {blocks[id].map(([x, y, s], k) => <rect key={'b' + k} x={x * cell + 0.5} y={y * cell + 0.5} width={s * cell - 1} height={s * cell - 1} rx={1} className={k === 0 ? 'pt-big pt-first' : 'pt-big'} />)}
    </svg>
  );
}
