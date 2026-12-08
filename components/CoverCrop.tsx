'use client';
import { useRef, type ReactNode } from 'react';
import type { Crop, Item } from '@/lib/types';
import { clampCrop, cropBox, CROP_MAX_ZOOM } from '@/lib/layout';
import { rangeFill } from '@/lib/range-fill';

const FULL: Crop = { x: 0.5, y: 0.5, zoom: 1 };

export default function CoverCrop({ item, onChange, title }: { item: Item; onChange: (crop: Crop | undefined) => void; title?: ReactNode }) {
  const crop = item.crop ?? FULL;
  const box = cropBox(item.crop);
  const area = useRef<HTMLDivElement>(null);
  const drag = useRef<{ px: number; py: number; x: number; y: number } | null>(null);

  const set = (c: Crop) => {
    const k = clampCrop(c);
    onChange(k.zoom <= 1 ? undefined : k);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (crop.zoom <= 1) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { px: e.clientX, py: e.clientY, x: crop.x, y: crop.y };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current, el = area.current;
    if (!d || !el) return;
    const w = el.clientWidth;
    set({ ...crop, x: d.x + (e.clientX - d.px) / w, y: d.y + (e.clientY - d.py) / w });
  };
  const onPointerUp = () => { drag.current = null; };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = (e.shiftKey ? 0.1 : 0.02) / crop.zoom;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const m = moves[e.key];
    if (!m || crop.zoom <= 1) return;
    e.preventDefault();
    set({ ...crop, x: crop.x + m[0], y: crop.y + m[1] });
  };

  const pct = Math.round(crop.zoom * 100);
  return (
    <div className="crop">
      <div className="crop-area" ref={area}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={item.album.image} alt="" draggable={false} />
        <div
          className="crop-frame"
          tabIndex={crop.zoom > 1 ? 0 : -1}
          aria-label={`Área visível de “${item.album.name}”: arraste ou use as setas para mover`}
          data-movable={crop.zoom > 1 ? '' : undefined}
          style={{ left: `${box.left * 100}%`, top: `${box.top * 100}%`, width: `${box.side * 100}%`, height: `${box.side * 100}%` }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onKeyDown={onKeyDown}
        />
      </div>
      {title}
      <div className="crop-controls card">
        <label className="field">
          <span className="row-between"><b>Zoom do recorte</b><output className="muted">{pct}%</output></span>
          <input
            type="range"
            min={100}
            max={CROP_MAX_ZOOM * 100}
            step={5}
            value={pct}
            aria-valuetext={`${pct}%`}
            style={rangeFill(pct, 100, CROP_MAX_ZOOM * 100)}
            onChange={e => set({ ...crop, zoom: Number(e.target.value) / 100 })}
          />
        </label>
        <p className="hint">{crop.zoom > 1 ? 'Arraste o quadro para escolher a parte da capa que aparece.' : 'Aumente o zoom para escolher uma parte da capa.'}</p>
        <button type="button" className="btn btn-ghost btn-sm" disabled={!item.crop} onClick={() => onChange(undefined)}>Capa inteira</button>
      </div>
    </div>
  );
}
