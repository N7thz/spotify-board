'use client';
import { useEffect, useState } from 'react';
import type { Item, Settings } from '@/lib/types';
import type { Layout } from '@/lib/layout';
import { usesFilters } from '@/lib/look';
import { FILE_FORMATS, QUALITIES, exportPoster, outputSize, renderPoster, saveBlob, type FileFormat, type Quality } from '@/app/print/export';

type Props = {
  name?: string;
  format: string;
  saved: boolean;
  layout: Layout;
  items: Item[];
  settings: Settings;
  paper: { w: number; h: number };
};

type Status = { kind: 'idle' } | { kind: 'busy'; text: string } | { kind: 'error'; text: string } | { kind: 'done'; text: string };

const slugify = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const fmtMB = (b: number) => (b / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' MB';

export default function PrintBar({ name, format, saved, layout, items, settings, paper }: Props) {
  const [file, setFile] = useState<FileFormat>('pdf');
  const [quality, setQuality] = useState<Quality>('print');
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const size = outputSize(paper, quality);
  const busy = status.kind === 'busy';
  // o Safari não aplica filtros no canvas: o arquivo sairia sem os ajustes de imagem
  const [noFilter, setNoFilter] = useState(false);
  useEffect(() => { setNoFilter(usesFilters(settings, items) && !('filter' in CanvasRenderingContext2D.prototype)); }, [settings, items]);

  async function download() {
    try {
      setStatus({ kind: 'busy', text: 'Carregando capas…' });
      const canvas = await renderPoster(layout, items, settings, size, (d, t) => setStatus({ kind: 'busy', text: `Carregando capas ${d}/${t}…` }));
      setStatus({ kind: 'busy', text: `Gerando ${file.toUpperCase()}…` });
      const blob = await exportPoster(canvas, file, paper);
      const file_ = `${name ? slugify(name) + '-' : ''}poster-${settings.format}${settings.orientation === 'paisagem' ? '-paisagem' : ''}-${quality === 'screen' ? 'tela' : QUALITIES.find(q => q.id === quality)!.label.replace(' ', '')}.${file}`;
      saveBlob(blob, file_);
      canvas.width = canvas.height = 0; // libera a memória do canvas grande
      setStatus({ kind: 'done', text: `${file_} · ${fmtMB(blob.size)}` });
    } catch (e) {
      setStatus({ kind: 'error', text: e instanceof Error ? e.message : 'Não consegui gerar o arquivo' });
    }
  }

  return (
    <div className="print-bar">
      <span>
        {name && <><b>{name}</b> · </>}<b>{format}</b> · capas em resolução original
        {!saved && ' · ainda não salvo: mostrando o pôster padrão'}
      </span>

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--s2)' }}>
        <label className="small">
          Arquivo{' '}
          <select value={file} onChange={e => setFile(e.target.value as FileFormat)} disabled={busy} title={FILE_FORMATS.find(f => f.id === file)?.hint}>
            {FILE_FORMATS.map(f => <option key={f.id} value={f.id}>{f.label} — {f.hint}</option>)}
          </select>
        </label>
        <label className="small">
          Resolução{' '}
          <select value={quality} onChange={e => setQuality(e.target.value as Quality)} disabled={busy}>
            {QUALITIES.map(q => <option key={q.id} value={q.id}>{q.label} · {q.hint}</option>)}
          </select>
        </label>
        <span className="muted small">{size.w} × {size.h} px</span>
        <button type="button" className="btn btn-primary" onClick={download} disabled={busy}>{busy ? 'Gerando…' : 'Baixar'}</button>
        <button type="button" className="btn" onClick={() => window.print()} disabled={busy} title="Na janela de impressão: margens “Nenhuma” e escala 100%">Imprimir</button>
      </div>

      {noFilter && <span className="small" role="note" style={{ color: 'var(--warn)' }}>Este navegador não aplica os ajustes de imagem no arquivo baixado: use Chrome ou Edge para baixar.</span>}
      {status.kind !== 'idle' && (
        <span className={'small' + (status.kind === 'error' ? '' : ' muted')} role="status" style={status.kind === 'error' ? { color: 'var(--danger, #c0392b)' } : undefined}>
          {status.kind === 'done' ? 'Baixado: ' : ''}{status.text}
        </span>
      )}
    </div>
  );
}
