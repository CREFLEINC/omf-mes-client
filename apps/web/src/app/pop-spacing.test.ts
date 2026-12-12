import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const cssSource = readFileSync(resolve(process.cwd(), 'src/app/pop.css'), 'utf8');

const rules = cssSource.replace(/\/\*[\s\S]*?\*\//gu, '');

describe('POP 바닥 여백', () => {
  it('그릇이 자기 안쪽에 잡아 둔다 — `.pop-ui`에 바닥 안쪽 여백이 있다', () => {
    expect(rules).toMatch(/\.pop-ui\s*\{[^}]*padding:\s*0\s+0\s+var\(--pop-pad\)/u);
  });

  it('덮개도 같은 방식으로 잡아 둔다', () => {
    expect(rules).toMatch(
      /\.pop-ui\s*>\s*\.pop-overlay\s*\{[^}]*padding:\s*0\s+0\s+var\(--pop-pad\)/u,
    );
  });

  it('최상위 자식의 `:last-child`에 바닥 바깥여백을 주지 않는다', () => {
    expect(rules).not.toMatch(/\.pop-ui\s*>\s*:last-child\s*\{[^}]*margin-block-end/u);
    expect(rules).not.toMatch(
      /\.pop-ui\s*>\s*\.pop-overlay\s*>\s*:last-child\s*\{[^}]*margin-block-end/u,
    );
  });
});

describe('POP 덮개', () => {
  it('머리줄 규격이 덮개의 머리줄까지 닿는다', () => {
    expect(rules).toContain('.pop-ui > .pop-overlay > .pop-header');
  });

  it('최상위 자식을 겨냥하는 규칙은 모두 덮개를 뺀다', () => {
    const childRules = rules.split('}').filter((block) => /\.pop-ui\s*>\s*:not\(/u.test(block));

    expect(childRules.length).toBeGreaterThan(0);

    for (const block of childRules) {
      expect(block).toContain(':not(.pop-overlay)');
    }
  });
});
