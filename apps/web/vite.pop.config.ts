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

// 묶음이 나뉘면 문구를 읽는 코드가 문구 등록보다 먼저 실행될 수 있어, 두 언어를 함께 실은 모듈로 바꿔 읽는다
const BOTH_LOCALES = [{ find: /^@omf-mes\/i18n$/u, replacement: '@omf-mes/i18n/full' }];

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');

  const bakeRelayBase = command === 'build' && (env.VITE_API_BASE_URL ?? '') === '';

  return {
    plugins: [react(), popDevEntry()],
    resolve: { alias: BOTH_LOCALES },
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
