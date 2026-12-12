import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const SOURCE_ROOT = resolve(process.cwd(), 'src');

const POP_SCREEN_DIRS = [
  'pop-home',
  'work-start',
  'work-precheck-gate',
  'material-input-scan',
  'tool-usage',
  'downtime-register',
  'pop-material-lot-label',
  'goods-issue-qr',
  'rework-result-register',
  'production-result',
  'running-change',
  'work-hold-register',
];

const listFiles = (directory: string): string[] => {
  let entries;

  try {
    entries = readdirSync(directory, { withFileTypes: true });
  } catch {
    return [];
  }

  return entries.flatMap((entry) => {
    const path = join(directory, entry.name);

    if (entry.isDirectory()) return listFiles(path);
    if (!/\.tsx?$/u.test(entry.name)) return [];
    if (/\.test\.tsx?$/u.test(entry.name)) return [];

    return [path];
  });
};

const withoutComments = (source: string): string =>
  source.replace(/\/\*[\s\S]*?\*\//gu, '').replace(/\/\/[^\n]*/gu, '');

const popFiles = [
  ...POP_SCREEN_DIRS.flatMap((dir) => listFiles(join(SOURCE_ROOT, 'screens', dir))),
  ...listFiles(join(SOURCE_ROOT, 'patterns')).filter((path) => /\/pop-[^/]+$/u.test(path)),
];

const countOf = (source: string, needle: RegExp): number => source.match(needle)?.length ?? 0;

const dialogFiles = popFiles
  .map((path) => ({ path, source: withoutComments(readFileSync(path, 'utf8')) }))
  .filter(({ source }) => countOf(source, /<Dialog[\s>]/gu) > 0);

describe('POP 팝업은 바깥을 눌러 닫히지 않는다 (#1005)', () => {
  it('POP 팝업을 실제로 찾아낸다', () => {
    expect(dialogFiles.length).toBeGreaterThan(0);
  });

  it.each(dialogFiles.map(({ path }) => path))('%s 의 팝업마다 설정이 붙어 있다', (path) => {
    const entry = dialogFiles.find((candidate) => candidate.path === path);

    expect(entry).toBeDefined();
    expect(countOf(entry?.source ?? '', /closeOnBackdropClick=\{false\}/gu)).toBe(
      countOf(entry?.source ?? '', /<Dialog[\s>]/gu),
    );
  });
});
