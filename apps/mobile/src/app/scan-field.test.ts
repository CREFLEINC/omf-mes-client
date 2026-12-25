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

describe('수동 입력 칸', () => {
  it('스캔 칸과 나란히 두 번째 입력 칸을 세우지 않는다', () => {
    const offenders = screenSources()
      .filter(({ source }) => /<ManualEntry\b/.test(source))
      .map(({ path }) => path);

    expect(offenders).toEqual([]);
  });

  it('스캔 화면에 키보드 아이콘 단추를 두지 않는다', () => {
    const offenders = screenSources()
      .filter(({ source }) => /icon=.*['"]keyboard['"]/.test(source))
      .map(({ path }) => path);

    expect(offenders).toEqual([]);
  });
});
