import type { Crop, Item, Orientation, PosterFormat, PresetId, Settings } from './types';

/** Medidas em mm, sempre em retrato (w <= h); a orientação gira na hora de usar. */
export const FORMATS: Record<PosterFormat, { name?: string; w: number; h: number }> = {
  // Série A
  A4: { name: 'A4', w: 210, h: 297 },
  A3: { name: 'A3', w: 297, h: 420 },
  A2: { name: 'A2', w: 420, h: 594 },
  A1: { name: 'A1', w: 594, h: 841 },
  // Molduras comuns
  '20x30': { w: 200, h: 300 },
  '30x40': { w: 300, h: 400 },
  '40x50': { w: 400, h: 500 },
  '40x60': { w: 400, h: 600 },
  '50x70': { w: 500, h: 700 },
  '60x90': { w: 600, h: 900 },
  '70x100': { w: 700, h: 1000 },
  // Quadrados
  '30x30': { w: 300, h: 300 },
  '40x40': { w: 400, h: 400 },
  '50x50': { w: 500, h: 500 },
  '60x60': { w: 600, h: 600 },
};

const cm = (mm: number) => (mm / 10).toLocaleString('pt-BR');
export const isSquare = (f: PosterFormat) => FORMATS[f].w === FORMATS[f].h;

/** Rótulo do formato com as medidas na ordem largura × altura. */
export function formatLabel(f: PosterFormat, o: Orientation = 'retrato') {
  const { name, w, h } = FORMATS[f];
  const [a, b] = o === 'paisagem' ? [h, w] : [w, h];
  return `${name ? name + ' · ' : ''}${cm(a)} × ${cm(b)} cm${w === h ? ' (quadrado)' : ''}`;
}

/** Medidas reais (mm) do poster já na orientação escolhida. */
export function paper(s: Pick<Settings, 'format' | 'orientation'>) {
  const { w, h } = FORMATS[s.format];
  const land = s.orientation === 'paisagem';
  return { w: land ? h : w, h: land ? w : h, label: formatLabel(s.format, s.orientation) };
}

/** Configs antigas tinham 70x50 e 90x60 como formatos próprios. */
const LEGACY: Record<string, PosterFormat> = { '70x50': '50x70', '90x60': '60x90' };
export function normalizeSettings(s: Settings): Settings {
  const old = LEGACY[s.format as string];
  return old ? { ...s, format: old, orientation: 'paisagem' } : s;
}

/** O poster é desenhado com 1000 px de largura; a altura segue a proporção do formato. */
export const BASE_W = 1000;
export const posterHeight = (s: Pick<Settings, 'format' | 'orientation'>) => { const p = paper(s); return Math.round((BASE_W * p.h) / p.w); };

export const PRESETS: Record<PresetId, { label: string; hint: string; scale: (i: number) => number }> = {
  destaques: { label: 'Destaques', hint: 'Os 5 primeiros grandes, o resto pequeno', scale: i => (i < 5 ? 200 : 100) },
  gigante: { label: 'Um gigante', hint: 'O 1º enorme, o resto em volta', scale: i => (i === 0 ? 300 : 100) },
  uniforme: { label: 'Uniforme', hint: 'Todas do mesmo tamanho', scale: () => 100 },
  mosaico: { label: 'Mosaico', hint: 'Grande, médias e pequenas misturadas', scale: i => (i === 0 ? 300 : i < 4 ? 200 : 100) },
};

export const SCALE = { min: 50, max: 400, step: 25 };
const LEGACY_SCALE = [50, 100, 200, 300];
export const clampScale = (v: number) =>
  Math.min(SCALE.max, Math.max(SCALE.min, Math.round(v / SCALE.step) * SCALE.step));
/** poster.json antigo guardava `size` 0–3 (PP/P/M/G) */
export const normalizeItem = (it: Item & { size?: number }): Item => ({
  album: it.album,
  scale: clampScale(it.scale ?? LEGACY_SCALE[it.size ?? 1] ?? 100),
  ...(it.crop && it.crop.zoom > 1 ? { crop: clampCrop(it.crop) } : {}),
});

export const CROP_MAX_ZOOM = 4;
export const clampCrop = (c: Crop): Crop => {
  const zoom = Math.min(CROP_MAX_ZOOM, Math.max(1, c.zoom));
  const half = 1 / (2 * zoom);
  return { zoom, x: Math.min(1 - half, Math.max(half, c.x)), y: Math.min(1 - half, Math.max(half, c.y)) };
};
/** Janela visível da capa, em fração do lado: canto esquerdo/superior e tamanho */
export const cropBox = (c?: Crop) => {
  if (!c || c.zoom <= 1) return { left: 0, top: 0, side: 1 };
  const k = clampCrop(c), side = 1 / k.zoom;
  return { left: k.x - side / 2, top: k.y - side / 2, side };
};
export type Cover = { i: number; x: number; y: number; s: number };
export type Layout = { covers: Cover[]; cols: number; rows: number; minVisible: number; W: number; H: number; inset: number };

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/** Grades (colunas x linhas) com casas quase quadradas que comportam as capas, da mais justa para a mais folgada. */
function pickGrids(need: number, maxSpan: number, w: number, h: number, perP: number) {
  const out: { c: number; r: number; cost: number }[] = [];
  for (let c = Math.max(1, maxSpan); c <= 14 * perP; c++)
    for (let r = Math.max(1, maxSpan); r <= 20 * perP; r++) {
      if (c * r < need) continue;
      const cw = w / c, ch = h / r, asp = Math.max(cw, ch) / Math.min(cw, ch);
      if (asp > 1.4) continue;
      out.push({ c, r, cost: (c * r - need) / (perP * perP) + (asp - 1) * 6 });
    }
  return out.sort((x, y) => x.cost - y.cost).slice(0, 30);
}

type Tile = { i: number; c0: number; r0: number; c1: number; r1: number; size: number };

function attempt(spans: number[], c: number, r: number, cw: number, ch: number, ov: number, seed: number, perP: number, align: number) {
  const rand = rng(seed);
  const owner = new Int32Array(c * r).fill(-1);
  const tiles: Tile[] = [];
  const sat = new Int32Array((c + 1) * (r + 1));
  const usedIn = (x: number, y: number, s: number) =>
    sat[(y + s) * (c + 1) + x + s] - sat[y * (c + 1) + x + s] - sat[(y + s) * (c + 1) + x] + sat[y * (c + 1) + x];
  const rebuild = () => {
    for (let y = 0; y < r; y++)
      for (let x = 0; x < c; x++)
        sat[(y + 1) * (c + 1) + x + 1] = (owner[y * c + x] >= 0 ? 1 : 0) + sat[y * (c + 1) + x + 1] + sat[(y + 1) * (c + 1) + x] - sat[y * (c + 1) + x];
  };
  const busy = (x: number, y: number) => x < 0 || y < 0 || x >= c || y >= r || owner[y * c + x] >= 0;
  const contact = (x: number, y: number, s: number) => {
    let n = 0;
    for (let k = 0; k < s; k++) n += +busy(x + k, y - 1) + +busy(x + k, y + s) + +busy(x - 1, y + k) + +busy(x + s, y + k);
    return n / (4 * s);
  };
  // grandes primeiro (o 1º perto do centro), depois as de 1 casa nas que sobram
  const order = spans.map((size, i) => ({ i, size })).sort((a, b) => b.size - a.size || a.i - b.i);
  for (const { i, size } of order) {
    if (size === 1) continue;
    rebuild();
    let bx = -1, by = -1, bs = Infinity;
    for (let y = 0; y + size <= r; y++)
      for (let x = 0; x + size <= c; x++) {
        if (usedIn(x, y, size)) continue;
        const d = i === 0 ? Math.hypot(x + size / 2 - c / 2, y + size / 2 - r * 0.45) : 0;
        // blocos alinhados no passo comum não deixam buracos estreitos entre si
        const off = perP > 1 && align > 1 && (x % align || y % align) ? 1000 : 0;
        // tamanhos quebrados não se alinham: encostar nas bordas e nos vizinhos evita sobras que não cabem nada
        const packed = perP > 1 && align === 1 && i !== 0 ? 10 * (1 - contact(x, y, size)) : 0;
        const score = d + off + packed + rand() * (i === 0 ? 1.2 : packed || off ? 2 : 100);
        if (score < bs) { bs = score; bx = x; by = y; }
      }
    if (bx < 0) return null;
    for (let yy = by; yy < by + size; yy++) for (let xx = bx; xx < bx + size; xx++) owner[yy * c + xx] = i;
    tiles[i] = { i, c0: bx, r0: by, c1: bx + size, r1: by + size, size };
  }
  const freeCells: number[] = [];
  owner.forEach((o, k) => o < 0 && freeCells.push(k));
  for (let k = freeCells.length - 1; k > 0; k--) {
    const j = Math.floor(rand() * (k + 1));
    [freeCells[k], freeCells[j]] = [freeCells[j], freeCells[k]];
  }
  const singles = order.filter(o => o.size === 1).map(o => o.i);
  if (singles.length > freeCells.length) return null;
  singles.forEach((i, k) => {
    const cell = freeCells[k], x = cell % c, y = Math.floor(cell / c);
    owner[cell] = i;
    tiles[i] = { i, c0: x, r0: y, c1: x + 1, r1: y + 1, size: 1 };
  });
  // casas que sobraram: a capa vizinha (de preferência pequena) cresce para cobri-las;
  // repete porque uma casa pode só ganhar vizinho depois que a do lado foi coberta
  let rest = freeCells.slice(singles.length);
  const merged = new Set<number>();
  while (rest.length) {
    const left: number[] = [];
    for (const cell of rest) {
      const x = cell % c, y = Math.floor(cell / c);
      const nb = [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]
        .filter(([a, b]) => a >= 0 && b >= 0 && a < c && b < r)
        .map(([a, b]) => owner[b * c + a])
        .filter(o => o >= 0);
      if (!nb.length) { left.push(cell); continue; }
      const pick = nb.find(o => tiles[o].size === 1 && !merged.has(o)) ?? nb.sort((a, b) => tiles[a].size - tiles[b].size)[0];
      const t = tiles[pick];
      t.c0 = Math.min(t.c0, x); t.r0 = Math.min(t.r0, y); t.c1 = Math.max(t.c1, x + 1); t.r1 = Math.max(t.r1, y + 1);
      owner[cell] = pick;
      merged.add(pick);
    }
    if (left.length === rest.length) return null;
    rest = left;
  }
  // cada capa: quadrada, um pouco maior que seu espaço e deslocada; sempre cobre o espaço todo
  return spans.map((_, i) => {
    const t = tiles[i];
    const tw = (t.c1 - t.c0) * cw, th = (t.r1 - t.r0) * ch;
    const grow = 1 + (ov / 100) * (0.3 + rand() * 0.9) / Math.max(1, t.size / perP);
    const s = Math.max(tw, th) * grow;
    return { i, x: t.c0 * cw - rand() * (s - tw), y: t.r0 * ch - rand() * (s - th), s };
  });
}
/** Menor fração visível entre as capas (as de cima são as de índice menor). */
function minVisible(covers: Cover[], w: number, h: number) {
  const C = 10, gw = Math.ceil(w / C), gh = Math.ceil(h / C);
  const owner = new Int16Array(gw * gh).fill(-1);
  for (const p of [...covers].sort((a, b) => a.i - b.i))
    for (let y = Math.max(0, Math.floor(p.y / C)); y < Math.min(gh, Math.ceil((p.y + p.s) / C)); y++)
      for (let x = Math.max(0, Math.floor(p.x / C)); x < Math.min(gw, Math.ceil((p.x + p.s) / C)); x++)
        if (owner[y * gw + x] < 0) owner[y * gw + x] = p.i;
  const seen = new Array(covers.length).fill(0);
  owner.forEach(o => o >= 0 && seen[o]++);
  return Math.min(...covers.map(p => (seen[p.i] * C * C) / (p.s * p.s)));
}

export function computeLayout(items: Item[], s: Settings): Layout | null {
  const W = BASE_W, H = posterHeight(s);
  const inset = Math.round((s.border / paper(s).w) * W);
  const w = W - 2 * inset, h = H - 2 * inset;
  if (!items.length) return { covers: [], cols: 0, rows: 0, minVisible: 1, W, H, inset };
  // casas de 25% de uma capa P, divididas pelo divisor comum: sem tamanhos quebrados fica a grade de sempre
  const quarters = items.map(it => clampScale(it.scale) / SCALE.step);
  const g = quarters.reduce(gcd);
  const spans = quarters.map(q => q / g);
  const perP = 4 / g;
  const blocks = spans.filter(n => n > 1);
  const align = blocks.length ? blocks.reduce(gcd) : 1;
  const need = spans.reduce((n, x) => n + x * x, 0);
  const maxSpan = Math.max(...spans);
  // a grade mais justa às vezes não comporta os blocos ou esconde uma capa; tenta as próximas
  let best: Layout | null = null, tried = 0;
  for (const grid of pickGrids(need, maxSpan, w, h, perP)) {
    const cw = w / grid.c, ch = h / grid.r;
    let found = false;
    for (let k = 0; k < 60; k++) {
      if (k === 20 && !found) break;
      const covers = attempt(spans, grid.c, grid.r, cw, ch, s.overlap, s.seed * 7919 + k, perP, align);
      if (!covers) continue;
      found = true;
      const vis = minVisible(covers, w, h);
      if (!best || vis > best.minVisible) best = { covers, cols: grid.c, rows: grid.r, minVisible: vis, W, H, inset };
    }
    if (found && (best!.minVisible >= 0.3 || ++tried >= 4)) break;
  }
  return best;
}

/** URL da capa em resolução original (geralmente 2000 px); a de 640 é o fallback. */
export const hdUrl = (url: string) => url.replace('ab67616d0000b273', 'ab67616d000082c1');
