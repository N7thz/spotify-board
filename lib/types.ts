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
export type Item = { album: Album; scale: number; crop?: Crop };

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
};

export type PresetId = 'destaques' | 'gigante' | 'uniforme' | 'mosaico';

export type Config = { items: Item[]; settings: Settings };

export type Ranking = Record<'long_term' | 'medium_term' | 'short_term', Album[]>;
