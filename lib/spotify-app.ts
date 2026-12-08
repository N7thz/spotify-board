import 'server-only';

// Token do próprio app (client credentials): serve para busca e fichas de álbum, sem login de usuário.
let token: { value: string; expires: number } | null = null;

export async function appToken() {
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

export async function spotifyGet<T>(url: string): Promise<T> {
  const res = await fetch(url.startsWith('http') ? url : `https://api.spotify.com/v1${url}`, { headers: { Authorization: `Bearer ${await appToken()}` } });
  if (!res.ok) throw new Error(`O Spotify respondeu ${res.status}.`);
  return res.json();
}
