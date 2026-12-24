import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { auditEventFixtures } from './fixtures';
import { EventTable, type EventTableProps } from './event-table';

const renderTable = (overrides: Partial<EventTableProps> = {}) => {
  const onFirstPage = vi.fn();
  const onOpenDiff = vi.fn();

  render(
    <EventTable
      rows={auditEventFixtures}
      isLoading={false}
      hasPeriod
      isBeyondLast={false}
      onFirstPage={onFirstPage}
      onOpenDiff={onOpenDiff}
      {...overrides}
    />,
  );

  return { onFirstPage, onOpenDiff, user: userEvent.setup() };
};

describe('EventTable — 바뀐 항목과 변경 내용', () => {
  it('행마다 「보기」가 있고 접근 이름이 어느 건인지 밝힌다', async () => {
    const { onOpenDiff, user } = renderTable();

    await user.click(screen.getByRole('button', { name: '2026-08-04 07:12 변경 내용 보기' }));

    expect(onOpenDiff).toHaveBeenCalledWith(9001);
  });
});

describe('EventTable — 로딩과 빈 상태', () => {
  it('범위 밖 쪽은 결과 없음과 다른 안내를 내고 첫 쪽으로 가는 액션을 준다', async () => {
    const { onFirstPage, user } = renderTable({ rows: [], isBeyondLast: true });

    expect(screen.getByText('이 쪽에는 결과가 없습니다')).toBeInTheDocument();
    expect(screen.queryByText('조건에 맞는 변경 이력이 없습니다')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '첫 쪽으로' }));

    expect(onFirstPage).toHaveBeenCalledTimes(1);
  });
});
