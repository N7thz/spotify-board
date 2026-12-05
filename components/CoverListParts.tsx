'use client';
import { createParts } from '@ui-sdk/react/primitive';
import { coverList } from '@/lib/cover-list';

export const { Root: CoverListRoot, Item: CoverListItem, Handle: CoverListHandle } = createParts(coverList, {
  root: 'ol',
  item: 'li',
  handle: 'button',
});
