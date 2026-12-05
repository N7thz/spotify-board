// Faz login no Spotify (uma vez), baixa as faixas mais ouvidas e salva em data/top.json.
// Uso: node fetch.mjs
import http from 'node:http';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';

const PORT = 3000;
const REDIRECT_URI = `http://127.0.0.1:${PORT}/api/auth/callback/spotify`;
const TOKEN_FILE = '.spotify-token.json';
const RANGES = ['short_term', 'medium_term', 'long_term'];

function loadEnv() {
  for (const line of fs.readFileSync('.env', 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
    if (m) process.env[m[1]] ??= m[2].replace(/^["']|["']$/g, '');
  }
}
loadEnv();
const { SPOTIFY_CLIENT_ID: ID, SPOTIFY_CLIENT_SECRET: SECRET } = process.env;
const basic = 'Basic ' + Buffer.from(`${ID}:${SECRET}`).toString('base64');

async function tokenRequest(params) {
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { Authorization: basic, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  });
  if (!res.ok) throw new Error(`token: ${res.status} ${await res.text()}`);
  const t = await res.json();
  t.expires_at = Date.now() + t.expires_in * 1000 - 60_000;
  return t;
}

function login() {
  const state = crypto.randomBytes(12).toString('hex');
  const url = 'https://accounts.spotify.com/authorize?' + new URLSearchParams({
    client_id: ID, response_type: 'code', redirect_uri: REDIRECT_URI,
    scope: 'user-top-read', state,
  });
  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      const u = new URL(req.url, REDIRECT_URI);
      if (u.pathname !== '/api/auth/callback/spotify') { res.writeHead(404).end(); return; }
      const code = u.searchParams.get('code');
      if (u.searchParams.get('state') !== state || !code) {
        res.writeHead(400).end('Login cancelado ou inválido.');
        server.close(); reject(new Error(u.searchParams.get('error') || 'state inválido'));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        .end('<p style="font:16px system-ui">Pronto! Pode fechar esta aba e voltar ao terminal.</p>');
      server.close();
      try { resolve(await tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT_URI })); }
      catch (e) { reject(e); }
    });
    server.on('error', reject);
    server.listen(PORT, '127.0.0.1', () => {
      console.log('Abrindo o navegador para autorizar o Spotify...\nSe não abrir, acesse:\n' + url);
      execFile('rundll32', ['url.dll,FileProtocolHandler', url]);
    });
  });
}

async function getToken() {
  if (fs.existsSync(TOKEN_FILE)) {
    let t = JSON.parse(fs.readFileSync(TOKEN_FILE, 'utf8'));
    if (Date.now() < t.expires_at) return t;
    if (t.refresh_token) {
      const n = await tokenRequest({ grant_type: 'refresh_token', refresh_token: t.refresh_token });
      t = { ...t, ...n };
      fs.writeFileSync(TOKEN_FILE, JSON.stringify(t));
      return t;
    }
  }
  const t = await login();
  fs.writeFileSync(TOKEN_FILE, JSON.stringify(t));
  return t;
}

async function api(token, path) {
  const res = await fetch('https://api.spotify.com/v1' + path, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

const { access_token } = await getToken();
const out = { generated_at: new Date().toISOString(), ranges: {} };
for (const range of RANGES) {
  const tracks = [];
  for (const offset of [0, 49]) { // a API devolve no máximo 99 faixas por período
    const page = await api(access_token, `/me/top/tracks?time_range=${range}&limit=50&offset=${offset}`);
    tracks.push(...page.items.slice(offset ? 1 : 0));
  }
  out.ranges[range] = tracks.map((t, i) => ({
    rank: i + 1,
    track: t.name,
    album: {
      id: t.album.id, name: t.album.name, type: t.album.album_type,
      total_tracks: t.album.total_tracks, release_date: t.album.release_date,
      url: t.album.external_urls.spotify,
      image: t.album.images?.[0]?.url,
      artists: t.album.artists.map(a => a.name),
    },
  }));
  console.log(`${range}: ${tracks.length} faixas`);
}
fs.mkdirSync('data', { recursive: true });
fs.writeFileSync('data/top.json', JSON.stringify(out, null, 2));
console.log('Salvo em data/top.json');
