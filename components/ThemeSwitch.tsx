'use client';
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from '@ui-sdk/react/segmented-control';
import { usePreference } from '@ui-sdk/react/preferences';
import { colorScheme } from '@/lib/preferences';

const OPTIONS = [
  { value: 'system', label: 'Sistema' },
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Escuro' },
] as const;

export default function ThemeSwitch() {
  const { value } = usePreference(colorScheme);
  return (
    <SegmentedControl
      aria-label="Tema do editor"
      value={value}
      onValueChange={v => { if (v) colorScheme.set(v as (typeof OPTIONS)[number]['value'], { reason: 'press' }); }}
    >
      <SegmentedControlIndicator />
      {OPTIONS.map(o => <SegmentedControlItem key={o.value} value={o.value}>{o.label}</SegmentedControlItem>)}
    </SegmentedControl>
  );
}
