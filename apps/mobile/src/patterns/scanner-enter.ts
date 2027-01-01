import type { KeyboardEvent } from 'react';

export const ignoreScannerEnter = (event: KeyboardEvent) => {
  if (event.key === 'Enter') event.preventDefault();
};
