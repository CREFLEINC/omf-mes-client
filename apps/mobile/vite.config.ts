import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const proxyTarget = process.env.MOBILE_API_PROXY_TARGET;

// 묶음이 나뉘면 문구를 읽는 코드가 문구 등록보다 먼저 실행될 수 있어, 두 언어를 함께 실은 모듈로 바꿔 읽는다
const BOTH_LOCALES = [{ find: /^@omf-mes\/i18n$/u, replacement: '@omf-mes/i18n/full' }];

export default defineConfig({
  plugins: [react()],
  resolve: { alias: BOTH_LOCALES },
  ...(proxyTarget === undefined || proxyTarget === ''
    ? {}
    : {
        server: {
          proxy: {
            '/api': {
              target: proxyTarget,
              changeOrigin: true,
            },
          },
        },
      }),
});
