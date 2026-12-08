import type { NextRequest } from 'next/server';
import type { AlbumInfo } from '@/lib/types';
import { spotifyGet } from '@/lib/spotify-app';
import { topTrackOf } from '@/lib/data';

type Track = { name: string; duration_ms: number };
type Page = { items: Track[]; next: string | null };
type SpotifyAlbum = { id: string; release_date?: string; label?: string; tracks: Page };

// Ficha de um álbum para os pôsteres de um álbum só: faixas com duração, lançamento, gravadora e a faixa mais ouvida.
export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('id') ?? '';
  if (!/^[A-Za-z0-9]{10,40}$/.test(id)) return Response.json({ error: 'Álbum inválido.' }, { status: 400 });
  try {
    const album = await spotifyGet<SpotifyAlbum>(`/albums/${id}?market=BR`);
    const tracks = [...album.tracks.items];
    // álbuns com mais de 50 faixas vêm em páginas
    for (let next = album.tracks.next, n = 0; next && n < 10; n++) {
      const page = await spotifyGet<Page>(next);
      tracks.push(...page.items);
      next = page.next;
    }
    const info: AlbumInfo = {
      albumId: album.id,
      tracks: tracks.filter(Boolean).map(t => ({ name: t.name, ms: t.duration_ms })),
      release: album.release_date,
      label: album.label?.trim() || undefined,
      topTrack: await topTrackOf(album.id),
      fetchedAt: new Date().toISOString(),
    };
    return Response.json(info);
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : 'Não consegui buscar o álbum no Spotify.' }, { status: 502 });
  }
}
