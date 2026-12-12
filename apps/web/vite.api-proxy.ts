import type { ProxyOptions } from 'vite';

export const apiProxy = (target: string | undefined): Record<string, ProxyOptions> | undefined => {
  if (target === undefined || target === '') return undefined;

  return {
    '/api': {
      target,
      changeOrigin: true,
    },
  };
};
