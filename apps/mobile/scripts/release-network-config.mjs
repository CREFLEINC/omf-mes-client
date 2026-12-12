#!/usr/bin/env node

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

export class ReleaseConfigError extends Error {}

const RELEASE_SRC_SUFFIX = join('app', 'src', 'release');

export function parseApiUrl(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new ReleaseConfigError(
      `API 주소를 절대 주소로 읽을 수 없습니다: ${raw || '(빈 값)'}\n` +
        '  APK 에는 브라우저 프록시가 없습니다 — http(s)://<IP>:<PORT>/api 형태로 주세요.',
    );
  }

  const protocol = url.protocol.replace(':', '');
  if (protocol !== 'http' && protocol !== 'https') {
    throw new ReleaseConfigError(`http 또는 https 여야 합니다: ${raw}`);
  }

  if (url.hostname.includes(':')) {
    throw new ReleaseConfigError(`IPv6 리터럴 주소는 지원하지 않습니다: ${url.hostname}`);
  }

  return { protocol, host: url.hostname };
}

export function networkSecurityConfigXml(host) {
  return `<?xml version="1.0" encoding="utf-8"?>
<!--
  빌드가 만든 파일이다. 손으로 고치지 않는다 - release-network-config.mjs 가 매번 다시 쓴다.

  평문을 연다(설계 결정 20 ①, 사내망 전용). 서버 주소를 단말에서 바꿀 수 있어 호스트를
  가리지 않는다. 빌드 주소: ${host}
-->
<network-security-config>
    <base-config cleartextTrafficPermitted="true" />
</network-security-config>
`;
}

export const releaseManifestXml = `<?xml version="1.0" encoding="utf-8"?>
<!-- 빌드가 만든 파일이다. 손으로 고치지 않는다 - release-network-config.mjs 가 매번 다시 쓴다. -->
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:tools="http://schemas.android.com/tools">

    <!--
      Capacitor 가 usesCleartextTraffic="true" 를 넣는다 - 주소를 가리지 않는 전면 허용이다.
      networkSecurityConfig 가 있으면 minSdk 24 위에서 무시되지만, 매니페스트에 서로 다른 두
      정책이 남는다. 지워서 실제로 도는 정책 하나만 적히게 한다.
    -->
    <application
        android:networkSecurityConfig="@xml/network_security_config"
        tools:replace="android:networkSecurityConfig"
        tools:remove="android:usesCleartextTraffic" />
</manifest>
`;

export function writeReleaseNetworkConfig(rawUrl, releaseSrcDir) {
  if (!releaseSrcDir.endsWith(sep + RELEASE_SRC_SUFFIX)) {
    throw new ReleaseConfigError(`예상 밖의 경로라 지우지 않습니다: ${releaseSrcDir}`);
  }

  const { protocol, host } = parseApiUrl(rawUrl);

  rmSync(releaseSrcDir, { recursive: true, force: true });

  if (protocol !== 'http') {
    return { cleartext: false, host };
  }

  mkdirSync(join(releaseSrcDir, 'res', 'xml'), { recursive: true });
  writeFileSync(
    join(releaseSrcDir, 'res', 'xml', 'network_security_config.xml'),
    networkSecurityConfigXml(host),
  );
  writeFileSync(join(releaseSrcDir, 'AndroidManifest.xml'), releaseManifestXml);

  return { cleartext: true, host };
}

const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  const [rawUrl, releaseSrcDir] = process.argv.slice(2);
  try {
    const { cleartext, host } = writeReleaseNetworkConfig(rawUrl ?? '', releaseSrcDir ?? '');
    if (cleartext) process.stdout.write(host);
  } catch (error) {
    if (!(error instanceof ReleaseConfigError)) throw error;
    process.stderr.write(`${error.message}\n`);
    process.exit(1);
  }
}
