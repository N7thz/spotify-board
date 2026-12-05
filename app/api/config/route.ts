import { readConfig, writeConfig } from '@/lib/data';
import type { Config } from '@/lib/types';

/** Devolve só a data da última gravação, para o editor saber se o poster mudou em outro lugar. */
export async function GET() {
  const { mtime } = await readConfig();
  return Response.json({ mtime });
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
    const mtime = await writeConfig(config);
    return Response.json({ ok: true, mtime });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : 'Não consegui gravar' }, { status: 500 });
  }
}
