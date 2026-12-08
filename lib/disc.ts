// Disco (CD com a capa impressa) e a caixinha de acrílico, em SVG: o editor usa como <img>/fundo e o canvas desenha
// a mesma imagem, então os dois saem iguais. Coordenadas em 0–100.

const svgUrl = (body: string, defs = '') =>
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none"><defs>${defs}</defs>${body}</svg>`);

/** Onde o disco fica dentro da caixa (fração do lado da caixa): um pouco à direita, por causa da dobradiça. */
export const DISC_IN_CASE = { cx: 0.535, cy: 0.5, d: 0.86 };

/** Brilho, sulcos, borda e miolo do disco, por cima da capa recortada em círculo. `hole` é a cor que aparece pelo furo. */
export function discOverlayUrl(hole: string) {
  const grooves = [20, 23.5, 27, 30.5, 34, 37.5, 41, 44.5].map(r => `<circle cx="50" cy="50" r="${r}" fill="none" stroke="#fff" stroke-opacity=".08" stroke-width=".3"/>`).join('');
  const holes = [45, 135, 225, 315].map(a => {
    const x = 50 + 6.2 * Math.cos((a * Math.PI) / 180), y = 50 + 6.2 * Math.sin((a * Math.PI) / 180);
    return `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="1" fill="#000" fill-opacity=".75"/>`;
  }).join('');
  return svgUrl(
    `<circle cx="50" cy="50" r="50" fill="url(#sheen)"/>${grooves}` +
      `<circle cx="50" cy="50" r="49.5" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width=".9"/>` +
      `<circle cx="50" cy="50" r="46.8" fill="none" stroke="#000" stroke-opacity=".15" stroke-width=".4"/>` +
      `<circle cx="50" cy="50" r="17" fill="#d8dade" fill-opacity=".22" stroke="#fff" stroke-opacity=".45" stroke-width=".4"/>` +
      `<circle cx="50" cy="50" r="13.2" fill="#151515" stroke="#000" stroke-opacity=".6" stroke-width=".5"/>` +
      `<circle cx="50" cy="50" r="9.5" fill="none" stroke="#fff" stroke-opacity=".2" stroke-width=".6"/>` +
      holes +
      `<circle cx="50" cy="50" r="3.9" fill="${hole}" stroke="#fff" stroke-opacity=".3" stroke-width=".4"/>`,
    `<linearGradient id="sheen" x1="0" y1="0" x2="1" y2="1">` +
      `<stop offset="0" stop-color="#fff" stop-opacity=".26"/><stop offset=".32" stop-color="#fff" stop-opacity="0"/>` +
      `<stop offset=".62" stop-color="#fff" stop-opacity="0"/><stop offset=".8" stop-color="#fff" stop-opacity=".14"/>` +
      `<stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`,
  );
}

/** Fundo da caixa: acrílico escurecido (o disco vai por cima). */
export const caseBackUrl = () =>
  svgUrl(`<rect x="0" y="0" width="100" height="100" rx="1.6" fill="#0c0c0c" fill-opacity=".38"/><rect x="0" y="0" width="100" height="100" rx="1.6" fill="#fff" fill-opacity=".05"/>`);

/** Frente da caixa: arestas, dobradiça com as travas e reflexo do acrílico. */
export function caseFrontUrl() {
  const notches = [12, 44, 76].map(y => `<rect x="1.3" y="${y}" width="5.4" height="10" rx=".7" fill="#fff" fill-opacity=".06" stroke="#fff" stroke-opacity=".6" stroke-width=".5"/>`).join('');
  const tabs = [22, 70].map(x => `<rect x="${x}" y=".6" width="9" height="1.6" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width=".35"/><rect x="${x}" y="97.8" width="9" height="1.6" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width=".35"/>`).join('');
  return svgUrl(
    `<polygon points="0,0 64,0 0,64" fill="url(#gloss)"/><polygon points="100,46 100,100 46,100" fill="#fff" fill-opacity=".05"/>` +
      `<rect x=".5" y=".5" width="99" height="99" rx="1.6" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width=".9"/>` +
      `<rect x="2.7" y="2.7" width="94.6" height="94.6" rx=".8" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width=".45"/>` +
      `<line x1="8" y1="1" x2="8" y2="99" stroke="#fff" stroke-opacity=".6" stroke-width=".6"/>` +
      `<line x1="5" y1="1" x2="5" y2="99" stroke="#fff" stroke-opacity=".25" stroke-width=".35"/>` +
      notches + tabs,
    `<linearGradient id="gloss" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".2"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`,
  );
}
