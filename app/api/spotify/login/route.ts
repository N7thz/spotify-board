import { cancelLogin, loginStatus, startLogin } from '@/lib/accounts';

export const dynamic = 'force-dynamic';

export async function GET() {
  return Response.json(loginStatus());
}

export async function POST(req: Request) {
  if (!req.headers.get('content-type')?.startsWith('application/json'))
    return Response.json({ error: 'Pedido inválido' }, { status: 415 });
  try {
    const { url } = await startLogin();
    return Response.json({ url });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : 'Não consegui começar o login' }, { status: 502 });
  }
}

export async function DELETE() {
  cancelLogin();
  return Response.json({ ok: true });
}
