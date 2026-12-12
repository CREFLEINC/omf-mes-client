import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';

import { apiProxy } from './vite.api-proxy';

const popDevEntry = (): Plugin => ({
  name: 'pop-dev-entry',
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      if (req.url?.startsWith('/api') !== true && req.headers.accept?.includes('text/html')) {
        req.url = '/pop.html';
      }
      next();
    });
  },
});

const RELAY_BASE_URL = 'pop://app/api';

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');

  const bakeRelayBase = command === 'build' && (env.VITE_API_BASE_URL ?? '') === '';

  return {
    plugins: [react(), popDevEntry()],
    define: bakeRelayBase
      ? { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify(RELAY_BASE_URL) }
      : {},
    server: {
      port: 5174,
      proxy: apiProxy(env.VITE_API_PROXY_TARGET),
    },
    build: {
      outDir: 'dist-pop',
      emptyOutDir: true,
      rollupOptions: {
        input: 'pop.html',
      },
    },
  };
});
