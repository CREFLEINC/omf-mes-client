import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCREENS = join(HERE, '..', 'screens');

const screenFiles = (): string[] => {
  const found: string[] = [];

  for (const entry of readdirSync(SCREENS)) {
    const path = join(SCREENS, entry, 'screen.tsx');

    if (statSync(join(SCREENS, entry)).isDirectory()) {
      try {
        statSync(path);
        found.push(path);
      } catch {
      }
    }
  }

  return found;
};

describe('숫자판 칸', () => {
  it('숫자판을 쓰는 화면에는 단말 키보드를 부르는 칸이 없다', () => {
    const offenders: string[] = [];

    for (const path of screenFiles()) {
      const source = readFileSync(path, 'utf8');

      if (!source.includes('NumberPad')) {
        continue;
      }

      if (/inputMode="(?:decimal|numeric|tel)"/.test(source)) {
        offenders.push(path.slice(path.indexOf('screens')));
      }
    }

    expect(offenders).toEqual([]);
  });
});
