import { createColorScheme, createLocalStorage } from '@ui-sdk/core';

export const colorScheme = createColorScheme({
  storage: createLocalStorage('spotify-board-color-scheme'),
  global: true,
});
