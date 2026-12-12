import { signal } from './scan-feedback';

export const playErrorTone = (): void => {
  signal('reject');
};
