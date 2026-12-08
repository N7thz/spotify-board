import { connection } from 'next/server';
import { redirect } from 'next/navigation';
import AccountMenu from '@/components/AccountMenu';
import Editor from '@/components/Editor';
import { listAccounts } from '@/lib/accounts';
import { DEFAULT_ID, defaultConfig, listPosters, readPoster, readRanking } from '@/lib/data';

export default async function Page({ searchParams }: { searchParams: Promise<{ p?: string | string[] }> }) {
  await connection(); // lê os pôsteres e a conta ativa a cada visita
  const asked = (await searchParams).p;
  const [{ ranking, generatedAt }, posters, { accounts, activeId }] = await Promise.all([readRanking(), listPosters(), listAccounts()]);
  const account = <AccountMenu accounts={accounts} activeId={activeId} />;

  if (!generatedAt && !posters.length)
    return (
      <main className="blank">
        <h1>Ainda não tem dados do Spotify</h1>
        <p>Abra o menu abaixo e escolha <b>Adicionar conta</b> para baixar suas faixas mais ouvidas.</p>
        {account}
      </main>
    );

  // sem ?p=: abre o último pôster salvo
  const id = typeof asked === 'string' ? asked : posters[0]?.id ?? DEFAULT_ID;
  const poster = await readPoster(id);
  if (!poster && typeof asked === 'string') redirect('/'); // link para um pôster que não existe mais

  return (
    <Editor
      key={id}
      posterId={id}
      posterName={poster?.name ?? 'Meu pôster'}
      posters={posters}
      initial={poster?.config ?? defaultConfig(ranking)}
      saved={!!poster}
      ranking={ranking}
      initialMtime={poster?.mtime ?? 0}
      accountSlot={account}
    />
  );
}
