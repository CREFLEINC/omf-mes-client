import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FitItemName } from './supplier-list';

/* jsdom 은 배치를 셈하지 않는다 — 글자 수 × 글자 크기 ÷ 2 를 글 폭으로, 칸 폭은 150px 로 둔다. */
const stubLayout = () => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(150);
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return ((this.textContent ?? '').length * Number.parseFloat(this.style.fontSize || '15')) / 2;
  });
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('FitItemName — 모아서 한 번에(성능 점검 하-1)', () => {
  it('넘치는 이름만 0.5px 단위로 들어가는 크기로 줄이고, 10px 아래로는 줄이지 않는다', async () => {
    stubLayout();
    render(
      <ul>
        <li>
          <FitItemName name={'가'.repeat(24)} />
        </li>
        <li>
          <FitItemName name={'나'.repeat(10)} />
        </li>
        <li>
          <FitItemName name={'다'.repeat(60)} />
        </li>
      </ul>,
    );
    await Promise.resolve();

    /* 24자: 15px 180 → 12.5px 150. 10자: 15px 75 라 그대로. 60자: 10px 에서도 넘쳐 10px. */
    expect(screen.getByText('가'.repeat(24)).style.fontSize).toBe('12.5px');
    expect(screen.getByText('나'.repeat(10)).style.fontSize).toBe('15px');
    expect(screen.getByText('다'.repeat(60)).style.fontSize).toBe('10px');
  });
});
