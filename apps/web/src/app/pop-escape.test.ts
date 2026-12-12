import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string): string =>
  readFileSync(resolve(process.cwd(), file), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');

describe('POP 표 — 긴 번호가 다른 열을 밀어내지 않는다', () => {
  const cappedColumn = (scope: string, column: string): RegExp =>
    new RegExp(`\\.${scope}\\s+\\.pu-table\\s+td\\.${column}\\s*\\{[^}]*max-width:\\s*\\d+px`, 'u');

  it('분할 LOT 표가 LOT 번호 칸 폭을 못박는다 — 긴 번호가 끝 열을 밀어내지 않는다', () => {
    expect(read('src/screens/goods-issue-qr/uniform.css')).toMatch(
      cappedColumn('giq-table', 'giq-lotcol'),
    );
  });

  it('자재 관리 LOT 표 · 적재 위치 표도 번호(코드) 칸 폭을 못박는다', () => {
    const mllCss = read('src/screens/pop-material-lot-label/uniform.css');
    expect(mllCss).toMatch(
      /\.mll-table\s+\.pu-table\s+th\.mll-lotcol\s*\{[^}]*(?<![-\w])width:\s*\d+px/u,
    );
    expect(mllCss).not.toMatch(/td\.mll-lotcol[^{]*\{[^}]*max-width:\s*none/u);
    expect(read('src/app/pop-uniform.css')).toMatch(/\.pu-table\s+td\s*\{[^}]*max-width:\s*0/u);
    expect(read('src/screens/pop-location-label/uniform.css')).toMatch(
      cappedColumn('ll-table', 'll-code'),
    );
  });
});
