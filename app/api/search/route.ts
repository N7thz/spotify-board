import type { NextRequest } from 'next/server';
import type { Album } from '@/lib/types';

// O Spotify aceita no máximo 10 resultados por busca; o editor pede mais com offset.
// Busca de álbuns no Spotify com o token do próprio app (client credentials): não precisa de login.
let token: { value: string; expires: number } | null = null;

async function appToken() {
  if (token && Date.now() < token.expires) return token.value;
  const id = process.env.SPOTIFY_CLIENT_ID, secret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!id || !secret) throw new Error('SPOTIFY_CLIENT_ID/SECRET ausentes no .env');
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(`${id}:${secret}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials' }),
  });
  if (!res.ok) throw new Error(`token do Spotify: ${res.status}`);
  const t = await res.json();
  token = { value: t.access_token, expires: Date.now() + (t.expires_in - 60) * 1000 };
  return token.value;
}

type SpotifyAlbum = {
  id: string; name: string; release_date?: string; album_type: string;
  artists: { name: string }[]; images: { url: string; width: number }[]; external_urls: { spotify: string };
};

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get('q')?.trim();
  const offset = Number(req.nextUrl.searchParams.get('offset') || 0);
  if (!q) return Response.json({ albums: [], total: 0 });
  try {
    const params = new URLSearchParams({ q, type: 'album', market: 'BR', limit: '10', offset: String(offset) });
    const res = await fetch(`https://api.spotify.com/v1/search?${params}`, { headers: { Authorization: `Bearer ${await appToken()}` } });
    if (!res.ok) return Response.json({ error: `O Spotify respondeu ${res.status}.` }, { status: 502 });
    const data = await res.json();
    const albums: (Album & { type: string })[] = data.albums.items.filter(Boolean).map((a: SpotifyAlbum) => ({
      id: a.id,
      name: a.name,
      artists: a.artists.map(x => x.name),
      image: [...a.images].sort((x, y) => y.width - x.width)[0]?.url ?? '',
      url: a.external_urls.spotify,
      year: a.release_date?.slice(0, 4),
      type: a.album_type,
    }));
    return Response.json({ albums, total: data.albums.total });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : 'Falha na busca' }, { status: 502 });
  }
}
