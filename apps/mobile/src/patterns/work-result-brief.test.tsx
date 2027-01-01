import { act, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createStubFetch, renderWithProviders } from '../test/api-harness';
import { useWorkResult, WorkResult, type WorkResultNotice } from './work-result';

let show: (notice: WorkResultNotice) => void = () => {};

const Host = () => {
  const result = useWorkResult();
  show = result.show;

  return <WorkResult result={result} brief />;
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('잠시 뜨는 완료 띠', () => {
  it('할 일이 없는 완료 알림은 3초 뒤에 사라진다', () => {
    renderWithProviders(<Host />, { fetch: createStubFetch([]) });
    act(() => {
      show({ tone: 'done', title: '피킹했습니다' });
    });
    expect(screen.getByRole('status')).toHaveTextContent('피킹했습니다');

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.queryByRole('status')).toBeNull();
  });

  it.each<WorkResultNotice>([
    { tone: 'waiting', title: '전송 대기에 저장했습니다' },
    { tone: 'done', title: '대차를 마감했습니다', body: '라벨을 인쇄해 주세요' },
  ])('더 할 일이 있는 알림은 그대로 둔다: $title', (notice) => {
    renderWithProviders(<Host />, { fetch: createStubFetch([]) });
    act(() => {
      show(notice);
    });
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(screen.getByRole('status')).toHaveTextContent(notice.title);
  });
});
