import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const SOURCE_ROOT = resolve(process.cwd(), 'src');
const WRAPPER = 'patterns/select.tsx';

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });

const DS_IMPORT = /import\s*\{([^}]*)\}\s*from\s*'@crefle\/web-ui'/g;

const importsDsSelect = (source: string): boolean =>
  [...source.matchAll(DS_IMPORT)].some((match) =>
    (match[1] ?? '')
      .split(',')
      .map((name) => name.trim())
      .includes('Select'),
  );

describe('선택 칸은 공용 Select 를 쓴다', () => {
  it('디자인 시스템 Select 를 바로 가져오는 화면이 없다', () => {
    const files = sourceFiles(SOURCE_ROOT);
    expect(files.length).toBeGreaterThan(100);

    const offenders = files
      .map((file) => relative(SOURCE_ROOT, file))
      .filter((file) => file !== WRAPPER)
      .filter((file) => importsDsSelect(readFileSync(join(SOURCE_ROOT, file), 'utf8')));

    expect(offenders).toEqual([]);
  });
});
