import type { Item, Settings } from '@/lib/types';
import { area, cropBox, hdUrl, paper, stackRanks, type Layout } from '@/lib/layout';
import { discAssets, discHole, drawDiscAt, drawDiscInCase, drawSingle, isSingle, loadCoverImage, loadFonts, withInfo, type SingleAssets } from '@/lib/scene';
import { coverAngle, coverBox, coverFilter, coverShadow, frameOn, marginColor, TEXTURE_BLEND, textureUrl } from '@/lib/look';

export type FileFormat = 'png' | 'jpg' | 'webp' | 'pdf';
export type Quality = 'print' | 'draft' | 'screen';

export const FILE_FORMATS: { id: FileFormat; label: string; hint: string }[] = [
  { id: 'pdf', label: 'PDF', hint: 'Para a gráfica, no tamanho real do papel' },
  { id: 'png', label: 'PNG', hint: 'Sem perda, arquivo grande' },
  { id: 'jpg', label: 'JPG', hint: 'Arquivo menor, aceito em qualquer lugar' },
  { id: 'webp', label: 'WebP', hint: 'Bem menor, para a web' },
];

export const QUALITIES: { id: Quality; label: string; hint: string }[] = [
  { id: 'print', label: '300 dpi', hint: 'Impressão' },
  { id: 'draft', label: '150 dpi', hint: 'Prova / arquivo leve' },
  { id: 'screen', label: 'Tela', hint: '2400 px no lado maior' },
];

const MAX_SIDE = 16000; // abaixo do limite de canvas do Safari e do WebP (16383)

/** Tamanho em px da imagem final, a partir das medidas do papel em mm. */
export function outputSize(paper: { w: number; h: number }, q: Quality) {
  let scale = q === 'screen' ? 2400 / Math.max(paper.w, paper.h) : (q === 'print' ? 300 : 150) / 25.4; // px por mm
  scale = Math.min(scale, MAX_SIDE / Math.max(paper.w, paper.h));
  return { w: Math.round(paper.w * scale), h: Math.round(paper.h * scale) };
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Não consegui carregar ' + src));
    img.src = src;
  });
}

const proxied = (url: string) => '/api/img?u=' + encodeURIComponent(url);

/** Capa em resolução original; se não houver, a de 640 px. */
async function loadCover(url: string) {
  try {
    return await loadImage(proxied(hdUrl(url)));
  } catch {
    return loadImage(proxied(url));
  }
}

/** Desenha o poster num canvas, igual ao componente Poster (mesma ordem, recorte, moldura, edições e textura). */
export async function renderPoster(layout: Layout, items: Item[], settings: Settings, size: { w: number; h: number }, onProgress?: (done: number, total: number) => void) {
  const single = isSingle(settings);
  if (single && !items[0]) throw new Error('O pôster não tem capa: adicione uma no editor');
  const covers = single ? [] : layout.covers.filter(c => items[c.i]);
  const shapeOf = (it: Item) => it.shape ?? settings.shape ?? 'quadrado';
  let done = 0;
  const tex = settings.texture && settings.texture.kind !== 'none' && settings.texture.amount > 0 ? settings.texture : null;
  const [images, texImg, singleCover, fonts, singleItem] = await Promise.all([
    Promise.all(covers.map(c => loadCover(items[c.i].album.image).finally(() => onProgress?.(++done, covers.length)))),
    tex ? loadImage(textureUrl(tex.kind, layout.W, layout.H)) : Promise.resolve(null),
    single ? loadCoverImage(items[0].album.image, true) : Promise.resolve(null),
    single ? loadFonts() : Promise.resolve(null),
    single ? withInfo(items[0], settings.kind) : Promise.resolve(null),
  ]);
  // desenhos do disco e da caixa: no pôster "Disco" ou quando alguma capa da colagem usa esses formatos
  const shapes = new Set(covers.map(c => shapeOf(items[c.i])));
  const disc: Partial<SingleAssets> = single
    ? settings.kind === 'disco' ? await discAssets(discHole(settings, singleCover!), true) : {}
    : shapes.has('disco') || shapes.has('caixa') ? await discAssets(settings.background, shapes.has('caixa')) : {};

  const canvas = document.createElement('canvas');
  canvas.width = size.w;
  canvas.height = size.h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('O navegador não conseguiu criar uma imagem desse tamanho');
  const k = size.w / layout.W; // px do arquivo por px do pôster
  const mm = (layout.W / paper(settings).w) * k; // px do arquivo por mm
  const canFilter = 'filter' in ctx;
  ctx.imageSmoothingQuality = 'high';

  // margem (passe-partout ou fundo) e, dentro dela, a área da colagem
  ctx.fillStyle = marginColor(settings);
  ctx.fillRect(0, 0, size.w, size.h);
  const ix = layout.inset * k, iy = layout.insetY * k;
  const { w: aw, h: ah } = area(layout);
  ctx.save();
  ctx.beginPath();
  ctx.rect(ix, iy, aw * k, ah * k);
  ctx.clip();
  ctx.fillStyle = settings.background;
  ctx.fillRect(ix, iy, aw * k, ah * k);
  ctx.translate(ix, iy);
  if (single) drawSingle(ctx, { w: aw * k, h: ah * k, item: singleItem!, settings, assets: { cover: singleCover!, ...disc }, fonts: fonts!, state: 'ok' });

  const gap = (settings.gap ?? 0) * mm;
  const cb = settings.coverBorder && settings.coverBorder.width > 0 ? settings.coverBorder : null;
  const bw = cb ? cb.width * mm : 0;
  const radius = (settings.coverBorder?.radius ?? 0) * mm;
  // desenha de baixo para cima, na mesma pilha do editor (camadas escolhidas à mão incluídas)
  const rank = stackRanks(items);
  const order = covers.map((c, n) => ({ c, img: images[n] })).sort((a, b) => rank[b.c.i] - rank[a.c.i]);
  for (const { c, img } of order) {
    const it = items[c.i];
    const b = coverBox({ x: c.x * k, y: c.y * k, s: c.s * k }, gap);
    const half = b.s / 2;
    ctx.save();
    if (it.opacity !== undefined && it.opacity < 100) ctx.globalAlpha = it.opacity / 100;
    ctx.translate(b.x + half, b.y + half);
    const angle = coverAngle(it);
    if (angle) ctx.rotate((angle * Math.PI) / 180);

    const shape = shapeOf(it);
    const box = new Path2D();
    if (shape === 'disco') box.arc(0, 0, half, 0, Math.PI * 2);
    else box.roundRect(-half, -half, b.s, b.s, shape === 'caixa' ? b.s * 0.016 : Math.min(radius, half));
    const sh = coverShadow(settings, it);
    if (sh) {
      ctx.save();
      ctx.shadowColor = `rgba(0,0,0,${(sh / 100) * 0.85})`;
      ctx.shadowBlur = (8 + sh / 6) * k;
      ctx.fillStyle = cb ? cb.color : '#222';
      ctx.fill(box);
      ctx.restore();
    }
    if (shape === 'caixa') {
      drawDiscInCase(ctx, { cover: img, ...disc }, it, settings, -half, -half, b.s, settings.background, 0);
      ctx.restore();
      continue;
    }
    if (cb) { ctx.fillStyle = cb.color; ctx.fill(box); }

    // imagem dentro da borda, com o recorte, os ajustes e o espelho
    const inner = b.s - 2 * bw;
    if (inner > 0 && shape === 'disco') {
      drawDiscAt(ctx, { cover: img, ...disc }, it, settings, -inner / 2, -inner / 2, inner, settings.background);
    } else if (inner > 0) {
      const clip = new Path2D();
      clip.roundRect(-inner / 2, -inner / 2, inner, inner, Math.max(0, Math.min(radius, half) - bw));
      ctx.clip(clip);
      const filter = coverFilter(settings, it);
      if (canFilter && filter !== 'none') ctx.filter = filter;
      if (it.flip) ctx.scale(-1, 1);
      // object-fit: cover (capas quase sempre já são quadradas)
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      const cr = cropBox(it.crop);
      ctx.drawImage(img, (img.naturalWidth - side) / 2 + cr.left * side, (img.naturalHeight - side) / 2 + cr.top * side, side * cr.side, side * cr.side, -inner / 2, -inner / 2, inner, inner);
    }
    ctx.restore();
  }
  ctx.restore();

  if (tex && texImg) {
    ctx.save();
    ctx.globalAlpha = tex.amount / 100;
    ctx.globalCompositeOperation = TEXTURE_BLEND[tex.kind as Exclude<typeof tex.kind, 'none'>];
    ctx.drawImage(texImg, 0, 0, size.w, size.h);
    ctx.restore();
  }
  if (frameOn(settings)) drawFrame(ctx, settings, settings.frame!.width * mm, size, k);
  return canvas;
}

/** Faixa entre a borda do papel (recuada `from` px) e `to` px para dentro. */
function band(size: { w: number; h: number }, from: number, to: number) {
  const p = new Path2D();
  p.rect(from, from, size.w - 2 * from, size.h - 2 * from);
  p.rect(to, to, size.w - 2 * to, size.h - 2 * to);
  return p;
}
const mix = (hex: string, other: number, t: number) => {
  const v = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16);
  const ch = [v >> 16, (v >> 8) & 255, v & 255].map(c => Math.round(c * (1 - t) + other * t));
  return `rgb(${ch.join(',')})`;
};

/** Moldura desenhada: a mesma receita do PosterFrame em components/Poster.tsx. */
function drawFrame(ctx: CanvasRenderingContext2D, s: Settings, px: number, size: { w: number; h: number }, k: number) {
  const f = s.frame!;
  ctx.save();
  if (f.style === 'dupla') {
    const a = px * 0.36, g = px * 0.28;
    ctx.fillStyle = f.color; ctx.fill(band(size, 0, px), 'evenodd');
    ctx.fillStyle = marginColor(s); ctx.fill(band(size, a, a + g), 'evenodd');
  } else if (f.style === 'madeira') {
    ctx.clip(band(size, 0, px), 'evenodd');
    const tile = document.createElement('canvas');
    tile.width = 15; tile.height = 1;
    const t = tile.getContext('2d')!;
    t.fillStyle = f.color; t.fillRect(0, 0, 7, 1);
    t.fillStyle = mix(f.color, 0, 0.22); t.fillRect(7, 0, 2, 1);
    t.fillStyle = mix(f.color, 255, 0.12); t.fillRect(9, 0, 6, 1);
    const pat = ctx.createPattern(tile, 'repeat')!;
    pat.setTransform(new DOMMatrix().scale(k).rotate(7));
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, size.w, size.h);
    ctx.restore(); ctx.save();
    ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1.5 * k;
    ctx.strokeRect(px - 0.75 * k, px - 0.75 * k, size.w - 2 * px + 1.5 * k, size.h - 2 * px + 1.5 * k);
  } else {
    ctx.fillStyle = f.color; ctx.fill(band(size, 0, px), 'evenodd');
    if (f.style === 'galeria') {
      ctx.strokeStyle = 'rgba(0,0,0,.18)'; ctx.lineWidth = 1.5 * k;
      ctx.strokeRect(px + 0.75 * k, px + 0.75 * k, size.w - 2 * px - 1.5 * k, size.h - 2 * px - 1.5 * k);
    }
  }
  ctx.restore();
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('O navegador não conseguiu gerar o arquivo (imagem grande demais?)'))), type, quality),
  );
}

/** PDF de uma página no tamanho real do papel, com o poster como uma imagem JPEG. */
async function toPdf(canvas: HTMLCanvasElement, paper: { w: number; h: number }) {
  const jpeg = new Uint8Array(await (await toBlob(canvas, 'image/jpeg', 0.95)).arrayBuffer());
  const pt = (mm: number) => +((mm * 72) / 25.4).toFixed(2);
  const W = pt(paper.w), H = pt(paper.h);
  const content = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (p: string | Uint8Array) => { const b = typeof p === 'string' ? enc.encode(p) : p; parts.push(b); length += b.length; };
  const obj = (n: number, body: string, stream?: Uint8Array) => {
    offsets[n] = length;
    push(`${n} 0 obj\n${body}\n`);
    if (stream) { push('stream\n'); push(stream); push('\nendstream\n'); }
    push('endobj\n');
  };
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
  obj(4, `<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`, jpeg);
  obj(5, `<< /Length ${content.length} >>`, enc.encode(content));
  const xref = length;
  push(`xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}`);
  push(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts as BlobPart[], { type: 'application/pdf' });
}

export async function exportPoster(canvas: HTMLCanvasElement, format: FileFormat, paper: { w: number; h: number }) {
  if (format === 'pdf') return toPdf(canvas, paper);
  if (format === 'png') return toBlob(canvas, 'image/png');
  if (format === 'jpg') return toBlob(canvas, 'image/jpeg', 0.92);
  const webp = await toBlob(canvas, 'image/webp', 0.9);
  if (webp.type !== 'image/webp') throw new Error('Este navegador não gera WebP; escolha PNG ou JPG');
  return webp;
}

export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
