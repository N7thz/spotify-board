// Contas do Spotify: login, token, download dos mais ouvidos e conta ativa.
// Usado pelo app e pelo fetch.mjs (o Node lê este .ts direto), então: sem 'server-only' e sem imports relativos.
//
//   .spotify/<id>.json            token da conta (fora do git)
//   .spotify/ativa                id da conta ativa
//   data/contas/<id>/conta.json   nome e foto
//   data/contas/<id>/top.json     faixas mais ouvidas
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = process.cwd();
const TOKEN_DIR = path.join(ROOT, '.spotify');
const ACTIVE_FILE = path.join(TOKEN_DIR, 'ativa');
const DATA_DIR = path.join(ROOT, 'data', 'contas');
const LEGACY_TOKEN = path.join(ROOT, '.spotify-token.json');
const LEGACY_TOP = path.join(ROOT, 'data', 'top.json');

const PORT = 3000;
export const REDIRECT_URI = `http://127.0.0.1:${PORT}/api/auth/callback/spotify`;
const RANGES = ['short_term', 'medium_term', 'long_term'];
const LOGIN_TIMEOUT = 5 * 60_000;

export type Account = { id: string; name: string; image: string | null; updatedAt: string | null; needsLogin: boolean };
export type ErrorCode = 'forbidden' | 'expired' | 'other';

type Meta = { name: string; image: string | null; spotifyId: string | null; needsLogin: boolean; addedAt: number };
type Token = { access_token: string; refresh_token?: string; expires_at: number };
type Me = { id: string; display_name?: string | null; images?: { url: string; width: number | null }[] };

export class SpotifyError extends Error {
  code: ErrorCode;
  constructor(message: string, code: ErrorCode = 'other') {
    super(message);
    this.code = code;
  }
}

const FORBIDDEN = 'O Spotify recusou esta conta: o app está em modo de desenvolvimento e só aceita contas cadastradas. '
  + 'Em developer.spotify.com/dashboard, abra o app, vá em Settings → User Management, adicione o nome e o e-mail da conta e tente de novo.';
const EXPIRED = 'O acesso desta conta expirou ou foi revogado. Entre de novo.';

// ---------- arquivos ----------
const validId = (id: string) => /^[A-Za-z0-9_-]{1,64}$/.test(id);
const safeId = (id: string) => id.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 64);
const check = (id: string) => {
  if (!validId(id)) throw new SpotifyError('Conta inválida');
  return id;
};
const tokenFile = (id: string) => path.join(TOKEN_DIR, `${check(id)}.json`);
const accountDir = (id: string) => path.join(DATA_DIR, check(id));
const metaFile = (id: string) => path.join(accountDir(id), 'conta.json');
export const topFile = (id: string) => path.join(accountDir(id), 'top.json');

async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8')) as T;
  } catch {
    return null;
  }
}
async function writeJson(file: string, data: unknown) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(data, null, 2));
}

// ---------- Spotify ----------
async function request(url: string, init: RequestInit) {
  try {
    return await fetch(url, { ...init, cache: 'no-store', signal: AbortSignal.timeout(15_000) });
  } catch {
    throw new SpotifyError('Não consegui falar com o Spotify. Confira a internet e tente de novo.');
  }
}

function credentials() {
  const id = process.env.SPOTIFY_CLIENT_ID, secret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!id || !secret) throw new SpotifyError('SPOTIFY_CLIENT_ID/SECRET ausentes no .env');
  return { id, basic: 'Basic ' + Buffer.from(`${id}:${secret}`).toString('base64') };
}

async function tokenRequest(params: Record<string, string>): Promise<Token> {
  const res = await request('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { Authorization: credentials().basic, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  });
  if (!res.ok) {
    const body = await res.text();
    if (body.includes('invalid_grant')) throw new SpotifyError(EXPIRED, 'expired');
    throw new SpotifyError(`O Spotify recusou o login (${res.status}).`);
  }
  const t = await res.json();
  return { ...t, expires_at: Date.now() + t.expires_in * 1000 - 60_000 };
}

async function api<T>(token: Token, route: string): Promise<T> {
  const res = await request('https://api.spotify.com/v1' + route, { headers: { Authorization: `Bearer ${token.access_token}` } });
  if (res.status === 401) throw new SpotifyError(EXPIRED, 'expired');
  if (res.status === 403) throw new SpotifyError(FORBIDDEN, 'forbidden');
  if (res.status === 429) throw new SpotifyError('O Spotify pediu uma pausa (muitas requisições). Espere um minuto e tente de novo.');
  if (!res.ok) throw new SpotifyError(`O Spotify respondeu ${res.status}.`);
  return res.json();
}

async function freshToken(token: Token): Promise<Token> {
  if (Date.now() < token.expires_at) return token;
  if (!token.refresh_token) throw new SpotifyError(EXPIRED, 'expired');
  const next = await tokenRequest({ grant_type: 'refresh_token', refresh_token: token.refresh_token });
  return { ...token, ...next };
}

type SpotifyTrack = {
  name: string;
  album: {
    id: string; name: string; album_type: string; total_tracks: number; release_date: string;
    external_urls: { spotify: string }; images?: { url: string }[]; artists: { name: string }[];
  };
};

async function downloadTop(token: Token) {
  const ranges: Record<string, unknown[]> = {};
  for (const range of RANGES) {
    const tracks: SpotifyTrack[] = [];
    for (const offset of [0, 49]) { // a API devolve no máximo 99 faixas por período
      const page = await api<{ items: SpotifyTrack[] }>(token, `/me/top/tracks?time_range=${range}&limit=50&offset=${offset}`);
      tracks.push(...page.items.slice(offset ? 1 : 0));
    }
    ranges[range] = tracks.map((t, i) => ({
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
  }
  return { generated_at: new Date().toISOString(), ranges };
}

const profile = (me: Me) => ({
  name: me.display_name || me.id,
  // a menor foto basta para o botão redondo
  image: [...(me.images ?? [])].sort((a, b) => (a.width ?? 0) - (b.width ?? 0))[0]?.url ?? null,
  spotifyId: me.id,
});

// ---------- contas ----------
async function ids() {
  const entries = await fs.readdir(DATA_DIR, { withFileTypes: true }).catch(() => []);
  const found = await Promise.all(entries
    .filter(e => e.isDirectory() && validId(e.name))
    .map(async e => ({ id: e.name, meta: await readJson<Meta>(metaFile(e.name)) })));
  return found
    .filter((a): a is { id: string; meta: Meta } => !!a.meta)
    .sort((a, b) => a.meta.addedAt - b.meta.addedAt);
}

/** Na primeira vez, o .spotify-token.json + data/top.json antigos viram a primeira conta (os arquivos antigos ficam). */
async function migrate() {
  if ((await ids()).length) return;
  let token = await readJson<Token>(LEGACY_TOKEN);
  const top = await readJson(LEGACY_TOP);
  if (!token && !top) return;
  let me: Me | null = null;
  if (token) {
    try {
      token = await freshToken(token);
      me = await api<Me>(token, '/me');
    } catch { /* sem internet ou token vencido: o nome vem na primeira atualização */ }
  }
  const id = me ? safeId(me.id) : 'principal';
  if (token) await writeJson(tokenFile(id), token);
  if (top) await writeJson(topFile(id), top);
  await writeJson(metaFile(id), { ...(me ? profile(me) : { name: 'Minha conta', image: null, spotifyId: null }), needsLogin: !token, addedAt: Date.now() });
  await setActive(id);
}

const shared = globalThis as typeof globalThis & { spotifyMigration?: Promise<void> | null; spotifyLogin?: Login | null };
const ensureMigrated = () => (shared.spotifyMigration ??= migrate().finally(() => { shared.spotifyMigration = null; }));

export async function listAccounts(): Promise<{ accounts: Account[]; activeId: string | null }> {
  await ensureMigrated();
  const accounts = await Promise.all((await ids()).map(async ({ id, meta }) => ({
    id,
    name: meta.name,
    image: meta.image,
    needsLogin: meta.needsLogin,
    updatedAt: (await readJson<{ generated_at?: string }>(topFile(id)))?.generated_at ?? null,
  })));
  const saved = (await fs.readFile(ACTIVE_FILE, 'utf8').catch(() => '')).trim();
  return { accounts, activeId: accounts.find(a => a.id === saved)?.id ?? accounts[0]?.id ?? null };
}

export async function setActive(id: string) {
  if (!(await readJson<Meta>(metaFile(id)))) throw new SpotifyError('Conta não encontrada');
  await fs.mkdir(TOKEN_DIR, { recursive: true });
  await fs.writeFile(ACTIVE_FILE, id);
}

/** Apaga o token e os mais ouvidos da conta. A última não pode ser removida. */
export async function removeAccount(id: string) {
  const { accounts } = await listAccounts();
  if (!accounts.some(a => a.id === id)) throw new SpotifyError('Conta não encontrada');
  if (accounts.length <= 1) throw new SpotifyError('Esta é a única conta: adicione outra antes de remover');
  await fs.rm(tokenFile(id), { force: true });
  await fs.rm(accountDir(id), { recursive: true, force: true });
  await setActive(accounts.find(a => a.id !== id)!.id);
}

/** Baixa de novo os mais ouvidos de uma conta. */
export async function updateAccount(id: string) {
  const meta = await readJson<Meta>(metaFile(id));
  if (!meta) throw new SpotifyError('Conta não encontrada');
  try {
    const saved = await readJson<Token>(tokenFile(id));
    if (!saved) throw new SpotifyError(EXPIRED, 'expired');
    const token = await freshToken(saved);
    if (token !== saved) await writeJson(tokenFile(id), token);
    const me = await api<Me>(token, '/me');
    await writeJson(topFile(id), await downloadTop(token));
    await writeJson(metaFile(id), { ...meta, ...profile(me), needsLogin: false });
  } catch (e) {
    if (e instanceof SpotifyError && e.code === 'expired') await writeJson(metaFile(id), { ...meta, needsLogin: true });
    throw e;
  }
}

/** Conta nova (ou a mesma entrando de novo): guarda token e mais ouvidos e passa a ser a ativa. */
async function addAccount(code: string) {
  const token = await tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT_URI });
  const me = await api<Me>(token, '/me');
  const top = await downloadTop(token);
  await ensureMigrated();
  const all = await ids();
  // conta migrada sem internet ainda não sabe quem é: descobre agora para não duplicar
  for (const a of all.filter(a => !a.meta.spotifyId)) {
    try {
      const saved = await readJson<Token>(tokenFile(a.id));
      if (saved) a.meta.spotifyId = (await api<Me>(await freshToken(saved), '/me')).id;
    } catch { /* fica como está */ }
  }
  const old = all.find(a => a.meta.spotifyId === me.id);
  const id = old?.id ?? safeId(me.id);
  await writeJson(tokenFile(id), token);
  await writeJson(topFile(id), top);
  await writeJson(metaFile(id), { ...profile(me), needsLogin: false, addedAt: old?.meta.addedAt ?? Date.now() });
  await setActive(id);
  return { id, name: profile(me).name, isNew: !old };
}

// ---------- login: servidor temporário na porta 3000, a do redirect cadastrado no app do Spotify ----------
export type LoginStatus =
  | { state: 'idle' }
  | { state: 'waiting'; url: string }
  | { state: 'done'; name: string; isNew: boolean }
  | { state: 'error'; error: string };

type Login = { status: LoginStatus; stop: () => void; done: Promise<LoginStatus> };

export const loginStatus = (): LoginStatus => shared.spotifyLogin?.status ?? { state: 'idle' };

export function cancelLogin() {
  shared.spotifyLogin?.stop();
  shared.spotifyLogin = null;
}

const escapeHtml = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const page = (title: string, text: string) =>
  `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>${escapeHtml(title)}</title>`
  + '<body style="margin:0;min-height:100vh;display:grid;place-content:center;gap:8px;padding:24px;background:#121212;color:#fff;font:16px/1.5 system-ui;text-align:center">'
  + `<h1 style="margin:0;font-size:24px">${escapeHtml(title)}</h1><p style="margin:0;max-width:52ch;color:#b3b3b3">${escapeHtml(text)}</p>`;

/** Começa um login. `url` é o endereço do Spotify; `done` resolve quando o login termina. returnTo: "voltar para". */
export async function startLogin(returnTo = 'ao editor'): Promise<{ url: string; done: Promise<LoginStatus> }> {
  const clientId = credentials().id;
  cancelLogin();
  const state = crypto.randomBytes(12).toString('hex');
  const url = 'https://accounts.spotify.com/authorize?' + new URLSearchParams({
    client_id: clientId, response_type: 'code', redirect_uri: REDIRECT_URI,
    scope: 'user-top-read', state, show_dialog: 'true',
  });

  let finish!: (status: LoginStatus) => void;
  const done = new Promise<LoginStatus>(resolve => { finish = resolve; });
  let used = false;

  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url ?? '/', REDIRECT_URI);
    const reply = (code: number, title: string, text: string) =>
      res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', Connection: 'close' }).end(page(title, text));
    if (u.pathname !== new URL(REDIRECT_URI).pathname) { res.writeHead(404, { Connection: 'close' }).end(); return; }
    // aba de uma tentativa antiga: continua esperando a certa
    if (used || u.searchParams.get('state') !== state) { reply(400, 'Link vencido', `Volte ${returnTo} e comece o login de novo.`); return; }
    used = true;
    clearTimeout(timer);
    let status: LoginStatus;
    const code = u.searchParams.get('code');
    if (!code) {
      const reason = u.searchParams.get('error');
      status = { state: 'error', error: reason === 'access_denied' ? 'Login cancelado: nada mudou.' : 'O Spotify não concluiu o login. Tente de novo.' };
    } else {
      try {
        status = { state: 'done', ...(await addAccount(code)) };
      } catch (e) {
        status = { state: 'error', error: e instanceof Error ? e.message : 'Não consegui concluir o login.' };
      }
    }
    if (status.state === 'done') reply(200, 'Conta conectada', `Pode fechar esta aba e voltar ${returnTo}.`);
    else reply(200, 'Não deu certo', status.state === 'error' ? status.error : '');
    end(status);
  });

  const end = (status: LoginStatus) => {
    login.status = status;
    server.close();
    finish(status);
  };
  const timer = setTimeout(() => end({ state: 'error', error: 'O login demorou demais e foi encerrado. Tente de novo.' }), LOGIN_TIMEOUT);
  timer.unref();
  const login: Login = {
    status: { state: 'waiting', url },
    done,
    stop: () => {
      clearTimeout(timer);
      server.close();
      server.closeAllConnections();
      finish({ state: 'idle' });
    },
  };

  await new Promise<void>((resolve, reject) => {
    server.once('error', (e: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      reject(new SpotifyError(e.code === 'EADDRINUSE'
        ? `A porta ${PORT} está ocupada por outro programa, e o login do Spotify precisa dela. Feche o programa e tente de novo.`
        : `Não consegui abrir a porta ${PORT} para o login.`));
    });
    server.listen(PORT, '127.0.0.1', resolve);
  });
  shared.spotifyLogin = login;
  return { url, done };
}
