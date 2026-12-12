import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const cssSource = readFileSync(resolve(process.cwd(), 'src/app/app.css'), 'utf8');

const rules = cssSource.replace(/\/\*[\s\S]*?\*\//gu, '');

describe('사이드바 항목 높이', () => {
  it('섹션 밖 항목은 목록의 넘침에 줄어들지 않는다 — `.sidebar-lead`가 flex 축소를 막는다', () => {
    expect(rules).toMatch(/\.sidebar-lead\s*\{[^}]*(?:flex:\s*none|flex-shrink:\s*0)/u);
  });

  it('높이를 직접 적어 막지 않는다', () => {
    expect(rules).not.toMatch(/\.sidebar-lead\s*\{[^}]*height:/u);
  });

  it('묶음 손잡이도 높이를 못 박지 않는다', () => {
    expect(rules).not.toMatch(/\.nav-group-toggle\s*\{[^}]*height:/u);
  });
});
