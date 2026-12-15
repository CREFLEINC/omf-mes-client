import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';

import { resolveApiTarget } from './api-target.mjs';
import { checkBuildId, checkVersionName } from './release-id.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const popDist = join(root, '../web/dist-pop');
const adminDist = join(root, '../web/dist');
const webDist = existsSync(popDist) ? popDist : adminDist;

const isRelease = process.env.POP_RELEASE === '1';

const apiTarget = resolveApiTarget(process.env.POP_API_TARGET, isRelease);
const buildId = checkBuildId(process.env.POP_BUILD_ID, isRelease);
const versionName = checkVersionName(
  JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).versionName,
);

const common = {
  define: {
    'process.env.POP_API_TARGET': JSON.stringify(apiTarget),
    'process.env.POP_BUILD_ID': JSON.stringify(buildId),
    'process.env.POP_VERSION_NAME': JSON.stringify(versionName),
  },
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  external: ['electron'],
  sourcemap: !isRelease,
  logOverride: { 'empty-import-meta': 'error' },
};

await build({
  ...common,
  entryPoints: [join(root, 'src/main/index.ts')],
  outfile: join(root, 'dist/main/index.cjs'),
});

await build({
  ...common,
  entryPoints: [join(root, 'src/preload/index.ts')],
  outfile: join(root, 'dist/preload/index.cjs'),
});

const wasmSource = join(root, 'node_modules/sql.js/dist/sql-wasm.wasm');
if (!existsSync(wasmSource)) throw new Error(`sql-wasm.wasm을 찾을 수 없다: ${wasmSource}`);
cpSync(wasmSource, join(root, 'dist/main/sql-wasm.wasm'));

if (existsSync(webDist)) {
  const rendererDir = join(root, 'dist/renderer');
  rmSync(rendererDir, { recursive: true, force: true });
  mkdirSync(rendererDir, { recursive: true });
  cpSync(webDist, rendererDir, { recursive: true });

  const popHtml = join(rendererDir, 'pop.html');
  if (existsSync(popHtml)) cpSync(popHtml, join(rendererDir, 'index.html'));
  else
    console.warn(
      '⚠ 관리웹 번들을 실었다 — 앱이 켜지면 관리웹 화면이 뜬다. `pnpm --filter @omf-mes/web build:pop`을 쓰라',
    );

  console.log(`renderer: ${webDist === popDist ? 'apps/web/dist-pop' : 'apps/web/dist'} 복사 완료`);
} else if (isRelease) {
  throw new Error(
    `렌더러 산출물이 없다: ${popDist} · ${adminDist}\n` +
      '릴리스 빌드는 렌더러 없이 만들지 않는다. 먼저 `pnpm --filter @omf-mes/web build:pop`을 실행하라.',
  );
} else {
  console.warn('⚠ apps/web/dist 없음 — 셸만 뜨고 화면은 비어 있다 (개발 편의로 허용)');
}
