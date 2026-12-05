import 'server-only';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { Album, Config, Ranking } from './types';
import { normalizeItem, normalizeSettings, PRESETS } from './layout';

const ROOT = process.cwd();
export const CONFIG_FILE = path.join(ROOT, 'poster.json');

type RawTrack = {
  rank: number;
  album: { id: string; name: string; type: string; total_tracks: number; release_date?: string; url: string; image: string; artists: string[] };
};

/** Agrupa as faixas mais ouvidas por álbum: cada faixa vale 101 − posição. Singles soltos ficam de fora. */
function rank(tracks: RawTrack[]): Album[] {
  const map = new Map<string, Album & { score: number }>();
  for (const t of tracks) {
    if (t.album.type === 'single' && t.album.total_tracks < 4) continue;
    const a = map.get(t.album.id) ?? {
      id: t.album.id, name: t.album.name, artists: t.album.artists, image: t.album.image, url: t.album.url,
      year: t.album.release_date?.slice(0, 4), score: 0,
    };
    a.score += 101 - t.rank;
    map.set(t.album.id, a);
  }
  return [...map.values()].sort((a, b) => b.score - a.score).map(({ score: _s, ...a }) => a);
}

export async function readRanking(): Promise<{ ranking: Ranking; generatedAt: string | null }> {
  try {
    const data = JSON.parse(await fs.readFile(path.join(ROOT, 'data/top.json'), 'utf8'));
    return {
      generatedAt: data.generated_at,
      ranking: {
        long_term: rank(data.ranges.long_term ?? []),
        medium_term: rank(data.ranges.medium_term ?? []),
        short_term: rank(data.ranges.short_term ?? []),
      },
    };
  } catch {
    return { generatedAt: null, ranking: { long_term: [], medium_term: [], short_term: [] } };
  }
}

export function defaultConfig(ranking: Ranking): Config {
  return {
    items: ranking.long_term.slice(0, 20).map((album, i) => ({ album, scale: PRESETS.destaques.scale(i) })),
    settings: { format: '50x70', preset: 'destaques', seed: 1, overlap: 15, shadow: 50, border: 0, background: '#111111' },
  };
}

export async function readConfig(): Promise<{ config: Config | null; mtime: number }> {
  try {
    const [raw, st] = await Promise.all([fs.readFile(CONFIG_FILE, 'utf8'), fs.stat(CONFIG_FILE)]);
    const config: Config = JSON.parse(raw);
    return { config: { items: config.items.map(normalizeItem), settings: normalizeSettings(config.settings) }, mtime: st.mtimeMs };
  } catch {
    return { config: null, mtime: 0 };
  }
}

export async function writeConfig(config: Config) {
  await fs.writeFile(CONFIG_FILE, JSON.stringify(config, null, 2));
  return (await fs.stat(CONFIG_FILE)).mtimeMs;
}
