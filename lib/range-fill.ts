import type { CSSProperties } from 'react';

/** Quanto do trilho do slider fica pintado (o CSS usa --fill). */
export const rangeFill = (value: number, min: number, max: number) =>
  ({ '--fill': `${((value - min) / (max - min)) * 100}%` }) as CSSProperties;
