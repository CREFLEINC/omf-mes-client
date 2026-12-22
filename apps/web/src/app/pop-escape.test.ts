import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string): string =>
  readFileSync(resolve(process.cwd(), file), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');

describe('POP 표 — 긴 번호가 다른 열을 밀어내지 않는다', () => {
  it('큰 표는 열 폭을 고정하고 칸이 내용만큼 벌어지지 않는다', () => {
    const css = read('src/app/pop-uniform.css');
    expect(css).toMatch(/\.pu-table\.lg\s*\{[^}]*table-layout:\s*fixed/u);
    expect(css).toMatch(/\.pu-table\s+td\s*\{[^}]*max-width:\s*0/u);
  });
});
