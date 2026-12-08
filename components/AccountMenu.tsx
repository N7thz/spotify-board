'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Account, LoginStatus } from '@/lib/accounts';
import './AccountMenu.css';

type Props = {
  accounts: Account[];
  activeId: string | null;
};

type Busy = null | { kind: 'switch'; id: string } | { kind: 'update' | 'remove' | 'login' };

const when = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

async function call(url: string, method: string, body?: object) {
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })
    .catch(() => { throw new Error('O editor não respondeu. Confira se o servidor está rodando.'); });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Não deu certo');
  return data;
}

function Avatar({ account }: { account?: Account }) {
  const [broken, setBroken] = useState('');
  if (account?.image && broken !== account.image)
    return <img className="avatar" src={account.image} alt="" onError={() => setBroken(account.image!)} />;
  return (
    <span className="avatar" aria-hidden>
      {account ? [...account.name.trim()][0]?.toUpperCase() : <svg viewBox="0 0 16 16"><path d="M8 8a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm0 1.5c-3.3 0-6 1.8-6 4V15h12v-1.5c0-2.2-2.7-4-6-4Z" /></svg>}
    </span>
  );
}

export default function AccountMenu({ accounts, activeId }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<Busy>(null);
  const [loginUrl, setLoginUrl] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const active = accounts.find(a => a.id === activeId);

  const close = (refocus = true) => {
    setOpen(false); setConfirming(false); setError(''); setDone('');
    if (refocus) button.current?.focus();
  };

  // fecha ao clicar fora ou com Esc
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) close(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key, true); };
  }, [open]);

  // um login começado antes (ex.: antes de trocar de pôster) continua sendo acompanhado
  useEffect(() => {
    fetch('/api/spotify/login').then(r => r.json()).then((s: LoginStatus) => {
      if (s.state === 'waiting') { setLoginUrl(s.url); setBusy({ kind: 'login' }); }
    }).catch(() => {});
  }, []);

  // enquanto o login está aberto na outra aba, pergunta como foi
  useEffect(() => {
    if (busy?.kind !== 'login') return;
    const timer = setInterval(async () => {
      const s: LoginStatus | null = await fetch('/api/spotify/login').then(r => r.json()).catch(() => null);
      if (!s || s.state === 'waiting') return;
      clearInterval(timer);
      setBusy(null); setLoginUrl(''); setOpen(true);
      if (s.state === 'done') {
        setDone(s.isNew ? `Conta “${s.name}” adicionada.` : `Conta “${s.name}” conectada de novo e atualizada.`);
        router.refresh();
      } else if (s.state === 'error') setError(s.error);
    }, 1500);
    return () => clearInterval(timer);
  }, [busy?.kind, router]);

  const run = async (b: Busy, fn: () => Promise<void>) => {
    setBusy(b); setError(''); setDone('');
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não deu certo');
      router.refresh(); // mostra "entre de novo" se o acesso venceu
    } finally {
      setBusy(null);
    }
  };

  const switchTo = (id: string) => {
    if (id === activeId) return;
    run({ kind: 'switch', id }, async () => {
      await call('/api/spotify/contas', 'POST', { action: 'activate', id });
      router.refresh();
    });
  };
  const update = () => run({ kind: 'update' }, async () => {
    await call('/api/spotify/contas', 'POST', { action: 'update', id: activeId });
    setDone('Mais ouvidos atualizados.');
    router.refresh();
  });
  const remove = () => run({ kind: 'remove' }, async () => {
    await call('/api/spotify/contas', 'POST', { action: 'remove', id: activeId });
    setConfirming(false);
    router.refresh();
  });

  const login = async () => {
    // a aba é aberta já no clique, senão o navegador bloqueia
    const tab = window.open('', '_blank');
    if (tab) tab.opener = null;
    setBusy({ kind: 'login' }); setError(''); setDone(''); setLoginUrl('');
    try {
      const { url } = await call('/api/spotify/login', 'POST', {});
      setLoginUrl(url);
      tab?.location.replace(url);
    } catch (e) {
      tab?.close();
      setBusy(null);
      setError(e instanceof Error ? e.message : 'Não consegui começar o login');
    }
  };
  const cancel = async () => {
    setBusy(null); setLoginUrl('');
    await call('/api/spotify/login', 'DELETE').catch(() => {});
  };

  const waiting = busy?.kind === 'login';
  const onlyOne = accounts.length <= 1;

  return (
    <div className="account-menu" ref={root}>
      <button
        ref={button}
        type="button"
        className="account-button"
        aria-expanded={open}
        aria-controls="account-menu-panel"
        aria-label={active ? `Conta do Spotify: ${active.name}` : 'Contas do Spotify'}
        title={active?.name ?? 'Contas do Spotify'}
        data-attention={active?.needsLogin || undefined}
        data-busy={!!busy || undefined}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <Avatar account={active} />
      </button>

      {open && (
        <div id="account-menu-panel" className="menu-panel" role="dialog" aria-label="Contas do Spotify">
          {confirming && active ? (
            <div className="menu-form">
              <p className="menu-heading">Remover “{active.name}”?</p>
              <p className="menu-note">O acesso e os mais ouvidos desta conta são apagados deste computador. Os pôsteres ficam como estão. Para voltar, é só adicionar a conta de novo.</p>
              <div className="row-gap">
                <button type="button" className="btn btn-sm btn-delete" onClick={remove} disabled={!!busy} autoFocus>{busy?.kind === 'remove' ? 'Removendo…' : 'Remover'}</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirming(false)} disabled={!!busy}>Cancelar</button>
              </div>
            </div>
          ) : (
            <>
              <p className="menu-heading">Contas do Spotify</p>
              {accounts.length > 0 ? (
                <ul className="menu-list">
                  {accounts.map(a => (
                    <li key={a.id}>
                      <button type="button" className="menu-item account-row" aria-current={a.id === activeId ? 'true' : undefined} onClick={() => switchTo(a.id)} disabled={!!busy && !waiting} autoFocus={a.id === activeId}>
                        <Avatar account={a} />
                        <span className="account-row-text">
                          <b className="clamp1">{a.name}</b>
                          <span className={`clamp1 ${a.needsLogin ? 'account-warn' : 'muted'}`}>
                            {busy?.kind === 'switch' && busy.id === a.id ? 'Trocando…'
                              : a.needsLogin ? 'Precisa entrar de novo'
                              : a.updatedAt ? `Atualizada ${when(a.updatedAt)}` : 'Sem dados ainda'}
                          </span>
                        </span>
                        {a.id === activeId && <svg className="check" viewBox="0 0 16 16" aria-label="conta ativa"><path d="M13.98 3.96 6 11.94 2.02 7.96l1.06-1.06L6 9.82l6.92-6.92 1.06 1.06Z" /></svg>}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="menu-note">Nenhuma conta conectada.</p>
              )}
              <hr />
              {waiting ? (
                <div className="menu-form" role="status">
                  <p className="menu-note">Termine o login na aba do Spotify. Para entrar com outra pessoa, use “Não é você?” na tela do Spotify.</p>
                  <div className="row-gap">
                    {loginUrl && <a className="btn btn-sm" href={loginUrl} target="_blank" rel="noreferrer">Abrir o login</a>}
                    <button type="button" className="btn btn-ghost btn-sm" onClick={cancel}>Cancelar</button>
                  </div>
                </div>
              ) : (
                <>
                  {active?.needsLogin && <button type="button" className="menu-item" onClick={login} disabled={!!busy}>Entrar de novo</button>}
                  <button type="button" className="menu-item" onClick={login} disabled={!!busy}>Adicionar conta</button>
                  {active && (
                    <>
                      <button type="button" className="menu-item" onClick={update} disabled={!!busy || active.needsLogin}>
                        {busy?.kind === 'update' ? 'Atualizando…' : 'Atualizar mais ouvidos'}
                      </button>
                      <button type="button" className="menu-item menu-danger" onClick={() => { setError(''); setDone(''); setConfirming(true); }} disabled={!!busy || onlyOne}>
                        Remover esta conta
                      </button>
                      {onlyOne && <p className="menu-note">Para remover esta conta, adicione outra antes.</p>}
                    </>
                  )}
                </>
              )}
            </>
          )}

          {done && <p className="menu-note account-done" role="status">{done}</p>}
          {error && <p className="menu-error" role="alert">{error}</p>}
        </div>
      )}
    </div>
  );
}
