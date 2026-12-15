import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { messageRow } from './fixtures';
import { MessageTable } from './message-table';

const NOW = new Date('2026-08-06T12:00:00+09:00');

const renderTable = (props: Partial<Parameters<typeof MessageTable>[0]> = {}) => {
  const onFirstPage = vi.fn();
  const onOpenDetail = vi.fn();
  const onCloseDetail = vi.fn();
  const onRetry = vi.fn();
  const onSelectionChange = vi.fn();
  render(
    <MessageTable
      rows={[messageRow()]}
      isLoading={false}
      hasPeriod
      isBeyondLast={false}
      onFirstPage={onFirstPage}
      onOpenDetail={onOpenDetail}
      onCloseDetail={onCloseDetail}
      onRetry={onRetry}
      retryingId={null}
      selectedIds={[]}
      onSelectionChange={onSelectionChange}
      now={NOW}
      {...props}
    />,
  );

  return {
    onFirstPage,
    onOpenDetail,
    onCloseDetail,
    onRetry,
    onSelectionChange,
    user: userEvent.setup(),
  };
};

describe('MessageTable', () => {
  it('불러오는 중에는 표 대신 진행 상태를 낸다', () => {
    renderTable({ isLoading: true });

    expect(
      screen.getByRole('status', { name: '연동 이력 목록을 불러오는 중' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('기간을 정한 뒤 0건이면 없다고만 낸다 — 고치라는 안내문은 두지 않는다', () => {
    renderTable({ rows: [] });

    expect(screen.getByText('조건에 맞는 연동 이력이 없습니다')).toBeInTheDocument();
    expect(screen.queryByText(/다시 조회하세요/)).toBeNull();
  });

  it('기간이 없어 아직 조회하지 않았으면 다른 안내를 낸다 — 결과가 없는 것과 다르다', () => {
    renderTable({ rows: [], hasPeriod: false });

    expect(screen.getByText('연동일을 선택한 뒤 조회해 주세요')).toBeInTheDocument();
    expect(screen.queryByText('조건에 맞는 연동 이력이 없습니다')).not.toBeInTheDocument();
  });

  it('null이 섞인 행도 셀을 비우지 않는다', () => {
    renderTable({
      rows: [
        messageRow({
          lastErrorMessage: null,
          sentAt: null,
          completedAt: null,
          lockedAt: null,
          lockedBy: null,
        }),
      ],
    });

    const row = screen.getAllByRole('row')[1] as HTMLElement;
    for (const cell of within(row).getAllByRole('cell').slice(1)) {
      expect(cell.textContent?.trim()).not.toBe('');
    }
  });

  it('시도 횟수가 0이어도 그대로 보인다 — 0을 빈 칸으로 접으면 안 된다', () => {
    renderTable({ rows: [messageRow({ retryCount: 0 })] });

    const row = screen.getAllByRole('row')[1] as HTMLElement;
    expect(within(row).getByText('0회')).toBeInTheDocument();
  });

  it('정렬 가능한 머리글을 두지 않는다 — 계약에 정렬 파라미터가 없다', () => {
    renderTable();

    for (const header of screen.getAllByRole('columnheader')) {
      expect(within(header).queryByRole('button')).toBeNull();
      expect(header).not.toHaveAttribute('aria-sort');
    }
  });

  it('메시지 키가 상세를 여는 버튼이고 접근 이름에 그 키가 들어간다', async () => {
    const { onOpenDetail, user } = renderTable();

    await user.click(screen.getByRole('button', { name: 'IF-SAMPLE-A SAMPLE-KEY-0001 상세 열기' }));

    expect(onOpenDetail).toHaveBeenCalledWith(9001);
  });

  it('서버가 문서 번호를 주면 내부 키 대신 그 번호를 보이고, 없으면 키를 보인다', () => {
    renderTable({
      rows: [
        messageRow({
          messageKey: 'WORK_ORDER:599',
          interfaceCode: 'IF-SAMPLE-A',
          documentNo: 'WO-20261215-0002',
        }),
        messageRow({ integrationMessageId: 9002, messageKey: 'WORK_ORDER:600', documentNo: null }),
      ],
    });

    expect(screen.getByText('WO-20261215-0002')).toBeInTheDocument();
    expect(screen.queryByText('WORK_ORDER:599')).toBeNull();
    expect(screen.getByText('WORK_ORDER:600')).toBeInTheDocument();
  });

  it('열린 줄을 다시 누르면 상세를 닫는다', async () => {
    const { onOpenDetail, onCloseDetail, user } = renderTable({ openedId: 9001 });

    await user.click(screen.getByRole('button', { name: 'IF-SAMPLE-A SAMPLE-KEY-0001 상세 열기' }));

    expect(onCloseDetail).toHaveBeenCalledTimes(1);
    expect(onOpenDetail).not.toHaveBeenCalled();
  });

  it('재처리 단추는 실패 줄에만 있고, 처리 중 표시가 있어도 누를 수 있다', async () => {
    const { onRetry, user } = renderTable({
      rows: [
        messageRow({ statusCode: 'FAILED', lockedBy: 'sync-worker-01' }),
        messageRow({
          integrationMessageId: 9002,
          messageKey: 'SAMPLE-KEY-0002',
          statusCode: 'DONE',
        }),
        messageRow({
          integrationMessageId: 9003,
          messageKey: 'SAMPLE-KEY-0003',
          statusCode: 'PENDING',
        }),
      ],
    });

    expect(
      screen.queryByRole('button', { name: 'IF-SAMPLE-A SAMPLE-KEY-0002 재처리' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'IF-SAMPLE-A SAMPLE-KEY-0003 재처리' }),
    ).not.toBeInTheDocument();

    const button = screen.getByRole('button', { name: 'IF-SAMPLE-A SAMPLE-KEY-0001 재처리' });
    expect(button).toBeEnabled();

    await user.click(button);

    expect(onRetry).toHaveBeenCalledWith(expect.objectContaining({ integrationMessageId: 9001 }));
  });

  it('보내는 중인 행의 버튼만 진행 중으로 잠긴다', () => {
    renderTable({
      rows: [
        messageRow(),
        messageRow({ integrationMessageId: 9002, messageKey: 'SAMPLE-KEY-0002' }),
      ],
      retryingId: 9001,
    });

    expect(
      screen.getByRole('button', { name: 'IF-SAMPLE-A SAMPLE-KEY-0001 재처리' }),
    ).toBeDisabled();
    expect(
      screen.getByRole('button', { name: 'IF-SAMPLE-A SAMPLE-KEY-0002 재처리' }),
    ).toBeEnabled();
  });

  it('행마다 선택칸이 있고 고르면 그 식별자가 넘어간다', async () => {
    const { onSelectionChange, user } = renderTable();

    await user.click(screen.getAllByRole('checkbox', { name: '행 선택' })[0] as HTMLElement);

    expect(onSelectionChange).toHaveBeenCalledWith(['9001']);
  });

  it('머리글 선택칸을 해제하면 빈 배열이 넘어간다 — 이 쪽의 선택이 통째로 풀린다', async () => {
    const { onSelectionChange, user } = renderTable({ selectedIds: ['9001'] });

    await user.click(screen.getByRole('checkbox', { name: '전체 선택' }));

    expect(onSelectionChange).toHaveBeenCalledWith([]);
  });

  it('결과는 있는데 이 쪽이 비었으면 첫 쪽으로 갈 수단과 함께 안내한다', async () => {
    const { onFirstPage, user } = renderTable({ rows: [], isBeyondLast: true });

    expect(screen.getByText('이 쪽에는 결과가 없습니다')).toBeInTheDocument();
    expect(screen.queryByText('조건에 맞는 연동 이력이 없습니다')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '첫 쪽으로' }));

    expect(onFirstPage).toHaveBeenCalledTimes(1);
  });
});
