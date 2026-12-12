import type { Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { pickDate } from '../../test/date-picker';
import { sameNumberTransactionFixtures, transactionFixtures } from './fixtures';
import { toPageView } from './pagination';
import {
  buildTransactionColumns,
  TransactionPane,
  type TransactionPaneProps,
} from './transaction-pane';
import type { TransactionView } from './types';

const t = messages.stockStatus;

const WIDE_TABLE_MIN_PX = 928;

const AXIS_COLUMN_PX = 200;

const toPx = (width: string | undefined): number =>
  width === undefined ? 0 : Number.parseInt(width, 10);

const columns = (): Column<TransactionView>[] =>
  buildTransactionColumns({ selected: null, onToggleSelect: () => undefined });

const PERIOD = { from: '2026-07-10', to: '2026-08-10' };

const pageView = (total = transactionFixtures.length) =>
  toPageView({ page: 1, size: 50, total }, transactionFixtures.length);

const baseProps = (): TransactionPaneProps => ({
  appliedPeriod: PERIOD,
  rows: transactionFixtures,
  isLoading: false,
  hasQuery: true,
  pageView: pageView(),
  isError: false,
  error: undefined,
  selected: null,
  onRetry: () => undefined,
  onSearch: () => undefined,
  onToggleSelect: () => undefined,
  onChangePage: () => undefined,
});

const renderPane = (overrides: Partial<TransactionPaneProps> = {}) => {
  const onSearch = vi.fn<TransactionPaneProps['onSearch']>();
  const onToggleSelect = vi.fn<TransactionPaneProps['onToggleSelect']>();
  const onChangePage = vi.fn<TransactionPaneProps['onChangePage']>();
  const onRetry = vi.fn<TransactionPaneProps['onRetry']>();

  const view = render(
    <TransactionPane
      {...baseProps()}
      onSearch={onSearch}
      onToggleSelect={onToggleSelect}
      onChangePage={onChangePage}
      onRetry={onRetry}
      {...overrides}
    />,
  );

  const rerender = (next: Partial<TransactionPaneProps> = {}): void => {
    view.rerender(<TransactionPane {...baseProps()} {...next} />);
  };

  return { onSearch, onToggleSelect, onChangePage, onRetry, rerender, user: userEvent.setup() };
};

const table = (): HTMLElement => screen.getByRole('table');

const headerNames = (): string[] =>
  within(table())
    .getAllByRole('columnheader')
    .map((cell) => cell.textContent ?? '');

describe('TransactionPane — 열 구성', () => {
  it('머리글에 수량이 없다', () => {
    renderPane();

    expect(headerNames()).toEqual([
      t.history.table.businessDate,
      t.history.table.transactionNo,
      t.history.table.transactionType,
      t.history.table.sourceDocumentType,
      t.history.table.status,
      t.history.table.occurredAt,
    ]);
    expect(headerNames()).not.toContain(t.history.lines.qty);
  });

  it('축 열이 200px 이상이고 모든 열이 폭을 지정한다', () => {
    const all = columns();

    expect(
      toPx(all.find((column) => column.key === 'transactionNo')?.width),
    ).toBeGreaterThanOrEqual(AXIS_COLUMN_PX);
    expect(all.every((column) => column.width !== undefined)).toBe(true);
  });

  it('열 폭 합이 wide-table 하한 이상이다', () => {
    const total = columns().reduce((sum, column) => sum + toPx(column.width), 0);

    expect(total).toBeGreaterThanOrEqual(WIDE_TABLE_MIN_PX);
  });

  it('조건에 선택칸이 없고 날짜 두 칸과 버튼뿐이다', () => {
    renderPane();

    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.getByLabelText(t.history.periodFrom)).toHaveTextContent(PERIOD.from);
    expect(screen.getByLabelText(t.history.periodTo)).toHaveTextContent(PERIOD.to);
  });

  it('기간 칸 이름에 빨간 * 가 없다', () => {
    renderPane();

    expect(document.querySelector('.stock-status-history-search .required-mark')).toBeNull();
    expect(
      document.querySelector('.stock-status-history-search [aria-required="true"]'),
    ).toBeNull();
    expect(screen.getByText(t.history.periodFrom).textContent).toBe(t.history.periodFrom);
  });

  it('원천 전표 유형은 이름으로 내고 그 번호는 내지 않는다', () => {
    renderPane();

    const body = table().textContent ?? '';

    expect(body).toContain(t.history.codeNames.sourceDocumentType.GOODS_RECEIPT ?? '');
    expect(body).not.toContain('GOODS_RECEIPT');
    expect(body).not.toContain('9901');
    expect(body).not.toContain('9902');
  });
});

describe('TransactionPane — 표시', () => {
  it('역처리 거래에만 표식이 붙는다', () => {
    renderPane();

    const rows = within(table()).getAllByRole('row');
    const marks = within(table()).getAllByText(t.history.reversal);

    expect(marks).toHaveLength(1);
    expect(rows.length).toBeGreaterThan(marks.length);
  });

  it('발생 시각을 yyyy-MM-dd HH:mm으로 줄여 낸다 — 공장 시각(UTC+7)', () => {
    renderPane();

    expect(within(table()).getByText('2026-08-06 07:12')).toBeInTheDocument();
    expect(within(table()).queryByText('2026-08-06T09:12:00+09:00')).not.toBeInTheDocument();
  });

  it('영업일은 YYYY-MM-DD 그대로 낸다', () => {
    renderPane();

    expect(within(table()).getByText('2026-08-06')).toBeInTheDocument();
  });

  it('라인 열기 버튼의 접근 이름에 거래 번호가 있다', async () => {
    const { onToggleSelect, user } = renderPane();

    await user.click(
      screen.getByRole('button', { name: t.history.showLinesRow('SAMPLE-IT-0001') }),
    );

    expect(onToggleSelect).toHaveBeenCalledWith(transactionFixtures[0]);
  });

  it('고른 줄만 「닫기」가 되고 나머지는 「보기」다', () => {
    renderPane({ selected: { businessDate: '2026-08-06', transactionId: 9901 } });

    expect(
      screen.getByRole('button', { name: t.history.hideLinesRow('SAMPLE-IT-0001') }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: t.history.showLinesRow('SAMPLE-IT-0002') }),
    ).toBeInTheDocument();
  });

  it('영업일이 다르면 같은 번호라도 고른 것으로 보지 않는다', () => {
    renderPane({ selected: { businessDate: '2026-08-07', transactionId: 9901 } });

    expect(
      screen.getByRole('button', { name: t.history.showLinesRow('SAMPLE-IT-0001') }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /닫기$/ })).not.toBeInTheDocument();
  });
});

describe('TransactionPane — 기간 조건', () => {
  it('기간이 비면 조회가 잠기고 사유가 보인다', () => {
    renderPane({ appliedPeriod: { from: '', to: '' } });

    expect(screen.getByRole('button', { name: messages.common.search })).toBeDisabled();
    expect(screen.getByText(t.reasons.historyNeedsPeriod)).toBeInTheDocument();
  });

  it('한쪽만 채운 기간에서도 조회가 잠긴다', () => {
    renderPane({ appliedPeriod: { from: '2026-07-10', to: '' } });

    expect(screen.getByRole('button', { name: messages.common.search })).toBeDisabled();
  });

  it('뒤집힌 기간에는 다른 사유를 낸다', () => {
    renderPane({ appliedPeriod: { from: '2026-08-10', to: '2026-07-10' } });

    expect(screen.getByRole('button', { name: messages.common.search })).toBeDisabled();
    expect(screen.getByText(t.reasons.historyPeriodReversed)).toBeInTheDocument();
    expect(screen.queryByText(t.reasons.historyNeedsPeriod)).not.toBeInTheDocument();
  });

  it('성한 기간에서는 조회할 수 있다', async () => {
    const { onSearch, user } = renderPane();

    expect(screen.queryByText(t.reasons.historyNeedsPeriod)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onSearch).toHaveBeenCalledWith(PERIOD);
  });

  it('같은 값의 새 객체를 다시 받아도 고치던 날짜가 남는다', async () => {
    const { rerender, user } = renderPane();

    await pickDate(user, screen.getByLabelText(t.history.periodFrom), '2026-05-01');

    rerender({ appliedPeriod: { ...PERIOD } });

    expect(screen.getByLabelText(t.history.periodFrom)).toHaveTextContent('2026-05-01');
  });

  it('적용된 기간이 달라지면 칸이 따라간다', () => {
    const { rerender } = renderPane();

    rerender({ appliedPeriod: { from: '2026-01-01', to: '2026-01-31' } });

    expect(screen.getByLabelText(t.history.periodFrom)).toHaveTextContent('2026-01-01');
  });
});

describe('TransactionPane — 행 식별자', () => {
  it('번호가 같고 영업일이 다른 두 줄을 겹치지 않게 그린다', () => {
    const reportedErrors: unknown[] = [];
    const spy = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      reportedErrors.push(args[0]);
    });

    try {
      renderPane({ rows: sameNumberTransactionFixtures });

      expect(within(table()).getAllByRole('row')).toHaveLength(
        sameNumberTransactionFixtures.length + 1,
      );
      expect(within(table()).getByText('2026-08-06')).toBeInTheDocument();
      expect(within(table()).getByText('2026-08-07')).toBeInTheDocument();

      expect(reportedErrors.map(String).filter((message) => message.includes('same key'))).toEqual(
        [],
      );
    } finally {
      spy.mockRestore();
    }
  });
});

describe('TransactionPane — 조회 실패', () => {
  it('실패해도 기간 두 칸과 조회 버튼이 남는다', () => {
    renderPane({ isError: true, error: undefined, rows: [] });

    expect(screen.getByLabelText(t.history.periodFrom)).toBeEnabled();
    expect(screen.getByLabelText(t.history.periodTo)).toBeEnabled();
    expect(screen.getByRole('button', { name: messages.common.search })).toBeEnabled();
  });

  it('실패 상태에서 기간을 고쳐 다시 조회할 수 있다', async () => {
    const { onSearch, user } = renderPane({ isError: true, error: undefined, rows: [] });

    await pickDate(user, screen.getByLabelText(t.history.periodFrom), '2026-08-01');
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onSearch).toHaveBeenCalledWith({ from: '2026-08-01', to: PERIOD.to });
  });

  it('표 자리를 배너가 대신하고 빈 상태를 내지 않는다', () => {
    renderPane({ isError: true, error: undefined, rows: [] });

    expect(screen.getByRole('button', { name: messages.common.retry })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText(t.history.empty.noResultTitle)).not.toBeInTheDocument();
    expect(screen.queryByText(t.history.empty.notQueriedTitle)).not.toBeInTheDocument();
  });

  it('실패하면 쪽 이동을 내지 않는다', () => {
    renderPane({ isError: true, error: undefined, rows: [] });

    expect(screen.queryByRole('navigation', { name: t.pageNav.label })).not.toBeInTheDocument();
  });

  it('성공하면 배너를 내지 않는다', () => {
    renderPane();

    expect(screen.queryByRole('button', { name: messages.common.retry })).not.toBeInTheDocument();
    expect(screen.getByRole('table')).toBeInTheDocument();
  });
});

describe('TransactionPane — 빈 상태 세 갈래', () => {
  it('기간이 없으면 「아직 조회하지 않았다」이고 결과 없음이 아니다', () => {
    renderPane({ rows: [], hasQuery: false, appliedPeriod: { from: '', to: '' } });

    expect(screen.getByText(t.history.empty.notQueriedTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.history.empty.noResultTitle)).not.toBeInTheDocument();
    expect(screen.queryByText(t.history.empty.beyondLastTitle)).not.toBeInTheDocument();
  });

  it('조회했는데 0건이면 「기록이 없다」이고 미조회가 아니다', () => {
    renderPane({ rows: [], pageView: toPageView({ page: 1, size: 50, total: 0 }, 0) });

    expect(screen.getByText(t.history.empty.noResultTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.history.empty.notQueriedTitle)).not.toBeInTheDocument();
    expect(screen.queryByText(t.history.empty.beyondLastTitle)).not.toBeInTheDocument();
  });

  it('쪽 밖이면 첫 쪽으로 가는 안내를 낸다', async () => {
    const { onChangePage, user } = renderPane({
      rows: [],
      pageView: toPageView({ page: 9, size: 50, total: 3 }, 0),
    });

    expect(screen.getByText(t.history.empty.beyondLastTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.history.empty.noResultTitle)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.actions.goFirstPage }));

    expect(onChangePage).toHaveBeenCalledWith(1);
  });

  it('조회 전에는 쪽 이동을 내지 않는다', () => {
    renderPane({ rows: [], hasQuery: false, appliedPeriod: { from: '', to: '' } });

    expect(screen.queryByRole('navigation', { name: t.pageNav.label })).not.toBeInTheDocument();
  });

  it('조회 중에는 표 대신 로딩 표기를 낸다', () => {
    renderPane({ isLoading: true });

    expect(screen.getByRole('status', { name: t.loading.history })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});

describe('TransactionPane — 줄 누르기', () => {
  it('번호가 아닌 칸을 눌러도 그 거래의 라인을 연다', async () => {
    const { onToggleSelect, user } = renderPane();
    const firstRow = screen
      .getByRole('button', {
        name: t.history.showLinesRow('SAMPLE-IT-0001'),
      })
      .closest('tr');

    if (firstRow === null) throw new Error('거래 줄이 없습니다.');
    const [businessDateCell] = within(firstRow).getAllByRole('cell');
    if (businessDateCell === undefined) throw new Error('영업일 칸이 없습니다.');

    await user.click(businessDateCell);

    expect(onToggleSelect).toHaveBeenCalledWith(transactionFixtures[0]);
  });
});
