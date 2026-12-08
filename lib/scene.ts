// Pôsteres de um álbum só (Tocando agora, Álbum, Disco), desenhados num canvas.
// A mesma função desenha a prévia do editor, o /print e o arquivo baixado: os três saem iguais.
import type { Item, PosterKind, Settings } from './types';
import { cropBox } from './layout';
import { coverFilter } from './look';
import { caseBackUrl, caseFrontUrl, DISC_IN_CASE, discOverlayUrl } from './disc';

export type InfoState = 'ok' | 'loading' | 'error';
export type Fonts = { sans: string; cond: string };
export type SingleAssets = { cover: HTMLImageElement; disc?: HTMLImageElement; caseBack?: HTMLImageElement; caseFront?: HTMLImageElement };

export const isSingle = (s: Pick<Settings, 'kind'>) => !!s.kind && s.kind !== 'colagem';

export const KINDS: { id: PosterKind; label: string; hint: string }[] = [
  { id: 'colagem', label: 'Colagem', hint: 'As capas lado a lado, em vários tamanhos' },
  { id: 'player', label: 'Tocando agora', hint: 'Um álbum como a tela do player, na cor da capa' },
  { id: 'album', label: 'Álbum', hint: 'Um álbum com a lista de faixas, data e duração' },
  { id: 'disco', label: 'Disco', hint: 'Um álbum como CD, dentro da caixinha de acrílico' },
];

// ---------- cores ----------
type RGB = [number, number, number];
const hex = (c: RGB) => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
export const parseHex = (h: string): RGB => {
  const v = parseInt(h.replace('#', '').padEnd(6, '0').slice(0, 6), 16);
  return [v >> 16, (v >> 8) & 255, v & 255];
};
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const lum = (c: RGB) => {
  const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
};
export const contrast = (a: RGB, b: RGB) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const BLACK: RGB = [0, 0, 0], WHITE: RGB = [255, 255, 255];

/** Cor de destaque e paleta de 5 cores tiradas da capa (o mesmo jeito que o Spotify pinta a tela de cada música). */
export function analyzeCover(img: HTMLImageElement): { accent: string; palette: string[] } {
  const n = 48, c = document.createElement('canvas');
  c.width = c.height = n;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(img, 0, 0, n, n);
  let data: Uint8ClampedArray;
  try { data = x.getImageData(0, 0, n, n).data; } catch { return { accent: '#3a3a3a', palette: ['#3a3a3a'] }; }
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i < data.length; i += 4) {
    const k = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);
    const e = buckets.get(k) ?? { n: 0, r: 0, g: 0, b: 0 };
    e.n++; e.r += data[i]; e.g += data[i + 1]; e.b += data[i + 2];
    buckets.set(k, e);
  }
  const colors = [...buckets.values()].map(e => ({ n: e.n, c: [e.r / e.n, e.g / e.n, e.b / e.n] as RGB })).sort((a, b) => b.n - a.n);
  const sat = (c: RGB) => { const mx = Math.max(...c), mn = Math.min(...c); return mx === 0 ? 0 : (mx - mn) / mx; };
  const light = (c: RGB) => (Math.max(...c) + Math.min(...c)) / 510;
  // destaque: cor frequente e com saturação; capas quase só brancas/pretas caem num cinza escuro
  const scored = colors.filter(e => light(e.c) > 0.12 && light(e.c) < 0.88).map(e => ({ ...e, s: e.n * (0.25 + sat(e.c)) })).sort((a, b) => b.s - a.s);
  const accent = scored[0] && sat(scored[0].c) > 0.18 ? hex(scored[0].c) : '#57534e';
  const palette: RGB[] = [];
  for (const e of colors) {
    if (palette.every(p => Math.hypot(p[0] - e.c[0], p[1] - e.c[1], p[2] - e.c[2]) > 70)) palette.push(e.c);
    if (palette.length === 5) break;
  }
  return { accent, palette: palette.map(hex) };
}

/** Degradê do fundo a partir da cor de destaque, escurecido até o texto branco ficar legível (contraste ≥ 4,5:1). */
function backdrop(accent: string, dark: boolean) {
  let base = parseHex(accent);
  const [t0, t1] = dark ? [0.25, 0.62] : [0.12, 0.62];
  // o Disco não tem texto: só escurece o necessário para a caixa de acrílico aparecer
  // o texto começa por volta de 55% da altura; o artista (branco a 72%) pede folga além dos 4,5:1
  for (let i = 0; i < 16 && !dark && contrast(WHITE, mix(mix(base, BLACK, t0), mix(base, BLACK, t1), 0.55)) < 6; i++) base = mix(base, BLACK, 0.1);
  return { top: hex(mix(base, BLACK, t0)), bottom: hex(mix(base, BLACK, t1)) };
}

// ---------- texto ----------
const font = (f: string, weight: number, size: number) => `${weight} ${size}px ${f}`;

function ellipsize(ctx: CanvasRenderingContext2D, text: string, max: number) {
  if (ctx.measureText(text).width <= max) return text;
  let lo = 0, hi = text.length;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (ctx.measureText(text.slice(0, m).trimEnd() + '…').width <= max) lo = m; else hi = m - 1; }
  return text.slice(0, lo).trimEnd() + '…';
}

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number) {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? line + ' ' + word : word;
    if (ctx.measureText(next).width <= max || !line) line = next;
    else { lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  return lines;
}

/** Quebra em até `maxLines` linhas, encolhendo o texto até `min`; se ainda não couber, corta com "…". */
function fit(ctx: CanvasRenderingContext2D, text: string, f: string, weight: number, start: number, min: number, max: number, maxLines: number) {
  for (let size = start; ; size = Math.max(min, size * 0.94)) {
    ctx.font = font(f, weight, size);
    const lines = wrap(ctx, text, max);
    if (lines.length <= maxLines && lines.every(l => ctx.measureText(l).width <= max)) return { size, lines };
    if (size <= min) {
      const kept = lines.slice(0, maxLines);
      kept[kept.length - 1] = ellipsize(ctx, lines.slice(maxLines - 1).join(' '), max);
      return { size, lines: kept.map(l => ellipsize(ctx, l, max)) };
    }
  }
}

function text(ctx: CanvasRenderingContext2D, lines: string[], x: number, y: number, size: number, lh: number, color: string, align: CanvasTextAlign = 'left') {
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  lines.forEach((l, i) => ctx.fillText(l, x, y + size * 0.82 + i * size * lh));
  return lines.length * size * lh;
}

// ---------- imagem da capa ----------
function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, it: Item, s: Settings, x: number, y: number, side: number, clip: (p: Path2D) => void) {
  ctx.save();
  const p = new Path2D();
  clip(p);
  ctx.clip(p);
  const filter = coverFilter(s, it);
  if ('filter' in ctx && filter !== 'none') ctx.filter = filter;
  if (it.flip) { ctx.translate(x * 2 + side, 0); ctx.scale(-1, 1); }
  const sq = Math.min(img.naturalWidth, img.naturalHeight), cr = cropBox(it.crop);
  ctx.drawImage(img, (img.naturalWidth - sq) / 2 + cr.left * sq, (img.naturalHeight - sq) / 2 + cr.top * sq, sq * cr.side, sq * cr.side, x, y, side, side);
  ctx.restore();
}

// ---------- ícones (caixa de 24) ----------
const ICON = {
  prev: 'M11.5 5.5 2.5 12l9 6.5v-13Zm10 0-9 6.5 9 6.5v-13Z',
  next: 'M12.5 5.5 21.5 12l-9 6.5v-13Zm-10 0 9 6.5-9 6.5v-13Z',
  pause: 'M6 3.5h4.2v17H6zM13.8 3.5H18v17h-4.2z',
  speaker: 'M3 9h4l5-4.5v15L7 15H3z',
};
function icon(ctx: CanvasRenderingContext2D, d: string, cx: number, cy: number, size: number, color: string) {
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(size / 24, size / 24);
  ctx.fillStyle = color;
  ctx.fill(new Path2D(d));
  ctx.restore();
}
function waves(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, color: string) {
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(size / 24, size / 24);
  ctx.strokeStyle = color; ctx.lineWidth = 1.8; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(15, 12, 4, -Math.PI / 3.2, Math.PI / 3.2); ctx.stroke();
  ctx.beginPath(); ctx.arc(15, 12, 8, -Math.PI / 3.2, Math.PI / 3.2); ctx.stroke();
  ctx.restore();
}
const bar = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) => {
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.roundRect(x, y, Math.max(h, w), h, h / 2); ctx.fill();
};

// ---------- dados ----------
const mmss = (ms: number) => { const t = Math.round(ms / 1000); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export function releaseText(r?: string) {
  if (!r) return '';
  const [y, m, d] = r.split('-');
  if (d) return `${Number(d)} de ${MONTHS[Number(m) - 1]} de ${y}`;
  if (m) return `${MONTHS[Number(m) - 1]} de ${y}`;
  return y;
}
export function totalText(ms: number) {
  const t = Math.round(ms / 1000), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return h ? `${h} h ${String(m).padStart(2, '0')} min` : `${m} min ${String(s).padStart(2, '0')} s`;
}
/** Música do player: a mais ouvida do álbum; sem ranking, a 1ª faixa. */
export function playerTrack(it: Item) {
  const tracks = it.info?.albumId === it.album.id ? it.info.tracks : [];
  const top = it.info?.albumId === it.album.id ? it.info.topTrack : undefined;
  return tracks.find(t => t.name === top) ?? tracks[0] ?? null;
}

// ---------- desenho ----------
export type DrawSingle = { w: number; h: number; item: Item; settings: Settings; assets: SingleAssets; fonts: Fonts; state: InfoState };

export function drawSingle(ctx: CanvasRenderingContext2D, o: DrawSingle) {
  const kind = o.settings.kind;
  ctx.save();
  ctx.imageSmoothingQuality = 'high';
  if (kind === 'player') drawPlayer(ctx, o);
  else if (kind === 'album') drawAlbum(ctx, o);
  else drawDisc(ctx, o);
  ctx.restore();
}

function drawPlayer(ctx: CanvasRenderingContext2D, { w, h, item, settings, assets, fonts, state }: DrawSingle) {
  const accent = settings.single?.accent ?? analyzeCover(assets.cover).accent;
  const bg = backdrop(accent, false);
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, bg.top); g.addColorStop(1, bg.bottom);
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);

  // retrato: capa em cima e o player embaixo; quadrado ou paisagem: capa à esquerda
  const wide = w > h * 0.9;
  const P = Math.min(w, h) * 0.08;
  let side: number, cx: number, cy: number, iw: number, ih: number, ix: number, iy: number;
  if (wide) {
    side = h - 2 * P; cx = P; cy = P;
    ix = P * 2 + side; iy = P; iw = w - ix - P; ih = h - 2 * P;
  } else {
    side = Math.min(w - 2 * P, h * 0.6); cx = (w - side) / 2; cy = P;
    ix = P; iy = cy + side; iw = w - 2 * P; ih = h - iy - P;
  }
  const r = side * 0.03;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = side * 0.04; ctx.shadowOffsetY = side * 0.012;
  ctx.fillStyle = bg.top; ctx.beginPath(); ctx.roundRect(cx, cy, side, side, r); ctx.fill();
  ctx.restore();
  drawCover(ctx, assets.cover, item, settings, cx, cy, side, p => p.roundRect(cx, cy, side, side, r));

  // bloco do player: tamanhos em função da largura; sobra de altura vira respiro entre os grupos
  const u = iw;
  const track = playerTrack(item);
  const title = track?.name ?? item.album.name;
  const t = fit(ctx, title, fonts.sans, 800, u * 0.075, u * 0.05, u * 0.88, 2);
  const artistSize = u * 0.046;
  const blocks = { title: t.lines.length * t.size * 1.12 + artistSize * 1.5, progress: u * 0.012 + u * 0.075, controls: u * 0.15, volume: u * 0.05 };
  const used = blocks.title + blocks.progress + blocks.controls + blocks.volume;
  const gap = Math.max(u * 0.03, (ih - used) / (wide ? 3.4 : 4));
  let y = iy + (wide ? Math.max(0, (ih - used - gap * 3) / 2) : gap);
  const white = '#ffffff', soft = 'rgba(255,255,255,.72)', faint = 'rgba(255,255,255,.3)';

  ctx.font = font(fonts.sans, 800, t.size);
  y += text(ctx, t.lines, ix, y, t.size, 1.12, white);
  ctx.font = font(fonts.sans, 500, artistSize);
  text(ctx, [ellipsize(ctx, item.album.artists.join(', '), u * 0.86)], ix, y, artistSize, 1.5, soft);
  waves(ctx, ix + u - u * 0.035, y - t.size * 0.2, u * 0.07, soft);
  y += artistSize * 1.5 + gap;

  const p = Math.max(0, Math.min(100, settings.single?.progress ?? 30)) / 100;
  const th = u * 0.012;
  bar(ctx, ix, y, u, th, faint);
  bar(ctx, ix, y, u * p, th, white);
  const ts = u * 0.036;
  if (track) {
    ctx.font = font(fonts.sans, 600, ts);
    text(ctx, [mmss(track.ms * p)], ix, y + th + ts * 0.7, ts, 1, soft);
    text(ctx, ['-' + mmss(track.ms * (1 - p))], ix + u, y + th + ts * 0.7, ts, 1, soft, 'right');
  } else if (state === 'loading') {
    bar(ctx, ix, y + th + ts * 0.9, u * 0.08, ts * 0.7, faint);
    bar(ctx, ix + u * 0.9, y + th + ts * 0.9, u * 0.1, ts * 0.7, faint);
  }
  y += blocks.progress + gap;

  const mid = y + blocks.controls / 2;
  icon(ctx, ICON.prev, ix + u * 0.2, mid, u * 0.11, white);
  icon(ctx, ICON.pause, ix + u * 0.5, mid, u * 0.13, white);
  icon(ctx, ICON.next, ix + u * 0.8, mid, u * 0.11, white);
  y += blocks.controls + gap;

  const vm = y + blocks.volume / 2, vs = u * 0.045;
  icon(ctx, ICON.speaker, ix + vs / 2, vm, vs, soft);
  icon(ctx, ICON.speaker, ix + u - vs / 2 - u * 0.02, vm, vs, soft);
  waves(ctx, ix + u - vs * 0.2, vm, vs * 0.9, soft);
  const vx = ix + vs * 1.7, vw = u - vs * 3.9;
  bar(ctx, vx, vm - th / 2, vw, th, faint);
  bar(ctx, vx, vm - th / 2, vw * 0.55, th, soft);
}

function drawAlbum(ctx: CanvasRenderingContext2D, { w, h, item, settings, assets, fonts, state }: DrawSingle) {
  const paperColor = settings.single?.paper ?? '#efece6';
  const ink = contrast(parseHex(paperColor), BLACK) >= 7 ? '#151515' : '#f4f2ee';
  const inkSoft = ink === '#151515' ? 'rgba(21,21,21,.72)' : 'rgba(244,242,238,.72)';
  ctx.fillStyle = paperColor; ctx.fillRect(0, 0, w, h);
  const P = w * 0.07, cw = w - 2 * P;
  const { palette } = analyzeCover(assets.cover);

  // cabeçalho: "código" de barras (desenho, não é o do Spotify) e a faixa de cores da capa
  const hh = w * 0.032;
  let seed = [...item.album.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  ctx.fillStyle = ink;
  for (let i = 0, bx = P; i < 26; i++, bx += hh * 0.34) {
    const bh = hh * (0.25 + rnd() * 0.75);
    ctx.beginPath(); ctx.roundRect(bx, P + (hh - bh) / 2, hh * 0.16, bh, hh * 0.08); ctx.fill();
  }
  const sw = w * 0.055;
  palette.slice(0, 5).forEach((c, i, all) => { ctx.fillStyle = c; ctx.fillRect(P + cw - sw * (all.length - i), P + hh * 0.15, sw, hh * 0.7); });

  // capa
  const top = P + hh + w * 0.035;
  const side = Math.min(cw, h - top - P - h * 0.36);
  const cx = P + (cw - side) / 2, mat = w * 0.007;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.22)'; ctx.shadowBlur = w * 0.012; ctx.shadowOffsetY = w * 0.003;
  ctx.fillStyle = '#ffffff'; ctx.fillRect(cx - mat, top - mat, side + 2 * mat, side + 2 * mat);
  ctx.restore();
  drawCover(ctx, assets.cover, item, settings, cx, top, side, p => p.rect(cx, top, side, side));

  // embaixo: faixas à esquerda, ficha à direita
  const by = top + side + mat + w * 0.045, bh = h - P - by;
  const info = item.info?.albumId === item.album.id ? item.info : undefined;
  const colW = cw * 0.47, rx = P + cw;

  ctx.save();
  const a = fit(ctx, item.album.artists.join(', ').toUpperCase(), fonts.cond, 700, w * 0.085, w * 0.04, cw * 0.5, 2);
  let y = by - a.size * 0.12;
  ctx.font = font(fonts.cond, 700, a.size);
  y += text(ctx, a.lines, rx, y, a.size, 0.98, ink, 'right');
  const n = fit(ctx, item.album.name.toUpperCase(), fonts.cond, 600, w * 0.048, w * 0.028, cw * 0.5, 3);
  ctx.font = font(fonts.cond, 600, n.size);
  y += text(ctx, n.lines, rx, y, n.size, 1.05, ink, 'right');
  y += w * 0.03;
  const ds = w * 0.026;
  if (info) {
    const meta = [releaseText(info.release), info.tracks.length ? totalText(info.tracks.reduce((s, t) => s + t.ms, 0)) : ''].filter(Boolean).join('   |   ');
    ctx.font = font(fonts.cond, 500, ds);
    text(ctx, [ellipsize(ctx, meta, cw * 0.5)], rx, y, ds, 1.2, ink, 'right');
    if (info.label) {
      const ls = w * 0.022;
      ctx.font = font(fonts.sans, 600, ls);
      text(ctx, [ellipsize(ctx, info.label, cw * 0.5)], rx, h - P - ls * 1.1, ls, 1, inkSoft, 'right');
    }
  } else if (state === 'loading') {
    bar(ctx, rx - cw * 0.3, y + ds * 0.2, cw * 0.3, ds * 0.8, 'rgba(0,0,0,.12)');
  } else if (item.album.year) {
    ctx.font = font(fonts.cond, 500, ds);
    text(ctx, [item.album.year], rx, y, ds, 1.2, ink, 'right');
  }
  ctx.restore();

  // lista de faixas: encolhe até um mínimo, depois duas colunas, depois "+ N faixas"
  if (info?.tracks.length) {
    const names = info.tracks.map((t, i) => `${String(i + 1).padStart(2, '0')}. ${t.name}`);
    let size = w * 0.026;
    const min = w * 0.0175, lh = 1.55;
    while (size > min && names.length > Math.floor(bh / (size * lh))) size = Math.max(min, size * 0.95);
    const rows = Math.max(1, Math.floor(bh / (size * lh)));
    const cols = names.length > rows ? 2 : 1;
    const cap = rows * cols;
    const shown = names.length > cap ? [...names.slice(0, cap - 1), `+ ${names.length - cap + 1} faixas`] : names;
    const gapX = w * 0.02, subW = (colW - gapX * (cols - 1)) / cols;
    ctx.font = font(fonts.cond, 500, size);
    shown.forEach((name, i) => {
      const col = Math.floor(i / rows), row = i % rows;
      text(ctx, [ellipsize(ctx, name, subW)], P + col * (subW + gapX), by + row * size * lh, size, 1, ink);
    });
  } else if (state === 'loading') {
    const size = w * 0.026;
    for (let i = 0; i < Math.min(12, Math.floor(bh / (size * 1.55))); i++) bar(ctx, P, by + i * size * 1.55 + size * 0.15, colW * (0.45 + ((i * 37) % 40) / 100), size * 0.7, 'rgba(0,0,0,.1)');
  }
}

function drawDisc(ctx: CanvasRenderingContext2D, { w, h, item, settings, assets }: DrawSingle) {
  const accent = settings.single?.accent ?? analyzeCover(assets.cover).accent;
  const bg = backdrop(accent, true);
  const g = ctx.createRadialGradient(w / 2, h * 0.45, 0, w / 2, h * 0.45, Math.max(w, h) * 0.75);
  g.addColorStop(0, bg.top); g.addColorStop(1, bg.bottom);
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  const s = Math.min(w, h) * 0.8, x = (w - s) / 2, y = (h - s) / 2;
  drawDiscInCase(ctx, assets, item, settings, x, y, s, bg.top);
}

/** Caixa de acrílico com o disco dentro, no quadrado (x, y, s). Também usada pela colagem no formato "caixa". */
export function drawDiscInCase(ctx: CanvasRenderingContext2D, assets: SingleAssets, item: Item, settings: Settings, x: number, y: number, s: number, hole: string, shadow = 0.45) {
  if (shadow) {
    ctx.save();
    ctx.shadowColor = `rgba(0,0,0,${shadow})`; ctx.shadowBlur = s * 0.05; ctx.shadowOffsetY = s * 0.02;
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.roundRect(x, y, s, s, s * 0.016); ctx.fill();
    ctx.restore();
  }
  if (assets.caseBack) ctx.drawImage(assets.caseBack, x, y, s, s);
  const d = s * DISC_IN_CASE.d;
  drawDiscAt(ctx, assets, item, settings, x + s * DISC_IN_CASE.cx - d / 2, y + s * DISC_IN_CASE.cy - d / 2, d, hole);
  if (assets.caseFront) ctx.drawImage(assets.caseFront, x, y, s, s);
}

/** Disco solto no quadrado (x, y, d). */
export function drawDiscAt(ctx: CanvasRenderingContext2D, assets: SingleAssets, item: Item, settings: Settings, x: number, y: number, d: number, _hole: string) {
  drawCover(ctx, assets.cover, item, settings, x, y, d, p => p.arc(x + d / 2, y + d / 2, d / 2, 0, Math.PI * 2));
  if (assets.disc) ctx.drawImage(assets.disc, x, y, d, d);
}

// ---------- carregamento ----------
export function loadImg(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Não consegui carregar a imagem'));
    img.src = src;
  });
}

const proxied = (url: string) => '/api/img?u=' + encodeURIComponent(url);
const cache = new Map<string, Promise<HTMLImageElement>>();
const cached = (src: string) => {
  if (!cache.has(src)) cache.set(src, loadImg(src).catch(e => { cache.delete(src); throw e; }));
  return cache.get(src)!;
};
/** Capa pelo proxy (o canvas precisa ler os pixels para tirar a cor); `hd` tenta a resolução original primeiro. */
export async function loadCoverImage(url: string, hd: boolean) {
  if (hd) try { return await cached(proxied(url.replace('ab67616d0000b273', 'ab67616d000082c1'))); } catch { /* cai na de 640 */ }
  return cached(proxied(url));
}

const infos = new Map<string, Promise<Item['info']>>();
/** A ficha do álbum, se o pôster ainda não tiver salvo (no /print e no download, que não esperam o editor). */
export async function withInfo(item: Item, kind?: PosterKind): Promise<Item> {
  if (kind === 'disco' || item.info?.albumId === item.album.id) return item;
  const id = item.album.id;
  if (!infos.has(id)) infos.set(id, fetch(`/api/album?id=${encodeURIComponent(id)}`).then(r => (r.ok ? r.json() : undefined)).catch(() => undefined));
  const info = await infos.get(id)!;
  if (!info) infos.delete(id);
  return info ? { ...item, info } : item;
}

/** Desenhos do disco e da caixa (SVG), com a cor que aparece pelo furo. */
export async function discAssets(hole: string, withCase: boolean) {
  const [disc, caseBack, caseFront] = await Promise.all([
    cached(discOverlayUrl(hole)),
    withCase ? cached(caseBackUrl()) : Promise.resolve(undefined),
    withCase ? cached(caseFrontUrl()) : Promise.resolve(undefined),
  ]);
  return { disc, caseBack, caseFront };
}

/** Fontes do app (next/font gera nomes próprios): lê das variáveis CSS e espera carregar. */
export async function loadFonts(): Promise<Fonts> {
  const cs = getComputedStyle(document.documentElement);
  const sans = cs.getPropertyValue('--font-figtree').trim() || 'sans-serif';
  const cond = cs.getPropertyValue('--font-cond').trim() || 'sans-serif';
  await Promise.all([`800 20px ${sans}`, `600 20px ${sans}`, `500 20px ${sans}`, `700 20px ${cond}`, `600 20px ${cond}`, `500 20px ${cond}`].map(f => document.fonts.load(f).catch(() => null)));
  return { sans, cond };
}

/** Cor que aparece pelo furo do disco no pôster "Disco" (o fundo atrás dele). */
export const discHole = (s: Settings, img: HTMLImageElement) => backdrop(s.single?.accent ?? analyzeCover(img).accent, true).top;
