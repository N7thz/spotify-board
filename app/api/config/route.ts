import { readPoster, writePoster } from '@/lib/data';
import type { Config } from '@/lib/types';

const idOf = (req: Request) => new URL(req.url).searchParams.get('p') ?? '';

/** Devolve só a data da última gravação, para o editor saber se o pôster mudou em outro lugar. */
export async function GET(req: Request) {
  const p = await readPoster(idOf(req));
  return Response.json({ mtime: p?.mtime ?? 0 });
}

export async function POST(req: Request) {
  let config: Config;
  try {
    config = await req.json();
  } catch {
    return Response.json({ error: 'JSON inválido' }, { status: 400 });
  }
  if (!Array.isArray(config?.items) || typeof config?.settings !== 'object')
    return Response.json({ error: 'Configuração incompleta' }, { status: 400 });
  try {
    const mtime = await writePoster(idOf(req), { items: config.items, settings: config.settings });
    return Response.json({ ok: true, mtime });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : 'Não consegui gravar' }, { status: 500 });
  }
}
