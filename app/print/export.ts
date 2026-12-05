import type { Item, Settings } from '@/lib/types';
import { cropBox, hdUrl, type Layout } from '@/lib/layout';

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

/** Desenha o poster num canvas, igual ao componente Poster (mesma ordem, recorte e sombra). */
export async function renderPoster(layout: Layout, items: Item[], settings: Settings, size: { w: number; h: number }, onProgress?: (done: number, total: number) => void) {
  const covers = layout.covers.filter(c => items[c.i]);
  let done = 0;
  const images = await Promise.all(covers.map(c => loadCover(items[c.i].album.image).finally(() => onProgress?.(++done, covers.length))));

  const canvas = document.createElement('canvas');
  canvas.width = size.w;
  canvas.height = size.h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('O navegador não conseguiu criar uma imagem desse tamanho');
  const k = size.w / layout.W;
  ctx.imageSmoothingQuality = 'high';

  ctx.fillStyle = settings.background;
  ctx.fillRect(0, 0, size.w, size.h);

  // área interna (dentro da borda) recorta as capas
  const inset = layout.inset * k;
  ctx.save();
  ctx.beginPath();
  ctx.rect(inset, inset, size.w - 2 * inset, size.h - 2 * inset);
  ctx.clip();
  ctx.translate(inset, inset);

  const blur = (8 + settings.shadow / 6) * k;
  const shadow = `rgba(0,0,0,${(settings.shadow / 100) * 0.85})`;
  // a capa de índice 0 fica por cima: desenha da última para a primeira
  const order = covers.map((c, n) => ({ c, img: images[n] })).sort((a, b) => b.c.i - a.c.i);
  for (const { c, img } of order) {
    const x = c.x * k, y = c.y * k, s = c.s * k;
    if (settings.shadow) {
      ctx.save();
      ctx.shadowColor = shadow;
      ctx.shadowBlur = blur;
      ctx.fillStyle = '#222';
      ctx.fillRect(x, y, s, s);
      ctx.restore();
    }
    // object-fit: cover (capas quase sempre já são quadradas)
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const box = cropBox(items[c.i].crop);
    ctx.drawImage(img, (img.naturalWidth - side) / 2 + box.left * side, (img.naturalHeight - side) / 2 + box.top * side, side * box.side, side * box.side, x, y, s, s);
  }
  ctx.restore();
  return canvas;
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
