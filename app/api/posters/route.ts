import { createPoster, defaultConfig, deletePoster, listPosters, readRanking, renamePoster } from '@/lib/data';
import type { Config } from '@/lib/types';

export async function GET() {
  return Response.json({ posters: await listPosters() });
}

type Body =
  | { action: 'create'; name: string; config?: Config }
  | { action: 'rename'; id: string; name: string }
  | { action: 'delete'; id: string };

export async function POST(req: Request) {
  let body: Body;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'JSON inválido' }, { status: 400 });
  }
  try {
    if (body.action === 'create') {
      const name = body.name?.trim().slice(0, 80);
      if (!name) return Response.json({ error: 'Dê um nome ao pôster' }, { status: 400 });
      const config = body.config && Array.isArray(body.config.items) ? body.config : defaultConfig((await readRanking()).ranking);
      return Response.json({ id: await createPoster(name, config) });
    }
    if (body.action === 'rename') {
      const name = body.name?.trim().slice(0, 80);
      if (!name) return Response.json({ error: 'O nome não pode ficar vazio' }, { status: 400 });
      await renamePoster(body.id, name);
      return Response.json({ ok: true });
    }
    if (body.action === 'delete') {
      await deletePoster(body.id);
      return Response.json({ ok: true });
    }
    return Response.json({ error: 'Ação desconhecida' }, { status: 400 });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : 'Não deu certo' }, { status: 500 });
  }
}
