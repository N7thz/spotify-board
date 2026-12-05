/**
 * Repassa uma capa do Spotify pelo próprio servidor, para o canvas do download
 * poder ler os pixels (imagem de outro domínio "suja" o canvas e bloqueia a exportação).
 * Só aceita o CDN de imagens do Spotify.
 */
const ALLOWED = new Set(['i.scdn.co', 'mosaic.scdn.co', 'image-cdn-ak.spotifycdn.com', 'image-cdn-fa.spotifycdn.com']);

export async function GET(req: Request) {
  const raw = new URL(req.url).searchParams.get('u');
  let url: URL;
  try {
    url = new URL(raw ?? '');
  } catch {
    return new Response('URL inválida', { status: 400 });
  }
  if (url.protocol !== 'https:' || !ALLOWED.has(url.hostname)) return new Response('Domínio não permitido', { status: 400 });

  const res = await fetch(url, { cache: 'force-cache' }).catch(() => null);
  if (!res?.ok) return new Response('Capa indisponível', { status: res?.status ?? 502 });
  const type = res.headers.get('content-type') ?? 'image/jpeg';
  if (!type.startsWith('image/')) return new Response('Não é imagem', { status: 502 });
  return new Response(res.body, {
    headers: { 'content-type': type, 'cache-control': 'public, max-age=86400, immutable' },
  });
}
