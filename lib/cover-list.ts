import {
  createChange,
  createReorder,
  definePrimitive,
  type ChangeDetails,
  type ReorderDraft,
  type ReorderMessage,
  type ReorderReason,
} from '@ui-sdk/core';

export type CoverListOptions = {
  value?: string[];
  defaultValue?: string[];
  onValueChange?: (value: string[], details: ChangeDetails<ReorderReason>) => void;
  names?: Record<string, string>;
};

function mensagem(m: ReorderMessage) {
  const onde = `posição ${m.position} de ${m.total}`;
  if (m.type === 'grab') return `${m.label} pega, ${onde}. Use as setas para mover e Espaço para soltar.`;
  if (m.type === 'move') return `${m.label}, ${onde}.`;
  if (m.type === 'drop') return `${m.label} solta na ${onde}.`;
  return `Cancelado. ${m.label} voltou para a ${onde}.`;
}

export const coverList = definePrimitive({
  name: 'cover-list',
  options: { value: 'list', defaultValue: 'list', onValueChange: 'callback', names: 'value' },
  controlled: ['value'],
  state: (options: CoverListOptions) => ({
    value: options.value ?? options.defaultValue ?? [],
    moving: null as ReorderDraft | null,
  }),
  sync: options => (options.value === undefined ? {} : { value: options.value }),
  api: context => {
    const change = createChange(context);
    const reorder = createReorder(context, {
      slot: 'item',
      key: 'value',
      draft: 'moving',
      set: (value, details) => change('value', value, details),
      label: key => (context.options() as CoverListOptions).names?.[key],
      message: mensagem,
    });
    return { reorder, move: (key: string, index: number) => reorder.move(key, index) };
  },
  slots: slot => ({
    root: slot<{}, { order: string[] }>({
      role: 'list',
      attrs: () => ({ 'aria-roledescription': 'lista ordenável' }),
      state: (state, { api }) => ({ order: api.reorder.order(state) }),
    }),
    item: slot<{ value: string }>({
      props: { value: 'string' },
      role: 'listitem',
      attrs: (state, { key, api }) => ({
        'data-moving': api.reorder.moving(state, key) ? '' : undefined,
        'data-dragging': api.reorder.dragging(state, key) ? '' : undefined,
      }),
      bind: (el, part) => part.api.reorder.bind(el, part),
    }),
    handle: slot<{ value: string }>({
      props: { value: 'string' },
      attrs: (state, { key, api }) => ({
        type: 'button',
        'aria-pressed': String(api.reorder.moving(state, key)),
        style: 'touch-action:none',
      }),
      on: {
        keydown: (event, { api, key }) => { api.reorder.keydown(event as KeyboardEvent, key); },
        pointerdown: (event, { api, key }) => { api.reorder.pointerdown(event as PointerEvent, key); },
      },
    }),
  }),
  agent: { actions: ['move'] },
});
