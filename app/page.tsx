import { connection } from 'next/server';
import Editor from '@/components/Editor';
import { defaultConfig, readConfig, readRanking } from '@/lib/data';

export default async function Page() {
  await connection(); // lê poster.json e data/top.json a cada visita
  const [{ ranking, generatedAt }, { config, mtime }] = await Promise.all([readRanking(), readConfig()]);

  if (!generatedAt && !config)
    return (
      <main className="blank">
        <h1>Ainda não tem dados do Spotify</h1>
        <p>Rode <code>bun run fetch</code> neste projeto para baixar suas faixas mais ouvidas e recarregue a página.</p>
      </main>
    );

  return <Editor initial={config ?? defaultConfig(ranking)} saved={!!config} ranking={ranking} initialMtime={mtime} />;
}
