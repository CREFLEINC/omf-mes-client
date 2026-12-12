import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const SOURCE_ROOT = resolve(process.cwd(), 'src');

const TEST_SUPPORT_ROOT = join(SOURCE_ROOT, 'test');

const FORBIDDEN_NAME = /\brandomUUID\b/u;

const listSourceFiles = (directory: string): string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);

    if (entry.isDirectory()) return path === TEST_SUPPORT_ROOT ? [] : listSourceFiles(path);
    if (!/\.tsx?$/u.test(entry.name)) return [];
    if (/\.test\.tsx?$/u.test(entry.name)) return [];

    return [path];
  });

const withoutComments = (source: string): string =>
  source.replace(/\/\*[\s\S]*?\*\//gu, '').replace(/\/\/[^\n]*/gu, '');

describe('crypto.randomUUID 직접 호출 금지', () => {
  it('훑을 소스를 찾는다 — 못 찾으면 아래 검사가 빈 목록으로 통과한다', () => {
    expect(listSourceFiles(SOURCE_ROOT).length).toBeGreaterThan(100);
  });

  it('런타임 코드는 crypto.randomUUID를 부르지 않는다', () => {
    const offenders = listSourceFiles(SOURCE_ROOT)
      .filter((path) => FORBIDDEN_NAME.test(withoutComments(readFileSync(path, 'utf8'))))
      .map((path) => relative(SOURCE_ROOT, path));

    expect(offenders).toEqual([]);
  });
});
