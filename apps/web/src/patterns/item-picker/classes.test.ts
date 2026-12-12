import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB_SRC = join(HERE, '..', '..');

const CSS = ['app/app.css', 'app/pop.css']
  .map((relative) => readFileSync(join(WEB_SRC, relative), 'utf8'))
  .join('\n')
  .replace(/\/\*[\s\S]*?\*\//gu, '');

const SOURCE = readFileSync(join(HERE, 'dialog.tsx'), 'utf8');

const usedClassNames = (): string[] => {
  const used = new Set<string>();

  for (const [, quoted] of SOURCE.matchAll(/className=(?:"([^"]*)")/gu)) {
    for (const name of (quoted ?? '').split(/\s+/u)) {
      if (name !== '') used.add(name);
    }
  }

  return [...used];
};

describe('품목 선택 대화상자가 쓰는 클래스', () => {
  it('세는 것이 있다', () => {
    expect(usedClassNames().length).toBeGreaterThan(0);
  });

  it('CSS 에 전부 정의돼 있다 — 없으면 간격이 조용히 0 이 된다', () => {
    const missing = usedClassNames().filter(
      (name) => !new RegExp(`\\.${name}(?![\\w-])`, 'u').test(CSS),
    );

    expect(missing).toEqual([]);
  });
});

describe('품목 선택 대화상자의 크기', () => {
  const ruleOf = (selector: string): string => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
    const found = new RegExp(`\\.${escaped}\\s*\\{([^}]*)\\}`, 'u').exec(CSS);

    return found?.[1] ?? '';
  };

  it('본문 높이를 고정한다 — 결과 수에 따라 창이 커졌다 줄었다 하지 않는다', () => {
    expect(ruleOf('item-picker-body')).toMatch(/\bblock-size:/u);
  });

  it('작은 화면에서 화면을 넘지 않게 상한을 함께 둔다', () => {
    expect(ruleOf('item-picker-body')).toMatch(/min\(/u);
  });

  it('조회 줄의 입력 요소가 칸을 채운다', () => {
    expect(ruleOf('item-picker-controls > .field-cell')).toMatch(/align-items:\s*stretch/u);
  });

  it('결과 표만 그 안에서 스크롤한다', () => {
    const rule = ruleOf('item-picker-results');

    expect(rule).toMatch(/overflow-y:\s*auto/u);
    expect(rule).toMatch(/min-block-size:\s*0/u);
  });
});
