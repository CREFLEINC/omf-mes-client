import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const proxyTarget = process.env.MOBILE_API_PROXY_TARGET;

export default defineConfig({
  plugins: [react()],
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
