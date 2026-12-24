import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCREENS = join(HERE, '..', 'screens');

const screenSources = (): { path: string; source: string }[] => {
  const found: { path: string; source: string }[] = [];

  for (const entry of readdirSync(SCREENS)) {
    if (!statSync(join(SCREENS, entry)).isDirectory()) {
      continue;
    }

    for (const file of readdirSync(join(SCREENS, entry))) {
      if (!file.endsWith('.tsx') || file.includes('.test.')) {
        continue;
      }

      const path = join(SCREENS, entry, file);
      found.push({ path: path.slice(path.indexOf('screens')), source: readFileSync(path, 'utf8') });
    }
  }

  return found;
};

const EXEMPT = [
  'equipment-failure',
  'equipment-inspection',
  'inbound-receipt',
  'putaway',
  'material-picking',
];

describe('수동 입력 칸', () => {
  it('스캔 칸과 나란히 두 번째 입력 칸을 세우지 않는다', () => {
    const offenders = screenSources()
      .filter(({ source }) => /<ManualEntry\b/.test(source))
      .map(({ path }) => path);

    expect(offenders).toEqual([]);
  });

  it('스캔 칸을 쓰는 화면은 그 칸을 손 입력으로 여는 길을 갖는다', () => {
    const offenders = screenSources()
      .filter(({ source }) => source.includes('useScanField'))
      .filter(({ path }) => !EXEMPT.some((name) => path.split(/[\\/]/).includes(name)))
      .filter(({ source }) => !source.includes('openManual'))
      .map(({ path }) => path);

    expect(offenders).toEqual([]);
  });
});
