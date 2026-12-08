export type Album = {
  id: string;
  name: string;
  artists: string[];
  image: string; // capa de 640 px do Spotify
  url: string;
  year?: string;
};

/** Área da capa que aparece: centro (x, y de 0 a 1) e zoom (1 = capa inteira) */
export type Crop = { x: number; y: number; zoom: number };

/** scale: tamanho da capa em % de uma capa P (50–400, passo 25); M = 200, G = 300 */
/**
 * z: camada escolhida à mão (maior = por cima); sem z, a capa fica na ordem da lista, abaixo das que têm z.
 * pos: lugar fixo da capa: centro em fração da área da colagem (0–1) e, se houver, lado `s` em fração da largura.
 *   Sem pos, o layout automático escolhe o lugar e o tamanho.
 */
export type Pos = { x: number; y: number; s?: number };
export type Item = {
  album: Album; scale: number; crop?: Crop; z?: number; pos?: Pos;
  /** ajustes de imagem só desta capa (somam com os do pôster) */
  fx?: Fx;
  /** inclinação em graus (−15 a 15) */
  tilt?: number;
  /** giro em passos de 90° */
  rot90?: 0 | 90 | 180 | 270;
  /** espelhada na horizontal */
  flip?: boolean;
  /** sombra própria (0–100); sem valor, usa a do pôster */
  shadow?: number;
  /** opacidade (10–100); sem valor, 100 */
  opacity?: number;
  /** formato desta capa na colagem; sem valor, o do pôster */
  shape?: CoverShape;
  /** ficha do álbum buscada no Spotify (usada nos pôsteres de um álbum só) */
  info?: AlbumInfo;
};

/** Colagem de capas ou pôster de um álbum só (a capa nº 1) */
export type PosterKind = 'colagem' | 'player' | 'album' | 'disco';
export type CoverShape = 'quadrado' | 'disco' | 'caixa';
export type AlbumInfo = {
  albumId: string;
  tracks: { name: string; ms: number }[];
  /** data de lançamento como o Spotify manda: AAAA, AAAA-MM ou AAAA-MM-DD */
  release?: string;
  label?: string;
  /** a faixa deste álbum que a conta ativa mais ouviu (sem ela, o player usa a 1ª) */
  topTrack?: string;
  fetchedAt: string;
};

export type Tone = 'none' | 'sepia' | 'quente' | 'frio';
/** Ajustes de imagem: 100 = sem mudança; gray 0–100 (preto e branco) */
export type Fx = { brightness?: number; contrast?: number; saturate?: number; gray?: number; tone?: Tone };

export type FrameStyle = 'none' | 'fina' | 'galeria' | 'madeira' | 'dupla';
export type TextureKind = 'none' | 'grao' | 'papel' | 'xerox';

/** Passe-partout: medidas em mm. O papel sai no tamanho da moldura; a colagem fica na janela, centralizada. */
export type Mat = { frameW: number; frameH: number; windowW: number; windowH: number; lip: number; color: string };

export type PosterFormat =
  | 'A4' | 'A3' | 'A2' | 'A1'
  | '20x30' | '30x40' | '40x50' | '40x60' | '50x70' | '60x90' | '70x100'
  | '30x30' | '40x40' | '50x50' | '60x60';

export type Orientation = 'retrato' | 'paisagem';

export type Settings = {
  format: PosterFormat;
  orientation?: Orientation; // ausente = retrato
  preset: PresetId | 'custom';
  seed: number;
  overlap: number; // 0–30 (%): quanto cada capa passa do seu espaço
  shadow: number; // 0–100 (%)
  border: number; // mm de borda em volta da colagem
  background: string; // cor da borda / do fundo
  /** passe-partout ligado quando presente */
  mat?: Mat;
  /** moldura desenhada (impressa) em volta do pôster; espessura em mm */
  frame?: { style: FrameStyle; color: string; width: number };
  /** borda em volta de cada capa: espessura e cantos em mm */
  coverBorder?: { width: number; color: string; radius: number };
  /** vão entre as capas, em mm (com vão, a sobreposição fica em 0) */
  gap?: number;
  /** ajustes de imagem do pôster todo */
  fx?: Fx;
  /** textura por cima de tudo; amount 0–100 */
  texture?: { kind: TextureKind; amount: number };
  /** tipo de pôster; sem valor, colagem */
  kind?: PosterKind;
  /** formato das capas na colagem */
  shape?: CoverShape;
  /** pôsteres de um álbum só: ponto da música (0–100), cor manual do card/fundo e cor do papel */
  single?: { progress?: number; accent?: string; paper?: string };
};

export type PresetId = 'destaques' | 'gigante' | 'uniforme' | 'mosaico';

export type Config = { items: Item[]; settings: Settings };

export type Ranking = Record<'long_term' | 'medium_term' | 'short_term', Album[]>;
