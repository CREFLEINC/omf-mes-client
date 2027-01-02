import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..');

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

const flattened = (css: string): string => {
  let text = css;

  for (let round = 0; round < 5; round += 1) {
    const next = text.replace(/@[a-z-]+[^{};]*\{([\s\S]*?)\n\}/g, '$1');

    if (next === text) {
      break;
    }

    text = next;
  }

  return text;
};

const blocksOf = (css: string): { 선택자: string; 선언: string }[] =>
  [...flattened(css).matchAll(/([^{}]*)\{([^{}]*)\}/g)].map((match) => ({
    선택자: (match[1] ?? '').trim().replace(/\s+/g, ' '),
    선언: match[2] ?? '',
  }));

const stuckToBottom = (declarations: string): boolean =>
  /(^|[\s;{])(bottom|inset-block-end)\s*:\s*0/.test(declarations) ||
  /(^|[\s;{])inset\s*:[^;]*\s0\s*;?\s*$/m.test(declarations);

describe('하단 안전영역', () => {
  it('화면 아래에 고정되는 것은 안전영역만큼 비운다', () => {
    const offenders: string[] = [];

    for (const file of cssFiles()) {
      for (const block of blocksOf(readFileSync(file, 'utf-8'))) {
        if (
          block.선택자.endsWith('__scrim') ||
          !/position:\s*fixed/.test(block.선언) ||
          !stuckToBottom(block.선언)
        ) {
          continue;
        }

        if (!/safe-area-inset-bottom/.test(block.선언)) {
          offenders.push(`${file.slice(SRC.length + 1)} :: ${block.선택자}`);
        }
      }
    }

    expect(offenders).toEqual([]);
  });

  it('안전영역 변수는 같은 이름의 env 로 이어 둔다', () => {
    const offenders: string[] = [];

    for (const file of cssFiles()) {
      const css = readFileSync(file, 'utf-8');

      for (const match of css.matchAll(/var\(--safe-area-inset-([a-z]+)\s*,([^)]*\)?[^)]*)\)/g)) {
        const side = match[1] ?? '';

        if (!new RegExp(`env\\(safe-area-inset-${side}`).test(match[2] ?? '')) {
          offenders.push(`${file.slice(SRC.length + 1)} :: ${match[0]}`);
        }
      }
    }

    expect(offenders).toEqual([]);
  });
});
