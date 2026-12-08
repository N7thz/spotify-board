'use client';
import { useEffect, useRef, useState } from 'react';
import type { CoverShape, Item, Settings } from '@/lib/types';
import { area, clampPos, cropBox, hdUrl, paper, stackRanks, type Layout } from '@/lib/layout';
import { caseBackUrl, caseFrontUrl, DISC_IN_CASE, discOverlayUrl } from '@/lib/disc';
import { discAssets, discHole, drawSingle, isSingle, loadCoverImage, loadFonts, withInfo, type InfoState } from '@/lib/scene';
import { coverAngle, coverBox, coverFilter, coverShadow, frameOn, marginColor, TEXTURE_BLEND, textureUrl } from '@/lib/look';

type Props = {
  layout: Layout;
  items: Item[];
  settings: Settings;
  hd?: boolean; // capas em resolução original (para imprimir)
  selected?: number | null;
  onSelect?: (i: number) => void;
  /** capa solta num lugar novo: centro em fração da área da colagem (0–1) */
  onMove?: (i: number, pos: { x: number; y: number }) => void;
  /** pôsteres de um álbum só: a ficha do Spotify ainda está chegando ou falhou */
  infoState?: InfoState;
};

type Drag = { i: number; px: number; py: number; k: number; dx: number; dy: number; moved: boolean; gx: number[]; gy: number[] };

const SNAP_PX = 6; // distância (px da tela) em que a capa gruda numa linha
const EDGES = [0, 0.5, 1]; // borda inicial, centro e borda final da capa

export default function Poster({ layout, items, settings, hd, selected = null, onSelect, onMove, infoState = 'ok' }: Props) {
  const shadowCss = (v: number) => (v ? `0 0 ${8 + v / 6}px rgba(0,0,0,${(v / 100) * 0.85})` : 'none');
  const pxPerMm = layout.W / paper(settings).w;
  const gapPx = (settings.gap ?? 0) * pxPerMm;
  const cb = settings.coverBorder && settings.coverBorder.width > 0 ? settings.coverBorder : null;
  const radiusPx = (settings.coverBorder?.radius ?? 0) * pxPerMm;
  const rank = stackRanks(items);
  const root = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const justDragged = useRef(false);
  // depois de soltar, a capa fica onde caiu até o layout novo chegar (sem voltar ao lugar antigo por um instante)
  const [dropped, setDropped] = useState<{ i: number; at: { x: number; y: number } } | null>(null);
  useEffect(() => setDropped(null), [layout]);
  const { w, h } = area(layout);

  const center = (i: number, dx = 0, dy = 0) => {
    const c = layout.covers.find(c => c.i === i)!;
    return clampPos({ x: (c.x + c.s / 2 + dx) / w, y: (c.y + c.s / 2 + dy) / h });
  };

  /** Gruda a capa arrastada nas bordas e centros do quadro e das outras capas; devolve o deslocamento e as linhas que batem. */
  const snap = (i: number, dx: number, dy: number, tol: number) => {
    const c = layout.covers.find(c => c.i === i)!;
    const others = layout.covers.filter(o => o.i !== i && items[o.i]);
    const tx = [0, w / 2, w, ...others.flatMap(o => EDGES.map(f => o.x + o.s * f))];
    const ty = [0, h / 2, h, ...others.flatMap(o => EDGES.map(f => o.y + o.s * f))];
    const axis = (start: number, targets: number[]) => {
      let best = 0, dist = tol + 1;
      for (const f of EDGES) for (const t of targets) {
        const d = t - (start + c.s * f);
        if (Math.abs(d) < Math.abs(dist)) { dist = d; best = d; }
      }
      const shift = Math.abs(dist) <= tol ? best : 0;
      const lines = shift || Math.abs(dist) <= tol
        ? [...new Set(targets.filter(t => EDGES.some(f => Math.abs(t - (start + shift + c.s * f)) < 0.5)).map(t => Math.round(t * 10) / 10))]
        : [];
      return { shift, lines };
    };
    const X = axis(c.x + dx, tx), Y = axis(c.y + dy, ty);
    return { dx: dx + X.shift, dy: dy + Y.shift, gx: X.lines, gy: Y.lines };
  };

  const onPointerDown = (e: React.PointerEvent, i: number) => {
    if (!onMove || e.button !== 0) return;
    // o poster aparece reduzido no palco: px da tela → px do poster
    justDragged.current = false;
    const k = layout.W / (root.current?.getBoundingClientRect().width || layout.W);
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ i, px: e.clientX, py: e.clientY, k, dx: 0, dy: 0, moved: false, gx: [], gy: [] });
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const sx = e.clientX - drag.px, sy = e.clientY - drag.py;
    const moved = drag.moved || Math.hypot(sx, sy) > 4;
    if (!moved) return;
    // Alt solta a capa livre, sem grudar nas linhas
    const snapped = e.altKey ? { dx: sx * drag.k, dy: sy * drag.k, gx: [], gy: [] } : snap(drag.i, sx * drag.k, sy * drag.k, SNAP_PX * drag.k);
    setDrag({ ...drag, ...snapped, moved });
  };
  const onPointerUp = () => {
    if (!drag) return;
    if (drag.moved && onMove) {
      const at = center(drag.i, drag.dx, drag.dy);
      setDropped({ i: drag.i, at });
      onMove(drag.i, at);
      justDragged.current = true; // o click que vem depois do arraste não seleciona/desseleciona
    }
    setDrag(null);
  };
  const onKeyDown = (e: React.KeyboardEvent, i: number) => {
    const step = e.shiftKey ? 0.05 : 0.01;
    const m: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (!onMove || !m[e.key]) return;
    e.preventDefault();
    const p = center(i);
    onMove(i, clampPos({ x: p.x + m[e.key][0], y: p.y + m[e.key][1] }));
  };

  return (
    <div ref={root} className="poster" style={{ width: layout.W, height: layout.H, background: marginColor(settings) }}>
      <div className="poster-inner" style={{ left: layout.inset, right: layout.inset, top: layout.insetY, bottom: layout.insetY, background: settings.background }}>
        {isSingle(settings) && items[0] && (
          <SingleCanvas w={w} h={h} item={items[0]} settings={settings} state={infoState} scale={hd ? (150 / 25.4) / pxPerMm : undefined} />
        )}
        {isSingle(settings) && !items[0] && <p className="poster-empty">Adicione uma capa: o pôster mostra a nº 1 da lista.</p>}
        {!isSingle(settings) && layout.covers.map(c => {
          const it = items[c.i];
          if (!it) return null;
          const label = `${c.i + 1}. ${it.album.name} — ${it.album.artists.join(', ')}`;
          const dragging = drag?.i === c.i && drag.moved;
          // enquanto arrasta, o centro fica preso ao quadro como no lugar final
          const at = dragging ? center(c.i, drag.dx, drag.dy) : dropped?.i === c.i ? dropped.at : null;
          const b = coverBox(at ? { x: at.x * w - c.s / 2, y: at.y * h - c.s / 2, s: c.s } : c, gapPx);
          const angle = coverAngle(it);
          const shape: CoverShape = it.shape ?? settings.shape ?? 'quadrado';
          const style: React.CSSProperties = {
            left: b.x, top: b.y, width: b.s, height: b.s, zIndex: 1000 - (rank[c.i] ?? c.i),
            boxShadow: shadowCss(coverShadow(settings, it)),
            ...(angle ? { transform: `rotate(${angle}deg)` } : {}),
            ...(it.opacity !== undefined && it.opacity < 100 ? { opacity: it.opacity / 100 } : {}),
            ...(cb && shape !== 'caixa' ? { border: `${cb.width * pxPerMm}px solid ${cb.color}`, background: cb.color } : {}),
            ...(radiusPx && shape === 'quadrado' ? { borderRadius: radiusPx } : {}),
          };
          const shapeCls = shape === 'disco' ? ' is-disc' : shape === 'caixa' ? ' is-case' : '';
          const filter = coverFilter(settings, it);
          const imgFx: React.CSSProperties = { ...(filter !== 'none' ? { filter } : {}), ...(it.flip ? { transform: 'scaleX(-1)' } : {}) };
          const box = cropBox(it.crop);
          const img = (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              style={box.side < 1 ? { position: 'absolute', width: `${100 / box.side}%`, height: `${100 / box.side}%`, left: `${(-box.left / box.side) * 100}%`, top: `${(-box.top / box.side) * 100}%`, ...imgFx } : imgFx}
              src={hd ? hdUrl(it.album.image) : it.album.image}
              alt={onSelect ? '' : label}
              draggable={false}
              onError={e => { if (hd && e.currentTarget.src !== it.album.image) e.currentTarget.src = it.album.image; }}
            />
          );
          // disco: a capa recortada em círculo com miolo e brilho; caixa: o disco dentro da caixinha de acrílico
          const overlay = <img className="disc-overlay" src={discOverlayUrl(settings.background)} alt="" draggable={false} />;
          const body = shape === 'disco' ? <>{img}{overlay}</> : shape === 'caixa' ? (
            <>
              <img className="case-layer" src={caseBackUrl()} alt="" draggable={false} />
              <span className="disc-wrap" style={{ left: `${(DISC_IN_CASE.cx - DISC_IN_CASE.d / 2) * 100}%`, top: `${(DISC_IN_CASE.cy - DISC_IN_CASE.d / 2) * 100}%`, width: `${DISC_IN_CASE.d * 100}%`, height: `${DISC_IN_CASE.d * 100}%` }}>{img}{overlay}</span>
              <img className="case-layer" src={caseFrontUrl()} alt="" draggable={false} />
            </>
          ) : img;
          if (!onSelect) return <div key={c.i} className={'cover' + shapeCls} style={style}>{body}</div>;
          const state = (selected === null ? '' : selected === c.i ? ' is-selected' : ' is-dimmed') + (dragging ? ' is-dragging' : '') + (onMove ? ' is-movable' : '');
          return (
            <button
              key={c.i}
              type="button"
              className={'cover cover-btn' + shapeCls + state}
              style={style}
              onClick={() => { if (justDragged.current) { justDragged.current = false; return; } onSelect(c.i); }}
              onPointerDown={e => onPointerDown(e, c.i)}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={() => setDrag(null)}
              onKeyDown={e => onKeyDown(e, c.i)}
              aria-label={`Selecionar ${label}`}
              aria-pressed={selected === c.i}
              aria-describedby={onMove ? 'cover-move-hint' : undefined}
            >
              {body}
              <span className="cover-num">{c.i + 1}</span>
            </button>
          );
        })}
        {drag?.moved && (() => {
          // contorno por cima de tudo: a capa continua na camada dela, mas dá para ver onde está indo
          const c = layout.covers.find(c => c.i === drag.i);
          const at = center(drag.i, drag.dx, drag.dy);
          if (!c || !items[c.i]) return null;
          return (
            // eslint-disable-next-line @next/next/no-img-element
            <div className="drag-ghost" aria-hidden style={{ left: at.x * w - c.s / 2, top: at.y * h - c.s / 2, width: c.s, height: c.s, '--guide-w': `${2 * drag.k}px` } as React.CSSProperties}><img src={items[c.i].album.image} alt="" draggable={false} /></div>
          );
        })()}
        {drag?.moved && (
          <div className="guides" aria-hidden style={{ '--guide-w': `${1.5 * drag.k}px` } as React.CSSProperties}>
            {drag.gx.map(x => <span key={'x' + x} className="guide guide-v" style={{ left: x }} />)}
            {drag.gy.map(y => <span key={'y' + y} className="guide guide-h" style={{ top: y }} />)}
          </div>
        )}
      </div>
      {settings.texture && settings.texture.kind !== 'none' && settings.texture.amount > 0 && (
        <div
          className="poster-texture"
          aria-hidden
          style={{ backgroundImage: `url("${textureUrl(settings.texture.kind, layout.W, layout.H)}")`, mixBlendMode: TEXTURE_BLEND[settings.texture.kind], opacity: settings.texture.amount / 100 }}
        />
      )}
      {frameOn(settings) && <PosterFrame settings={settings} px={settings.frame!.width * pxPerMm} />}
      {onMove && <span id="cover-move-hint" hidden>Arraste ou use as setas para mover a capa (Shift move mais). Ao arrastar, a capa gruda nas linhas de alinhamento; segure Alt para soltar livre.</span>}
    </div>
  );
}

/** Moldura desenhada por cima da borda do papel (a mesma receita do canvas em app/print/export.ts). */
function PosterFrame({ settings, px }: { settings: Settings; px: number }) {
  const f = settings.frame!;
  const mc = marginColor(settings);
  let style: React.CSSProperties;
  if (f.style === 'dupla') {
    const a = px * 0.36, g = px * 0.28;
    style = { boxShadow: `inset 0 0 0 ${a}px ${f.color}, inset 0 0 0 ${a + g}px ${mc}, inset 0 0 0 ${px}px ${f.color}` };
  } else if (f.style === 'galeria') {
    style = { boxShadow: `inset 0 0 0 ${px}px ${f.color}, inset 0 0 0 ${px + 1.5}px rgba(0,0,0,.18)` };
  } else if (f.style === 'madeira') {
    style = {
      border: `${px}px solid transparent`,
      background: `repeating-linear-gradient(97deg, ${f.color} 0 7px, color-mix(in srgb, ${f.color} 78%, #000) 7px 9px, color-mix(in srgb, ${f.color} 88%, #fff) 9px 15px) border-box`,
      mask: 'linear-gradient(#000 0 0) padding-box exclude, linear-gradient(#000 0 0) border-box',
      WebkitMask: 'linear-gradient(#000 0 0) padding-box, linear-gradient(#000 0 0) border-box',
      WebkitMaskComposite: 'xor',
      boxShadow: `inset 0 0 0 1.5px rgba(0,0,0,.35)`,
    };
  } else {
    style = { boxShadow: `inset 0 0 0 ${px}px ${f.color}` };
  }
  return <div className="poster-frame" aria-hidden style={style} />;
}

/** Pôster de um álbum só: desenhado no canvas pela mesma função do arquivo baixado (lib/scene.ts). */
function SingleCanvas({ w, h, item, settings, state, scale }: { w: number; h: number; item: Item; settings: Settings; state: InfoState; scale?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        const k = scale ?? Math.min(2, window.devicePixelRatio || 1);
        // no /print (scale definido) a ficha é buscada aqui se o pôster ainda não a tiver salvo; no editor ela vem do Editor
        const [cover, fonts, full] = await Promise.all([loadCoverImage(item.album.image, !!scale), loadFonts(), scale ? withInfo(item, settings.kind) : Promise.resolve(item)]);
        const extra = settings.kind === 'disco' ? await discAssets(discHole(settings, cover), true) : {};
        const c = ref.current;
        if (dead || !c) return;
        c.width = Math.round(w * k);
        c.height = Math.round(h * k);
        drawSingle(c.getContext('2d')!, { w: c.width, h: c.height, item: full, settings, assets: { cover, ...extra }, fonts, state });
        setFailed(false);
      } catch {
        if (!dead) setFailed(true);
      }
    })();
    return () => { dead = true; };
  }, [w, h, item, settings, state, scale]);
  return (
    <>
      <canvas ref={ref} className="single-canvas" style={{ width: w, height: h }} role="img" aria-label={`${item.album.name} — ${item.album.artists.join(', ')}`} />
      {failed && <p className="poster-empty">Não consegui carregar a capa de “{item.album.name}”.</p>}
    </>
  );
}
