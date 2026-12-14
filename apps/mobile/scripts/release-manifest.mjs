import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function parseBadging(text) {
  const line = text.split('\n').find((row) => row.startsWith('package:'));
  const versionCode = line?.match(/versionCode='(\d+)'/)?.[1];
  const versionName = line?.match(/versionName='([^']*)'/)?.[1];
  if (!versionCode || versionName === undefined) {
    throw new Error('APK 에서 versionCode · versionName 을 읽지 못했습니다.');
  }
  return { versionCode: Number(versionCode), versionName };
}

async function sha256Of(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

function readBadging(apk) {
  const androidHome = process.env.ANDROID_HOME;
  if (!androidHome) throw new Error('ANDROID_HOME 이 설정되지 않았습니다.');
  const aapt2 = join(androidHome, 'build-tools', '37.0.0', 'aapt2');
  return execFileSync(aapt2, ['dump', 'badging', apk], { encoding: 'utf8' });
}

export function parseArgs(argv) {
  const usage = '사용법: release-manifest.mjs <apk> [--required]';
  const rest = argv.filter((arg) => arg !== '--required');
  if (rest.length !== 1 || rest[0].startsWith('-') || argv.length - rest.length > 1) {
    throw new Error(usage);
  }
  return { apk: rest[0], required: argv.length !== rest.length };
}

async function main(argv) {
  const { apk, required } = parseArgs(argv);

  const path = resolve(apk);
  const { versionCode, versionName } = parseBadging(readBadging(path));
  const release = {
    versionCode,
    versionName,
    sha256: await sha256Of(path),
    sizeBytes: statSync(path).size,
    required,
  };
  const output = join(dirname(path), 'release.json');
  writeFileSync(output, `${JSON.stringify(release, null, 2)}\n`);
  console.log(`release.json 작성 · versionCode ${versionCode} · ${output}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
