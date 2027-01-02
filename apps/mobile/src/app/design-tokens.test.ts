import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..');
const DS = join(HERE, '..', '..', 'node_modules', '@crefle', 'web-ui');

const filesUnder = (root: string, ext: string): string[] => {
  const found: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) {
        walk(path);
      } else if (path.endsWith(ext)) {
        found.push(path);
      }
    }
  };
  walk(root);
  return found;
};

const declaredTokens = (): Set<string> => {
  const names = new Set<string>();
  for (const css of [...filesUnder(join(DS, 'styles'), '.css'), join(DS, 'dist', 'web-ui.css')]) {
    for (const match of readFileSync(css, 'utf-8').matchAll(/(--[a-z0-9-]+)\s*:/g)) {
      names.add(match[1]!);
    }
  }
  return names;
};

const PLATFORM_VARIABLES = new Set([
  '--safe-area-inset-top',
  '--safe-area-inset-right',
  '--safe-area-inset-bottom',
  '--safe-area-inset-left',
]);

const APP_VARIABLES = new Set(['--pda-card-radius', '--pda-field-surface']);

const MEASURED_VARIABLES = new Set([
  '--docked-pad-height',
  '--bottom-action-bar-height',
  '--row-no-digits',
]);

describe('디자인 토큰', () => {
  it('디자인 시스템에 없는 토큰을 쓰지 않는다', () => {
    const declared = declaredTokens();
    const offenders: string[] = [];

    for (const css of filesUnder(SRC, '.css')) {
      for (const match of readFileSync(css, 'utf-8').matchAll(/var\((--[a-z0-9-]+)/g)) {
        if (
          !declared.has(match[1]!) &&
          !PLATFORM_VARIABLES.has(match[1]!) &&
          !APP_VARIABLES.has(match[1]!) &&
          !MEASURED_VARIABLES.has(match[1]!)
        ) {
          offenders.push(`${css.slice(SRC.length + 1)} :: ${match[1]!}`);
        }
      }
    }

    expect([...new Set(offenders)]).toEqual([]);
  });
});

const scrimsIn = (path: string): number[][] =>
  [...readFileSync(path, 'utf-8').matchAll(/--scrim:\s*rgba\(([^)]+)\)/g)].map((match) =>
    match[1]!.split(',').map(Number),
  );

describe('팝업 배경', () => {
  it('변수를 물려받지 못하는 웹뷰에도 디자인 시스템과 같은 색을 준다', () => {
    expect(scrimsIn(join(SRC, 'app', 'app.css'))).toEqual([
      ...scrimsIn(join(DS, 'styles', 'web-tokens.css')),
      ...scrimsIn(join(DS, 'styles', 'themes.css')),
    ]);
  });
});

const DS_TAGS = ['header', 'footer', 'nav'];

const selectorsIn = (css: string): string[] =>
  [...css.replaceAll(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{/g)].map((match) =>
    match[1]!.trim(),
  );

const unscopedTagsIn = (selector: string): string[] => {
  const opened = selector.replaceAll(/:(not|has)\([^)]*\)/g, ' ').replaceAll(/[():,]/g, ' ');

  return opened
    .split(/[\s>+~]+/)
    .filter((part) => !/[.#]/.test(part))
    .map((part) => /^[a-z][a-z0-9]*/.exec(part)?.[0])
    .filter((tag): tag is string => tag !== undefined);
};

describe('선택자 범위', () => {
  it('디자인 시스템이 그리는 태그를 좁히지 않고 고르지 않는다', () => {
    const offenders: string[] = [];

    for (const css of filesUnder(SRC, '.css')) {
      for (const selector of selectorsIn(readFileSync(css, 'utf-8'))) {
        if (selector.startsWith('@')) {
          continue;
        }

        if (unscopedTagsIn(selector).some((tag) => DS_TAGS.includes(tag))) {
          offenders.push(`${css.slice(SRC.length + 1)} :: ${selector}`);
        }
      }
    }

    expect([...new Set(offenders)]).toEqual([]);
  });

  it('좁힌 것과 좁히지 않은 것을 가른다', () => {
    const reaching = [
      '.mobile-shell header',
      '.mobile-shell header:first-of-type',
      '.mobile-shell header[role]',
      '.mobile-shell header::before',
      '.mobile-shell :is(header, main)',
    ];
    const scoped = [
      '.mobile-shell header.mobile-shell__topbar',
      '.mobile-shell header.x > *:first-child',
      '.mobile-shell :not(header)',
      '.mobile-shell .x:has(header)',
      '.mobile-shell [data-x=header]',
      '0%',
    ];

    const reaches = (selector: string) =>
      unscopedTagsIn(selector).some((tag) => DS_TAGS.includes(tag));

    for (const selector of reaching) {
      expect([selector, reaches(selector)]).toEqual([selector, true]);
    }

    for (const selector of scoped) {
      expect([selector, reaches(selector)]).toEqual([selector, false]);
    }
  });
});
