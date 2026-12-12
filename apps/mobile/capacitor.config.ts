import type { CapacitorConfig } from '@capacitor/cli';

const allowCleartextHttp = process.env.CAP_ALLOW_CLEARTEXT_HTTP === '1';

const nativeHttp = process.env.CAP_NATIVE_HTTP === '1';

const config: CapacitorConfig = {
  appId: 'com.crefle.omfmes.mobile',
  appName: 'OMF-MES',
  webDir: 'dist',
  ...(allowCleartextHttp ? { server: { cleartext: true }, android: { allowMixedContent: true } } : {}),
  ...(nativeHttp ? { plugins: { CapacitorHttp: { enabled: true } } } : {}),
};

export default config;
