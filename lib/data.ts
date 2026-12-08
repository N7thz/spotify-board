import 'server-only';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { Album, Config, Ranking } from './types';
import { normalizeItem, normalizeSettings, PRESETS } from './layout';
import { listAccounts, topFile } from './accounts';

const ROOT = process.cwd();
export const CONFIG_FILE = path.join(ROOT, 'poster.json');

type RawTrack = {
  rank: number;
  track?: string;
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

/** Os mais ouvidos da conta ativa. */
export async function readRanking(): Promise<{ ranking: Ranking; generatedAt: string | null }> {
  try {
    const { activeId } = await listAccounts();
    const data = JSON.parse(await fs.readFile(topFile(activeId!), 'utf8'));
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

/** A faixa do álbum que a conta ativa mais ouviu (soma 101 − posição em todos os períodos). */
export async function topTrackOf(albumId: string): Promise<string | undefined> {
  try {
    const { activeId } = await listAccounts();
    const data = JSON.parse(await fs.readFile(topFile(activeId!), 'utf8'));
    const score = new Map<string, number>();
    for (const list of Object.values(data.ranges ?? {}) as RawTrack[][])
      for (const t of list) if (t.album.id === albumId && t.track) score.set(t.track, (score.get(t.track) ?? 0) + 101 - t.rank);
    return [...score].sort((a, b) => b[1] - a[1])[0]?.[0];
  } catch {
    return undefined;
  }
}

export function defaultConfig(ranking: Ranking): Config {
  return {
    items: ranking.long_term.slice(0, 20).map((album, i) => ({ album, scale: PRESETS.destaques.scale(i) })),
    settings: { format: '50x70', preset: 'destaques', seed: 1, overlap: 15, shadow: 50, border: 0, background: '#111111' },
  };
}

// ---------- pôsteres: um arquivo por pôster em posters/<id>.json ----------
export const POSTERS_DIR = path.join(ROOT, 'posters');
const TRASH_DIR = path.join(POSTERS_DIR, '.lixeira');
export const DEFAULT_ID = 'meu-poster';
const DEFAULT_NAME = 'Meu pôster';

export type PosterMeta = { id: string; name: string; count: number; mtime: number };
type Stored = Config & { name?: string };

const validId = (id: string) => /^[a-z0-9][a-z0-9-]{0,59}$/.test(id);
const fileOf = (id: string) => {
  if (!validId(id)) throw new Error('Nome de pôster inválido');
  return path.join(POSTERS_DIR, `${id}.json`);
};
const exists = (p: string) => fs.stat(p).then(() => true, () => false);

/** Na primeira vez, o poster.json antigo vira o primeiro pôster da pasta (o arquivo antigo fica onde está). */
async function ensureDir() {
  if (await exists(POSTERS_DIR)) return;
  await fs.mkdir(POSTERS_DIR, { recursive: true });
  try {
    const old: Stored = JSON.parse(await fs.readFile(CONFIG_FILE, 'utf8'));
    await fs.writeFile(fileOf(DEFAULT_ID), JSON.stringify({ name: DEFAULT_NAME, ...old }, null, 2));
  } catch { /* sem poster.json: começa vazio */ }
}

export async function listPosters(): Promise<PosterMeta[]> {
  await ensureDir();
  const files = (await fs.readdir(POSTERS_DIR)).filter(f => f.endsWith('.json') && validId(f.slice(0, -5)));
  const metas = await Promise.all(files.map(async f => {
    const id = f.slice(0, -5);
    try {
      const [raw, st] = await Promise.all([fs.readFile(fileOf(id), 'utf8'), fs.stat(fileOf(id))]);
      const data: Stored = JSON.parse(raw);
      return { id, name: data.name || id, count: data.items?.length ?? 0, mtime: st.mtimeMs };
    } catch {
      return null; // arquivo quebrado: fica fora da lista
    }
  }));
  return metas.filter((m): m is PosterMeta => !!m).sort((a, b) => b.mtime - a.mtime);
}

export async function readPoster(id: string): Promise<{ config: Config; name: string; mtime: number } | null> {
  await ensureDir();
  try {
    const [raw, st] = await Promise.all([fs.readFile(fileOf(id), 'utf8'), fs.stat(fileOf(id))]);
    const data: Stored = JSON.parse(raw);
    return { config: { items: data.items.map(normalizeItem), settings: normalizeSettings(data.settings) }, name: data.name || id, mtime: st.mtimeMs };
  } catch {
    return null;
  }
}

/** Grava o pôster (cria se não existir). Sem name, mantém o nome que já tinha. */
export async function writePoster(id: string, config: Config, name?: string) {
  await ensureDir();
  const file = fileOf(id);
  let keep = name;
  if (!keep) { try { keep = (JSON.parse(await fs.readFile(file, 'utf8')) as Stored).name; } catch { /* novo */ } }
  await fs.writeFile(file, JSON.stringify({ name: keep || (id === DEFAULT_ID ? DEFAULT_NAME : id), items: config.items, settings: config.settings }, null, 2));
  return (await fs.stat(file)).mtimeMs;
}

const slug = (name: string) =>
  name.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'poster';

export async function createPoster(name: string, config: Config) {
  await ensureDir();
  const base = slug(name);
  let id = base;
  for (let n = 2; await exists(fileOf(id)); n++) id = `${base}-${n}`;
  await writePoster(id, config, name);
  return id;
}

export async function renamePoster(id: string, name: string) {
  const p = await readPoster(id);
  if (!p) throw new Error('Pôster não encontrado');
  await writePoster(id, p.config, name);
}

/** Apagar = mover para posters/.lixeira (dá para recuperar à mão). O último pôster não pode ser apagado. */
export async function deletePoster(id: string) {
  const all = await listPosters();
  if (!all.some(p => p.id === id)) throw new Error('Pôster não encontrado');
  if (all.length <= 1) throw new Error('Este é o único pôster: crie outro antes de apagar');
  await fs.mkdir(TRASH_DIR, { recursive: true });
  await fs.rename(fileOf(id), path.join(TRASH_DIR, `${id}-${Date.now()}.json`));
}
