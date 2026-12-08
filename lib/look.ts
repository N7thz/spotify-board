// Aparência do pôster que o editor (CSS) e o arquivo baixado (canvas) precisam desenhar igual:
// moldura, passe-partout, borda e vão das capas, ajustes de imagem e textura.
import type { Fx, FrameStyle, Item, Mat, Settings, TextureKind, Tone } from './types';

export const FRAME_STYLES: { id: FrameStyle; label: string; color: string; width: number }[] = [
  { id: 'none', label: 'Nenhuma', color: '#111111', width: 0 },
  { id: 'fina', label: 'Fina', color: '#111111', width: 8 },
  { id: 'galeria', label: 'Galeria', color: '#f4f1ea', width: 30 },
  { id: 'madeira', label: 'Madeira', color: '#8a5a33', width: 22 },
  { id: 'dupla', label: 'Dupla', color: '#111111', width: 14 },
];

export const TEXTURES: { id: TextureKind; label: string; hint: string }[] = [
  { id: 'none', label: 'Nenhuma', hint: '' },
  { id: 'grao', label: 'Grão', hint: 'Grão fino de filme' },
  { id: 'papel', label: 'Papel', hint: 'Papel envelhecido, levemente amarelado' },
  { id: 'xerox', label: 'Xerox', hint: 'Cópia gasta, com pontos e manchas' },
];

export const TONES: { id: Tone; label: string }[] = [
  { id: 'none', label: 'Natural' },
  { id: 'sepia', label: 'Sépia' },
  { id: 'quente', label: 'Quente' },
  { id: 'frio', label: 'Frio' },
];

export const DEFAULT_MAT: Mat = { frameW: 500, frameH: 700, windowW: 400, windowH: 600, lip: 5, color: '#f7f5f0' };

/** Passe-partout válido? Devolve o que fica visível depois da aba da moldura, ou o erro. */
export function matStatus(m: Mat | undefined) {
  if (!m) return null;
  const vals = [m.frameW, m.frameH, m.windowW, m.windowH, m.lip];
  if (vals.some(v => !Number.isFinite(v) || v < 0) || !m.frameW || !m.frameH || !m.windowW || !m.windowH)
    return { ok: false as const, error: 'Preencha as medidas da moldura e da janela.' };
  if (m.windowW >= m.frameW || m.windowH >= m.frameH)
    return { ok: false as const, error: 'A janela precisa ser menor que a moldura.' };
  const x = (m.frameW - m.windowW) / 2, y = (m.frameH - m.windowH) / 2;
  if (x <= m.lip || y <= m.lip)
    return { ok: false as const, error: `A aba da moldura (${m.lip} mm) cobre toda a margem: aumente a moldura ou diminua a janela.` };
  return { ok: true as const, marginX: x, marginY: y, visibleX: x - m.lip, visibleY: y - m.lip };
}
export const matOn = (s: Settings) => !!matStatus(s.mat)?.ok;

export const frameOn = (s: Settings) => !!s.frame && s.frame.style !== 'none' && s.frame.width > 0;

/** Margens (mm) entre a borda do papel e a área da colagem. */
export function margins(s: Settings) {
  const st = matStatus(s.mat);
  if (st?.ok) return { x: st.marginX, y: st.marginY };
  const fb = frameOn(s) ? s.frame!.width : 0;
  return { x: fb + s.border, y: fb + s.border };
}

/** Cor da margem: a do passe-partout, ou a cor de fundo. */
export const marginColor = (s: Settings) => (matOn(s) ? s.mat!.color : s.background);

/** Caixa desenhada de uma capa: o lugar do layout menos o vão (tudo em px do pôster). */
export function coverBox(c: { x: number; y: number; s: number }, gapPx: number) {
  const g = Math.min(gapPx, c.s * 0.8);
  return { x: c.x + g / 2, y: c.y + g / 2, s: c.s - g };
}

const n = (v: number | undefined, d = 100) => (v === undefined ? d : v);
const TONE_CSS: Record<Tone, string> = {
  none: '',
  sepia: 'sepia(85%)',
  quente: 'sepia(35%) saturate(125%) hue-rotate(-8deg)',
  frio: 'sepia(30%) hue-rotate(170deg) saturate(110%)',
};
function fxCss(fx: Fx | undefined) {
  if (!fx) return '';
  const parts: string[] = [];
  if (n(fx.brightness) !== 100) parts.push(`brightness(${n(fx.brightness)}%)`);
  if (n(fx.contrast) !== 100) parts.push(`contrast(${n(fx.contrast)}%)`);
  if (n(fx.saturate) !== 100) parts.push(`saturate(${n(fx.saturate)}%)`);
  if (n(fx.gray, 0)) parts.push(`grayscale(${n(fx.gray, 0)}%)`);
  if (fx.tone && fx.tone !== 'none') parts.push(TONE_CSS[fx.tone]);
  return parts.join(' ');
}
/** Filtro CSS da capa: os ajustes do pôster e depois os da capa (o canvas aceita a mesma string em ctx.filter). */
export const coverFilter = (s: Settings, it: Item) => [fxCss(s.fx), fxCss(it.fx)].filter(Boolean).join(' ') || 'none';

export const fxIsDefault = (fx: Fx | undefined) => !fxCss(fx);
/** A capa tem alguma edição própria? (mostra a etiqueta "editada" na lista) */
export const isEdited = (it: Item) =>
  !fxIsDefault(it.fx) || !!it.tilt || !!it.rot90 || !!it.flip || it.shadow !== undefined || (it.opacity !== undefined && it.opacity < 100);

/** Ângulo total da capa (giro de 90° + inclinação). */
export const coverAngle = (it: Item) => (it.rot90 ?? 0) + (it.tilt ?? 0);

/** Sombra da capa (0–100): a própria ou a do pôster. */
export const coverShadow = (s: Settings, it: Item) => (it.shadow ?? s.shadow);

/**
 * Textura como SVG (feTurbulence), no tamanho do pôster em px. O mesmo SVG vira fundo no editor
 * e imagem no canvas, então o grão tem a mesma escala nos dois.
 */
export function textureSvg(kind: TextureKind, W: number, H: number) {
  const spec: Record<Exclude<TextureKind, 'none'>, string> = {
    grao: `<filter id="f"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3"/><feColorMatrix type="saturate" values="0"/></filter><rect width="100%" height="100%" filter="url(#f)"/>`,
    papel: `<filter id="f"><feTurbulence type="fractalNoise" baseFrequency="0.012 0.02" numOctaves="4" seed="7"/><feColorMatrix values="0 0 0 0 0.86  0 0 0 0 0.78  0 0 0 0 0.62  0 0 0 1.4 -0.35"/></filter><rect width="100%" height="100%" fill="#efe4cc"/><rect width="100%" height="100%" filter="url(#f)"/>`,
    xerox: `<filter id="f"><feTurbulence type="fractalNoise" baseFrequency="0.55" numOctaves="1" seed="11"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncR type="discrete" tableValues="0 1 1 1"/><feFuncG type="discrete" tableValues="0 1 1 1"/><feFuncB type="discrete" tableValues="0 1 1 1"/></feComponentTransfer></filter><rect width="100%" height="100%" filter="url(#f)"/>`,
  };
  if (kind === 'none') return '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${spec[kind]}</svg>`;
}
/** Como a textura se mistura com o pôster. */
export const TEXTURE_BLEND: Record<Exclude<TextureKind, 'none'>, 'overlay' | 'multiply'> = {
  grao: 'overlay',
  papel: 'multiply',
  xerox: 'multiply',
};
export const textureUrl = (kind: TextureKind, W: number, H: number) =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(textureSvg(kind, W, H))}`;

/** Algo no pôster depende de ctx.filter no download? (o Safari não tem: avisar) */
export const usesFilters = (s: Settings, items: Item[]) => !fxIsDefault(s.fx) || items.some(it => !fxIsDefault(it.fx));
