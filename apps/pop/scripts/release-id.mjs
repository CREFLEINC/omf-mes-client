import { createHash } from 'node:crypto';
import { createReadStream, statSync } from 'node:fs';

export const BUILD_ID_PATTERN = /^[0-9A-Za-z._-]{1,64}$/;

const BRANCH_LIMIT = 24;

const branchSlug = (branch) => {
  const slug = (branch ?? '')
    .replace(/[^0-9A-Za-z._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, BRANCH_LIMIT);

  return slug === '' ? 'detached' : slug;
};

export const composeBuildId = ({ branch, commit, date, dirtyStamp }) => {
  const short = (commit ?? '').slice(0, 8);

  if (!/^[0-9a-f]{8}$/.test(short)) throw new Error(`커밋 해시가 아니다: ${String(commit)}`);
  if (!/^\d{6}$/.test(date ?? '')) throw new Error(`날짜는 YYMMDD 여섯 자리다: ${String(date)}`);

  const base = `${branchSlug(branch)}-${short}-${date}`;

  return dirtyStamp === undefined ? base : `${base}-dirty${dirtyStamp}`;
};

export const checkBuildId = (value, isRelease) => {
  const raw = (value ?? '').trim();

  if (raw === '') {
    if (isRelease)
      throw new Error(
        'POP_BUILD_ID 가 비어 있다. 설치본은 `pnpm --filter @omf-mes/pop dist` 로 굽는다.',
      );
    return '';
  }

  if (!BUILD_ID_PATTERN.test(raw)) {
    throw new Error(`POP_BUILD_ID 꼴이 틀렸다(영문·숫자·. _ - 64자 안): ${raw}`);
  }

  return raw;
};

export const VERSION_NAME_PATTERN = /^[0-9]+(\.[0-9]+){0,3}$/;

export const checkVersionName = (value) => {
  const raw = typeof value === 'string' ? value.trim() : '';

  if (!VERSION_NAME_PATTERN.test(raw)) {
    throw new Error(
      `apps/pop/package.json 의 versionName 꼴이 틀렸다(숫자와 점, 예: 1.0): ${String(value)}`,
    );
  }

  return raw;
};

export const sha256OfFile = (path) =>
  new Promise((resolve, reject) => {
    const hash = createHash('sha256');

    createReadStream(path)
      .on('error', reject)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolve(hash.digest('hex')));
  });

export const releaseManifest = async ({ buildId, versionName, installerPath }) => ({
  buildId: checkBuildId(buildId, true),
  versionName,
  sha256: await sha256OfFile(installerPath),
  sizeBytes: statSync(installerPath).size,
});
