import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { NAV_GROUPS } from './nav-tree';

const cssSource = readFileSync(resolve(process.cwd(), 'src/app/app.css'), 'utf8');

const groupsInCss = [
  ...new Set([...cssSource.matchAll(/\[data-nav-group='([^']+)'\]/gu)].map((match) => match[1])),
];

describe('메뉴 묶음 이름으로 범위를 정한 CSS', () => {
  it('CSS 가 가리키는 메뉴 묶음 이름은 모두 메뉴에 있다', () => {
    const labels = NAV_GROUPS.map((group) => group.label);
    expect(groupsInCss.length).toBeGreaterThan(0);
    expect(groupsInCss.filter((label) => !labels.includes(label ?? ''))).toEqual([]);
  });
});
