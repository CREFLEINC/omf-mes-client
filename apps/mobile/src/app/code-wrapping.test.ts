import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..');

const KEEP_ALL_ALLOWED = [
  join('screens', 'stock-inquiry', 'screen.css'),
  join('patterns', 'confirm-dialog.css'),
];

const cssFiles = (): string[] => {
  const found: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) {
        walk(path);
      } else if (path.endsWith('.css')) {
        found.push(path);
      }
    }
  };
  walk(SRC);
  return found;
};

const stripComments = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '');

describe('코드 줄바꿈', () => {
  it('본문 전체에 줄바꿈을 허용한다', () => {
    const css = stripComments(readFileSync(join(SRC, 'app', 'app.css'), 'utf-8'));
    const rule = /\.mobile-shell\s*>\s*main\s*\{[^}]*overflow-wrap:\s*anywhere/;

    expect(css).toMatch(rule);
  });

  it('화면 CSS 가 줄바꿈을 되돌리지 않는다', () => {
    const offenders: string[] = [];

    for (const path of cssFiles()) {
      const css = stripComments(readFileSync(path, 'utf-8'));
      for (const match of css.matchAll(/overflow-wrap:\s*([a-z-]+)/g)) {
        if (match[1] === 'normal') {
          offenders.push(`${path.slice(SRC.length + 1)} — overflow-wrap: ${match[1]}`);
        }
      }
      for (const match of css.matchAll(/word-break:\s*([a-z-]+)/g)) {
        if (match[1] === 'keep-all' && !KEEP_ALL_ALLOWED.includes(path.slice(SRC.length + 1))) {
          offenders.push(`${path.slice(SRC.length + 1)} — word-break: ${match[1]}`);
        }
      }
    }

    expect(offenders).toEqual([]);
  });
});
