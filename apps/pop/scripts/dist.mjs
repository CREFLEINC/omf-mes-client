import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { checkBuildId, checkVersionName, composeBuildId, releaseManifest } from './release-id.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const releaseDir = join(root, 'release');
const versionName = checkVersionName(
  JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).versionName,
);

const pad = (value) => String(value).padStart(2, '0');
const now = new Date();
const today = `${pad(now.getFullYear() % 100)}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
const buildDate = (process.env.POP_BUILD_DATE ?? '').trim() || today;

const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();

const buildIdFromGit = () =>
  composeBuildId({
    branch: git('branch', '--show-current'),
    commit: git('rev-parse', 'HEAD'),
    date: buildDate,
    dirtyStamp:
      git('status', '--porcelain') === ''
        ? undefined
        : `${pad(now.getHours())}${pad(now.getMinutes())}`,
  });

const buildId = checkBuildId(process.env.POP_BUILD_ID?.trim() || buildIdFromGit(), true);

const run = (command, args, env) => {
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, ...env },
    shell: process.platform === 'win32',
  });

  if (result.status !== 0) process.exit(result.status ?? 1);
};

console.log(`buildId: ${buildId} · versionName: ${versionName}`);

run('pnpm', ['build'], { POP_RELEASE: '1', POP_BUILD_ID: buildId });
run('pnpm', ['exec', 'electron-builder', '--win', '--publish', 'never'], {
  POP_BUILD_DATE: buildDate,
  POP_VERSION_NAME: versionName,
});

const installerPath = join(releaseDir, `OMF-MES-POP-v${versionName}-${buildDate}.exe`);

if (!existsSync(installerPath)) throw new Error(`설치 파일이 없다: ${installerPath}`);

const manifest = await releaseManifest({ buildId, versionName, installerPath });
const manifestPath = join(releaseDir, 'release.json');

writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

console.log(`release.json: ${manifestPath}`);
console.log(JSON.stringify(manifest));
