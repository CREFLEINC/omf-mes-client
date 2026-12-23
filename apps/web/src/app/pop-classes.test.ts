import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const WEB_ROOT = resolve(process.cwd(), 'src');
const POP_CSS_FILES = ['app/app.css', 'app/pop.css', 'patterns/pop-lot-no.css'] as const;

const readCss = (relative: string): string => readFileSync(join(WEB_ROOT, relative), 'utf8');

const SCREEN_CSS = readdirSync(join(WEB_ROOT, 'screens')).flatMap((dir) => {
  const path = join(WEB_ROOT, 'screens', dir, 'uniform.css');
  try {
    return [readFileSync(path, 'utf8')];
  } catch {
    return [];
  }
});

const CSS_RULES = [...POP_CSS_FILES.map(readCss), ...SCREEN_CSS]
  .join('\n')
  .replace(/\/\*[\s\S]*?\*\//gu, '');

const TOUCH_MODULE = 'patterns/pop-touch.ts';

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);

    if (statSync(path).isDirectory()) return sourceFiles(path);

    return /\.tsx?$/u.test(entry) && !/\.test\.tsx?$/u.test(entry) ? [path] : [];
  });

const usedClassNames = (): Set<string> => {
  const used = new Set<string>();

  for (const path of sourceFiles(WEB_ROOT)) {
    if (path.endsWith(TOUCH_MODULE)) continue;

    const source = readFileSync(path, 'utf8');

    for (const [, quoted, templated] of source.matchAll(
      /className=(?:"([^"]*)"|\{`([^`]*)`\})/gu,
    )) {
      for (const [name] of (quoted ?? templated ?? '').matchAll(
        /(?:pop|pack-work)-[a-z][a-z-]*/gu,
      )) {
        if (!name.endsWith('-')) used.add(name);
      }
    }

    for (const [, block] of source.matchAll(/className=\{\[([\s\S]*?)\]/gu)) {
      for (const [name] of (block ?? '').matchAll(/(?:pop|pack-work)-[a-z][a-z-]*/gu)) {
        if (!name.endsWith('-')) used.add(name);
      }
    }

    for (const [, block] of source.matchAll(/className=\{([^{}]*)\}/gu)) {
      for (const [name] of (block ?? '').matchAll(/(?:pop|pack-work)-[a-z][a-z-]*/gu)) {
        if (!name.endsWith('-')) used.add(name);
      }
    }
  }

  return used;
};

const isDefined = (name: string): boolean =>
  new RegExp(`\\.${name}(?![a-z-])`, 'u').test(CSS_RULES);

describe.each(POP_CSS_FILES)('%s 구조', (relative) => {
  const source = readCss(relative);

  it('중괄호 짝이 맞는다 — 하나만 어긋나도 그 뒤 규칙이 통째로 죽는다', () => {
    expect(source.split('{').length).toBe(source.split('}').length);
  });

  it('주석 짝이 맞는다', () => {
    expect(source.split('/*').length).toBe(source.split('*/').length);
  });

  it('규칙 안에 주석 머리말이 끼어들지 않는다', () => {
    const strayHeading = /\{[^{}]*\n \* /u.exec(source);

    expect(strayHeading?.[0]).toBeUndefined();
  });
});

describe('POP 배치 클래스', () => {
  it('화면이 쓰는 클래스가 CSS에 전부 정의돼 있다 — 없으면 간격이 조용히 0이 된다', () => {
    const missing = [...usedClassNames()].filter((name) => !isDefined(name));

    expect(missing).toEqual([]);
  });

  it('CSS에 정의한 클래스를 쓰는 곳이 있다 — 소비자 없는 CSS는 맞는지 확인할 수 없다', () => {
    const used = usedClassNames();
    const defined = [...CSS_RULES.matchAll(/\.(pop-[a-z][a-z-]*)/gu)].flatMap(([, name]) =>
      name === undefined ? [] : [name],
    );

    const orphans = defined.filter((name) => !used.has(name) && !name.startsWith('pop-touch'));

    expect(orphans).toEqual([]);
  });
});
