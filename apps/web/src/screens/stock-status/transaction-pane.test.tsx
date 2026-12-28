import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { pickDate } from '../../test/date-picker';
import { historyLineFixtures } from './fixtures';
import { toPageView } from './pagination';
import { TransactionPane, type TransactionPaneProps } from './transaction-pane';

const t = messages.stockStatus;

const PERIOD = { from: '2026-07-10', to: '2026-08-10' };

const pageView = (total = historyLineFixtures.length) =>
  toPageView({ page: 1, size: 50, total }, historyLineFixtures.length);

const baseProps = (): TransactionPaneProps => ({
  appliedPeriod: PERIOD,
  rows: historyLineFixtures,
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
  includesLotSplit: false,
  onChangeLotSplit: () => undefined,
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

describe('TransactionPane — 열 구성', () => {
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
  it('들고 난 수량에 부호를 붙이고 창고와 위치를 나간 곳에서 들어온 곳 차례로 적는다', () => {
    renderPane();

    const [received, reversed] = within(table()).getAllByRole('row').slice(1);
    expect(received).toHaveTextContent('+1,200');
    expect(received).toHaveTextContent('0806-12');
    expect(reversed).toHaveTextContent('−300');
    expect(reversed).toHaveTextContent('SAMPLE-WH1 → SAMPLE-WH2');
    expect(reversed).toHaveTextContent(
      t.history.reversalOf(t.history.codeNames.transactionType.GOODS_ISSUE ?? ''),
    );
  });

  it('라인 열기 버튼의 접근 이름에 거래 번호가 있다', async () => {
    const { onToggleSelect, user } = renderPane();

    await user.click(
      screen.getByRole('button', { name: t.history.showLinesRow('SAMPLE-IT-0001') }),
    );

    expect(onToggleSelect).toHaveBeenCalledWith(historyLineFixtures[0]);
  });
});

describe('TransactionPane — 기간 조건', () => {
  it('성한 기간에서는 조회할 수 있다', async () => {
    const { onSearch, user } = renderPane();

    expect(screen.queryByText(t.reasons.historyNeedsPeriod)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onSearch).toHaveBeenCalledWith(PERIOD);
  });
});

describe('TransactionPane — 조회 실패', () => {
  it('실패 상태에서 기간을 고쳐 다시 조회할 수 있다', async () => {
    const { onSearch, user } = renderPane({ isError: true, error: undefined, rows: [] });

    await pickDate(user, screen.getByLabelText(t.history.periodFrom), '2026-08-01');
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onSearch).toHaveBeenCalledWith({ from: '2026-08-01', to: PERIOD.to });
  });
});

describe('TransactionPane — 빈 상태 세 갈래', () => {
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

    expect(onToggleSelect).toHaveBeenCalledWith(historyLineFixtures[0]);
  });
});
