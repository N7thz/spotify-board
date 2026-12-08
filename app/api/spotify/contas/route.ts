import { removeAccount, setActive, SpotifyError, updateAccount } from '@/lib/accounts';

type Body = { action: 'activate' | 'update' | 'remove'; id: string };

export async function POST(req: Request) {
  // só JSON: assim outro site aberto no navegador não consegue chamar isto sem preflight
  if (!req.headers.get('content-type')?.startsWith('application/json'))
    return Response.json({ error: 'Pedido inválido' }, { status: 415 });
  const body: Body | null = await req.json().catch(() => null);
  if (typeof body?.id !== 'string') return Response.json({ error: 'Pedido inválido' }, { status: 400 });
  try {
    if (body.action === 'activate') await setActive(body.id);
    else if (body.action === 'update') await updateAccount(body.id);
    else if (body.action === 'remove') await removeAccount(body.id);
    else return Response.json({ error: 'Ação desconhecida' }, { status: 400 });
    return Response.json({ ok: true });
  } catch (e) {
    const code = e instanceof SpotifyError ? e.code : 'other';
    return Response.json({ error: e instanceof Error ? e.message : 'Não deu certo', code }, { status: 502 });
  }
}
