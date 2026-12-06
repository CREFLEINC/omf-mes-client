import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FIT_PLACEHOLDER_CLASS, useFitPlaceholderWidth } from './fit-placeholder-width';

/**
 * jsdom 은 글자를 그리지 않으므로 잰 값을 흉내 낸다 — 흐린 문구 100px, 검색 칸은 지우기 단추 자리로 18px 더 넘친다.
 */
const fakeLayout = () => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    const width = this.tagName === 'SPAN' ? 100 : 0;
    return { width, height: 0, top: 0, left: 0, right: width, bottom: 0, x: 0, y: 0 } as DOMRect;
  });
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    if (!(this instanceof HTMLInputElement)) return 0;
    return this.type === 'search' ? 118 : 100;
  });
};

const Field = ({ type }: { type: 'search' | 'text' }) => {
  const ref = useFitPlaceholderWidth('공급사 또는 품목의 코드나 이름');
  return (
    <div className={FIT_PLACEHOLDER_CLASS} data-testid="box">
      <input ref={ref} type={type} placeholder="공급사 또는 품목의 코드나 이름" />
    </div>
  );
};

describe('useFitPlaceholderWidth', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('검색 칸은 지우기 단추 자리만큼 더 넓힌다(#1912)', () => {
    fakeLayout();
    const { getByTestId } = render(<Field type="search" />);

    expect(getByTestId('box').style.width).toBe('119px');
    /* 잰 뒤 복제한 칸은 남지 않는다. */
    expect(getByTestId('box').querySelectorAll('input')).toHaveLength(1);
  });

  it('검색 칸이 아니면 계산이 그대로다', () => {
    fakeLayout();
    const { getByTestId } = render(<Field type="text" />);

    expect(getByTestId('box').style.width).toBe('101px');
  });
});
