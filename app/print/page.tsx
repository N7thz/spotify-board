import { connection } from 'next/server';
import Poster from '@/components/Poster';
import PrintBar from '@/components/PrintBar';
import { defaultConfig, listPosters, readPoster, readRanking } from '@/lib/data';
import { computeLayout, paper } from '@/lib/layout';

export default async function PrintPage({ searchParams }: { searchParams: Promise<{ p?: string | string[] }> }) {
  await connection();
  const asked = (await searchParams).p;
  const id = typeof asked === 'string' ? asked : (await listPosters())[0]?.id;
  const poster = id ? await readPoster(id) : null;
  const config = poster?.config ?? null;
  const cfg = config ?? defaultConfig((await readRanking()).ranking);
  const layout = computeLayout(cfg.items, cfg.settings);
  const f = paper(cfg.settings);
  if (!layout) return <main className="blank"><p>Essas capas não cabem no formato escolhido. Ajuste no editor e salve de novo.</p></main>;
  // 1 px CSS = 0,2646 mm  →  zoom que leva os 1000 px do poster à largura real em mm
  const zoom = (f.w / 0.264583) / layout.W;
  return (
    <div className="print-page">
      <style>{`@page { size: ${f.w}mm ${f.h}mm; margin: 0 } @media print { .print-scale { zoom: ${zoom}; } }`}</style>
      <PrintBar name={poster?.name} format={f.label} saved={!!config} layout={layout} items={cfg.items} settings={cfg.settings} paper={{ w: f.w, h: f.h }} />
      <div className="print-scale">
        <Poster layout={layout} items={cfg.items} settings={cfg.settings} hd />
      </div>
    </div>
  );
}
