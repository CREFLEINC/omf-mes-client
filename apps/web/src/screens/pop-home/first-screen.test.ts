import { describe, expect, it } from 'vitest';

import { POP_SCREENS } from '../../patterns/pop-screen-catalog';
import { firstScreenOf } from './first-screen';

const screensOf = (...codes: string[]) => POP_SCREENS.filter(({ code }) => codes.includes(code));

describe('firstScreenOf', () => {
  it('창고 단말은 재고 조회, 생산 단말은 작업지시 목록이 먼저다', () => {
    expect(firstScreenOf(screensOf('P-04-07', 'P-01-03', 'P-06-02'))?.path).toBe('/pop/stock');
    expect(firstScreenOf(screensOf('P-01-01', 'P-02-01'))?.path).toBe('/pop/work-start');
  });

  it('쓸 수 있는 화면이 없으면 없다고 한다', () => {
    expect(firstScreenOf([])).toBeNull();
  });
});
