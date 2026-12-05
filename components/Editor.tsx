'use client';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import Poster from './Poster';
import CoverSearch from './CoverSearch';
import ThemeSwitch from './ThemeSwitch';
import CoverCrop from './CoverCrop';
import { CoverListHandle, CoverListItem, CoverListRoot } from './CoverListParts';
import type { Album, Config, Crop, Item, Orientation, PosterFormat, PresetId, Ranking, Settings } from '@/lib/types';
import { computeLayout, FORMATS, formatLabel, hdUrl, isSquare, PRESETS, SCALE } from '@/lib/layout';
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from '@ui-sdk/react/segmented-control';

type Tab = 'capas' | 'layout' | 'ajustes';
type Toast = { msg: string; undo: Config } | null;
type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export default function Editor({ initial, ranking, initialMtime, saved }: { initial: Config; ranking: Ranking; initialMtime: number; saved: boolean }) {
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
    setItems(list => list.map((it, k) => (k === i ? { album: it.album, scale: it.scale, ...(crop ? { crop } : {}) } : it)), undefined, false);
  const setCoverScale = (i: number, scale: number) => setItems(list => list.map((it, k) => (k === i ? { ...it, scale } : it)));
  const reorderTo = (ids: string[]) => {
    const selectedId = selected === null ? null : items[selected]?.album.id;
    const byId = new Map(items.map(it => [it.album.id, it]));
    setItems(() => ids.map(id => byId.get(id)!).filter(Boolean), undefined, false);
    if (selectedId) setSelected(ids.indexOf(selectedId));
  };
  const remove = (i: number) => {
    const name = items[i].album.name;
    setItems(list => list.filter((_, k) => k !== i), `“${name}” saiu do poster`, false);
    setSelected(null);
  };
  const pick = (album: Album) => {
    const existing = items.findIndex(it => it.album.id === album.id);
    if (selected === null) {
      if (existing >= 0) return;
      const scale = settings.preset === 'custom' ? 100 : PRESETS[settings.preset].scale(items.length);
      setItems(list => [...list, { album, scale }], `“${album.name}” entrou na posição ${items.length + 1}`, false);
      return;
    }
    const i = selected;
    if (existing === i) return;
    if (existing >= 0) {
      setItems(list => { const n = [...list]; [n[i], n[existing]] = [n[existing], n[i]]; return n; }, `Capas ${i + 1} e ${existing + 1} trocaram de lugar`, false);
    } else {
      const old = items[i].album.name;
      setItems(list => list.map((it, k) => (k === i ? { album, scale: it.scale } : it)), `“${old}” trocada por “${album.name}”`, false);
    }
  };
  const applyPreset = (id: PresetId) =>
    update(c => ({ items: c.items.map((it, i) => ({ ...it, scale: PRESETS[id].scale(i) })), settings: { ...c.settings, preset: id } }));
  const reroll = () => setSettings({ seed: Math.floor(Math.random() * 1e6) });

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
      const res = await fetch('/api/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(config) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      mtime.current = data.mtime;
      setChanges(0);
      setSave('saved');
      setStale(false);
    } catch {
      setSave('error');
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
        const { mtime: m } = await (await fetch('/api/config')).json();
        if (m && m > mtime.current + 1) setStale(true);
      } catch { /* sem rede local: ignora */ }
    };
    window.addEventListener('focus', check);
    return () => window.removeEventListener('focus', check);
  }, []);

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
    const fit = () => setScale(Math.min((el.clientWidth - 48) / layout.W, (el.clientHeight - 96) / layout.H));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [layout?.W, layout?.H, layout]);

  const selectFromPoster = (i: number) => { setSelected(s => (s === i ? null : i)); setTab('capas'); };
  const lowCount = items.filter(it => lowRes[it.album.id]).length;

  return (
    <div className="app">
      <aside className="sidebar">
        <header className="side-head">
          <div>
            <h1>Poster</h1>
            <p className="muted small" aria-live="polite">
              {save === 'saving' ? 'Salvando…' : save === 'error' ? '' : changes ? `${changes} ${changes === 1 ? 'alteração não salva' : 'alterações não salvas'}` : 'Tudo salvo'}
            </p>
          </div>
          <div className="head-actions">
            <a className="btn" href="/print" target="_blank" rel="noopener" title={changes ? 'A impressão usa a última versão salva' : undefined}>Imprimir</a>
            <button type="button" className="btn btn-primary btn-save" onClick={doSave} disabled={save === 'saving'}>
              {changes > 0 && save !== 'saving' && <span className="dot" aria-hidden />}
              {save === 'saving' ? 'Salvando…' : save === 'saved' && !changes ? 'Salvo ✓' : 'Salvar'}
            </button>
          </div>
        </header>

        {save === 'error' && (
          <div className="notice notice-error" role="alert">
            <p>Não consegui salvar o poster.json.</p>
            <button type="button" className="btn" onClick={doSave}>Tentar de novo</button>
          </div>
        )}
        {stale && (
          <div className="notice" role="status">
            <p>O poster foi salvo em outro lugar depois que você abriu esta página.</p>
            <div className="row-gap">
              <button type="button" className="btn" onClick={() => location.reload()}>Recarregar (perde o que não salvou)</button>
              <button type="button" className="btn btn-ghost" onClick={() => setStale(false)}>Manter o meu</button>
            </div>
          </div>
        )}

        <nav className="tabs" role="tablist">
          {(['capas', 'layout', 'ajustes'] as Tab[]).map(t => (
            <button key={t} role="tab" type="button" aria-selected={tab === t} onClick={() => { setTab(t); if (t !== 'capas') setSelected(null); }}>
              {t === 'capas' ? `Capas · ${items.length}` : t === 'layout' ? 'Layout' : 'Ajustes'}
            </button>
          ))}
        </nav>

        <div className="side-body">
          {tab === 'capas' && (
            <>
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
                        <img src={it.album.image} alt="" width={40} height={40} draggable={false} />
                        <span className="item-text">
                          <b className="clamp2">{it.album.name}</b>
                          <span className="muted clamp1">{it.album.artists.join(', ')}</span>
                          {lowRes[it.album.id] && <span className="tag tag-warn">baixa resolução</span>}
                        </span>
                      </button>
                      <label className="item-scale" title="Tamanho da capa">
                        <input
                          type="range"
                          min={SCALE.min}
                          max={SCALE.max}
                          step={SCALE.step}
                          value={it.scale}
                          aria-label={`Tamanho de ${it.album.name}`}
                          aria-valuetext={`${it.scale}%`}
                          onChange={e => setCoverScale(i, Number(e.target.value))}
                        />
                        <output>{it.scale}%</output>
                      </label>
                      <button type="button" className="icon" onClick={() => remove(i)} aria-label={`Remover ${it.album.name}`}>×</button>
                    </CoverListItem>
                  );
                })}
              </CoverListRoot>
              {!items.length && <p className="empty">O poster está vazio. Adicione capas pela busca abaixo.</p>}
              <hr />
              {selected !== null && items[selected] && (
                <section className="crop-panel" aria-label="Área da capa">
                  <h3 className="small">Área da capa · <span className="muted">{items[selected].album.name}</span></h3>
                  <CoverCrop item={items[selected]} onChange={crop => setCrop(selected, crop)} />
                  <hr />
                </section>
              )}
              {selected !== null && (
                <div className="row-between">
                  <span className="small">Trocando: <b>{items[selected]?.album.name}</b></span>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelected(null)}>Adicionar em vez de trocar</button>
                </div>
              )}
              <CoverSearch items={items} ranking={ranking} target={selected} onPick={pick} />
            </>
          )}

          {tab === 'layout' && (
            <>
              <div className="presets">
                {(Object.keys(PRESETS) as PresetId[]).map(id => (
                  <button key={id} type="button" className="preset" aria-pressed={settings.preset === id} onClick={() => applyPreset(id)}>
                    <PresetThumb id={id} />
                    <b>{PRESETS[id].label}</b>
                    <span className="muted small">{PRESETS[id].hint}</span>
                  </button>
                ))}
              </div>
              {settings.preset === 'custom' && <p className="muted small">Personalizado: você mudou o tamanho de alguma capa. Escolher um modelo acima refaz todos os tamanhos.</p>}
              <button type="button" className="btn btn-block" onClick={reroll}>Sortear outra arrumação</button>
              <p className="muted small">Sorteio nº {settings.seed}. As capas e os tamanhos continuam; só muda onde cada uma fica.</p>
            </>
          )}

          {tab === 'ajustes' && (
            <div className="settings">
              <label className="field">
                <span className="field-label">Tamanho do poster</span>
                <select value={settings.format} onChange={e => setSettings({ format: e.target.value as PosterFormat })}>
                  {(Object.keys(FORMATS) as PosterFormat[]).map(f => <option key={f} value={f}>{formatLabel(f, settings.orientation)}</option>)}
                </select>
              </label>
              {!isSquare(settings.format) && (
                <div className="field">
                  <span className="field-label">Orientação</span>
                  <SegmentedControl
                    aria-label="Orientação do poster"
                    value={settings.orientation ?? 'retrato'}
                    onValueChange={v => { if (v) setSettings({ orientation: v as Orientation }); }}
                  >
                    <SegmentedControlIndicator />
                    <SegmentedControlItem value="retrato">Vertical</SegmentedControlItem>
                    <SegmentedControlItem value="paisagem">Horizontal</SegmentedControlItem>
                  </SegmentedControl>
                </div>
              )}
              <Range label="Sobreposição" value={settings.overlap} min={0} max={30} unit="%" onChange={v => setSettings({ overlap: v })} hint="Quanto cada capa avança sobre as vizinhas" />
              <Range label="Sombra" value={settings.shadow} min={0} max={100} unit="%" onChange={v => setSettings({ shadow: v })} />
              <Range label="Borda" value={settings.border} min={0} max={60} unit=" mm" onChange={v => setSettings({ border: v })} hint="Margem lisa em volta da colagem (0 = sangrado)" />
              <label className="field field-inline">
                <span className="field-label">Cor da borda e do fundo</span>
                <input type="color" value={settings.background} onChange={e => setSettings({ background: e.target.value })} />
              </label>
              <hr />
              <div className="field">
                <span className="field-label">Tema do editor</span>
                <ThemeSwitch />
                <span className="muted small">Muda só a interface; o poster continua igual.</span>
              </div>
            </div>
          )}
        </div>
      </aside>

      <main className="stage" ref={stageRef} onClick={e => { if (e.target === e.currentTarget) setSelected(null); }}>
        {layout ? (
          <>
            <div className="stage-poster" style={{ width: layout.W * scale, height: layout.H * scale }}>
              <div style={{ transform: `scale(${scale})`, transformOrigin: '0 0' }}>
                <Poster layout={layout} items={shown.items} settings={shown.settings} selected={selected} onSelect={selectFromPoster} />
              </div>
            </div>
            <p className="stage-info muted small">
              {items.length} capas · {formatLabel(settings.format, isSquare(settings.format) ? 'retrato' : settings.orientation)} · grade {layout.cols}×{layout.rows}
              {layout.minVisible < 0.3 && <span className="warn"> · uma capa está com só {Math.round(layout.minVisible * 100)}% à mostra: sorteie de novo ou diminua a sobreposição</span>}
            </p>
          </>
        ) : (
          <div className="notice notice-error stage-msg">
            <p>Essas capas não cabem nesse formato. Diminua o tamanho de alguma (G → M) ou troque o formato.</p>
          </div>
        )}
      </main>

      {toast && (
        <div className="toast" role="status">
          <span>{toast.msg}</span>
          <button type="button" className="btn btn-sm" onClick={undo}>Desfazer</button>
        </div>
      )}
    </div>
  );
}

function Range({ label, value, min, max, unit, hint, onChange }: { label: string; value: number; min: number; max: number; unit: string; hint?: string; onChange: (v: number) => void }) {
  return (
    <label className="field">
      <span className="row-between"><span className="field-label">{label}</span><span className="small tabular">{value}{unit}</span></span>
      <input type="range" min={min} max={max} value={value} onChange={e => onChange(Number(e.target.value))} />
      {hint && <span className="muted small">{hint}</span>}
    </label>
  );
}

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
