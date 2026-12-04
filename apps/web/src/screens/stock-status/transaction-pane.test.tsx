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

/** `.wide-table`이 표에 주는 최소 폭(58rem). **바닥이지 천장이 아니다.** */
const WIDE_TABLE_MIN_PX = 928;

/** 축 열(주 식별자)이 한 줄에 들어가는 폭(계획 정정 2). */
const AXIS_COLUMN_PX = 200;

const toPx = (width: string | undefined): number =>
  width === undefined ? 0 : Number.parseInt(width, 10);

const columns = (): Column<TransactionView>[] =>
  buildTransactionColumns({ selected: null, onToggleSelect: () => undefined });

const PERIOD = { from: '2026-07-10', to: '2026-08-10' };

const pageView = (total = transactionFixtures.length) =>
  toPageView({ page: 1, size: 50, total }, transactionFixtures.length);

/** 성한 조회 한 벌. **다시 그릴 때도 같은 값에서 시작해야** 되돌림 판정이 뜻을 갖는다. */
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
  /*
   * **수량 열이 없다**(C56). 계약의 이 목록은 헤더라 수량을 주지 않는다 — 만들면 라인을
   * 훑어 더해야 하고, 라인마다 단위가 달라 그 합은 틀린 값이다.
   */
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
    /* 선행 단언과 짝을 이룬다 — 머리글이 실제로 그려진 뒤에 「없다」를 본다. */
    expect(headerNames()).not.toContain(t.history.lines.qty);
  });

  /* 축 열은 「번호 + 역처리 칩」이 한 줄에 들어가야 훑을 수 있다(계획 정정 2). */
  it('축 열이 200px 이상이고 모든 열이 폭을 지정한다', () => {
    const all = columns();

    expect(
      toPx(all.find((column) => column.key === 'transactionNo')?.width),
    ).toBeGreaterThanOrEqual(AXIS_COLUMN_PX);
    expect(all.every((column) => column.width !== undefined)).toBe(true);
  });

  /*
   * **합을 `.wide-table` 하한 아래로 누르지 않는다.** 고정 배치에서 합이 하한보다 작으면
   * 남는 폭이 나뉘어 들어가 선언과 실렌더가 어긋난다(브라우저 확인 F-B2).
   */
  it('열 폭 합이 wide-table 하한 이상이다', () => {
    const total = columns().reduce((sum, column) => sum + toPx(column.width), 0);

    expect(total).toBeGreaterThanOrEqual(WIDE_TABLE_MIN_PX);
  });

  /*
   * **이 구획에 선택칸을 두지 않는다**(계획 결정 14 · #45). 거래 유형 조건을 `Select`로
   * 만들면 값 목록이 미확정이라 자리표시가 비고, 조건 입력이 창으로 옮겨졌을 때
   * 「창 안 선택칸이 잘린다」가 걸릴 자리가 생긴다.
   */
  it('조건에 선택칸이 없고 날짜 두 칸과 버튼뿐이다', () => {
    renderPane();

    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.getByLabelText(t.history.periodFrom)).toHaveTextContent(PERIOD.from);
    expect(screen.getByLabelText(t.history.periodTo)).toHaveTextContent(PERIOD.to);
  });

  /* 조회 조건 상자에는 빨간 * 를 달지 않는다 — 비면 [조회]가 잠기고 이유가 보인다(omf-all-around#405). */
  it('기간 칸 이름에 빨간 * 가 없다', () => {
    renderPane();

    expect(document.querySelector('.stock-status-history-search .required-mark')).toBeNull();
    expect(
      document.querySelector('.stock-status-history-search [aria-required="true"]'),
    ).toBeNull();
    expect(screen.getByText(t.history.periodFrom).textContent).toBe(t.history.periodFrom);
  });

  /*
   * **원천 전표의 번호를 내지 않는다**(#44 · C56). 유형 코드만 낸다 — 번호를 이름으로 풀
   * 참조가 이 화면에 없어 내면 내부 번호가 그대로 화면에 선다.
   */
  /* 코드는 한국어 이름으로 낸다(사용자 지시 2026-12-02). */
  it('원천 전표 유형은 이름으로 내고 그 번호는 내지 않는다', () => {
    renderPane();

    const body = table().textContent ?? '';

    expect(body).toContain(t.history.codeNames.sourceDocumentType.GOODS_RECEIPT ?? '');
    expect(body).not.toContain('GOODS_RECEIPT');
    /* 픽스처의 번호 대역(9900대)이 표 어디에도 나오지 않는다. */
    expect(body).not.toContain('9901');
    expect(body).not.toContain('9902');
  });
});

describe('TransactionPane — 표시', () => {
  /* 취소가 행을 지우지 않고 역처리 행을 더한다 — 표식이 없으면 두 번 움직인 것으로 읽는다. */
  it('역처리 거래에만 표식이 붙는다', () => {
    renderPane();

    const rows = within(table()).getAllByRole('row');
    const marks = within(table()).getAllByText(t.history.reversal);

    expect(marks).toHaveLength(1);
    /* 짝 방향 — 표식이 붙지 않은 줄이 함께 있다(둘 다 붙으면 위 단언이 무의미해진다). */
    expect(rows.length).toBeGreaterThan(marks.length);
  });

  /* 25자 원본을 그대로 그리면 좁은 열에서 여러 줄로 접힌다 — `as-of.ts`가 줄인 형태를 쓴다. */
  it('발생 시각을 yyyy-MM-dd HH:mm으로 줄여 낸다 — 공장 시각(UTC+7)', () => {
    renderPane();

    /* 09:12(+09:00)는 공장 시각 07:12 — 조정 · 폐기 이력과 같은 기준(omf-all-around#405). */
    expect(within(table()).getByText('2026-08-06 07:12')).toBeInTheDocument();
    expect(within(table()).queryByText('2026-08-06T09:12:00+09:00')).not.toBeInTheDocument();
  });

  /* 영업일은 식별자의 일부라 줄여 적지 않는다 — 상세를 부를 때 경로에 그대로 실린다. */
  it('영업일은 YYYY-MM-DD 그대로 낸다', () => {
    renderPane();

    expect(within(table()).getByText('2026-08-06')).toBeInTheDocument();
  });

  /*
   * 접근 이름에 **거래 번호**를 넣는다 — 「보기」가 줄마다 되풀이되면 어느 거래를 여는지
   * 보조기술 사용자가 알 수 없다.
   */
  it('라인 열기 버튼의 접근 이름에 거래 번호가 있다', async () => {
    const { onToggleSelect, user } = renderPane();

    await user.click(
      screen.getByRole('button', { name: t.history.showLinesRow('SAMPLE-IT-0001') }),
    );

    expect(onToggleSelect).toHaveBeenCalledWith(transactionFixtures[0]);
  });

  /*
   * **영업일과 번호가 둘 다 같아야 같은 거래다** — 번호만 견주면 다른 영업일의 같은 번호가
   * 열린 것으로 보인다. 픽스처의 두 줄은 영업일이 다르다.
   */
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
  /*
   * **기간이 없으면 조회를 잠근다**(계획 결정 14). 성능이 아니라 가능·불가능의 문제라
   * 사유를 그렇게 적고, 비활성 컨트롤은 포커스를 받지 못하므로 항상 보이는 텍스트로 잇는다.
   */
  it('기간이 비면 조회가 잠기고 사유가 보인다', () => {
    renderPane({ appliedPeriod: { from: '', to: '' } });

    expect(screen.getByRole('button', { name: messages.common.search })).toBeDisabled();
    expect(screen.getByText(t.reasons.historyNeedsPeriod)).toBeInTheDocument();
  });

  /* 한쪽만 채운 기간으로는 조회할 수 없다 — 계약이 둘 다 필수로 둔다. */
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

  /* 짝 방향 — 성한 기간에서는 잠기지 않고 사유도 나오지 않는다. */
  it('성한 기간에서는 조회할 수 있다', async () => {
    const { onSearch, user } = renderPane();

    expect(screen.queryByText(t.reasons.historyNeedsPeriod)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onSearch).toHaveBeenCalledWith(PERIOD);
  });

  /*
   * **되돌림을 참조가 아니라 값으로 판정한다**(#43). 같은 값의 새 객체를 부모가 다시 내려도
   * 고치던 날짜가 사라지지 않아야 한다 — 조회 응답이 도착해 다시 그려질 때가 그 자리다.
   */
  it('같은 값의 새 객체를 다시 받아도 고치던 날짜가 남는다', async () => {
    const { rerender, user } = renderPane();

    await pickDate(user, screen.getByLabelText(t.history.periodFrom), '2026-05-01');

    rerender({ appliedPeriod: { ...PERIOD } });

    expect(screen.getByLabelText(t.history.periodFrom)).toHaveTextContent('2026-05-01');
  });

  /* 주소가 정본이다 — 값이 실제로 달라지면 고치던 값도 그 값으로 되돌아간다. */
  it('적용된 기간이 달라지면 칸이 따라간다', () => {
    const { rerender } = renderPane();

    rerender({ appliedPeriod: { from: '2026-01-01', to: '2026-01-31' } });

    expect(screen.getByLabelText(t.history.periodFrom)).toHaveTextContent('2026-01-01');
  });
});

describe('TransactionPane — 행 식별자', () => {
  /*
   * **번호가 같고 영업일이 다른 두 줄이 서로 다른 행이다.** 계약이 원장을 영업일로 나눠
   * 저장하므로 실제로 생길 수 있는 형태다. 행 키를 번호 한 조각으로 줄이면 React가 둘을
   * 같은 행으로 보아 경고를 내고, 쪽을 넘길 때 앞 쪽의 행이 남아 보인다.
   *
   * **키가 화면에 서지 않아** 렌더 결과만으로는 갈 수 없다 — React가 겹침을 알리는 자리를
   * 그대로 본다. 키 판정 자체는 `types.test.ts`가 값으로 고정하고, 이 단언은 **표가 그 판정을
   * 실제로 쓰는지**를 잡는다(둘이 짝이라야 되돌림이 어느 쪽에서 일어나도 죽는다).
   */
  it('번호가 같고 영업일이 다른 두 줄을 겹치지 않게 그린다', () => {
    const reportedErrors: unknown[] = [];
    const spy = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      reportedErrors.push(args[0]);
    });

    try {
      renderPane({ rows: sameNumberTransactionFixtures });

      /* 선행 단언 — 두 줄이 실제로 그려졌다. */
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
  /**
   * **실패해도 조건 줄은 남는다.** 감추면 사용자가 기간을 고칠 수단을 잃어 같은 기간으로
   * 다시 부르는 것 말고는 할 수 있는 일이 없다 — 같은 화면 잔액 구획이 「조건을 고칠 수단이
   * 사라지면 안 된다」로 쓰는 규칙과 반대가 된다.
   */
  it('실패해도 기간 두 칸과 조회 버튼이 남는다', () => {
    renderPane({ isError: true, error: undefined, rows: [] });

    expect(screen.getByLabelText(t.history.periodFrom)).toBeEnabled();
    expect(screen.getByLabelText(t.history.periodTo)).toBeEnabled();
    expect(screen.getByRole('button', { name: messages.common.search })).toBeEnabled();
  });

  /* 실패한 기간을 고쳐 다시 부를 수 있다 — 이 구획의 조치가 「같은 요청 재시도」뿐이 아니다. */
  it('실패 상태에서 기간을 고쳐 다시 조회할 수 있다', async () => {
    const { onSearch, user } = renderPane({ isError: true, error: undefined, rows: [] });

    await pickDate(user, screen.getByLabelText(t.history.periodFrom), '2026-08-01');
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onSearch).toHaveBeenCalledWith({ from: '2026-08-01', to: PERIOD.to });
  });

  /*
   * **실패는 빈 상태가 아니다.** 「기록이 없다」로 내면 사용자가 자료가 없는 줄 알고 기간을
   * 넓히는데, 무엇을 해도 결과가 같다. 표 자리는 배너가 맡는다.
   */
  it('표 자리를 배너가 대신하고 빈 상태를 내지 않는다', () => {
    renderPane({ isError: true, error: undefined, rows: [] });

    expect(screen.getByRole('button', { name: messages.common.retry })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText(t.history.empty.noResultTitle)).not.toBeInTheDocument();
    expect(screen.queryByText(t.history.empty.notQueriedTitle)).not.toBeInTheDocument();
  });

  /* 실패한 조회에는 넘길 쪽이 없다 — 쪽 이동을 내면 같은 실패를 부르는 버튼이 된다. */
  it('실패하면 쪽 이동을 내지 않는다', () => {
    renderPane({ isError: true, error: undefined, rows: [] });

    expect(screen.queryByRole('navigation', { name: t.pageNav.label })).not.toBeInTheDocument();
  });

  /* 짝 방향 — 성공하면 배너가 없고 표가 그려진다(위 단언들이 저절로 통과하지 않게 한다). */
  it('성공하면 배너를 내지 않는다', () => {
    renderPane();

    expect(screen.queryByRole('button', { name: messages.common.retry })).not.toBeInTheDocument();
    expect(screen.getByRole('table')).toBeInTheDocument();
  });
});

describe('TransactionPane — 빈 상태 세 갈래', () => {
  /*
   * **조회 전이 맨 앞이다.** 요청을 보내지 않은 상태를 「기록이 없다」로 말하면 안내가 시키는
   * 조치(기간을 넓혀라)가 실제 원인(기간을 안 넣었다)과 어긋난다.
   */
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

  /* 조회하지 않았으면 넘길 쪽이 없다 — 쪽 이동을 내면 누를 수 없는 버튼이 생긴다. */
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

/* 「선택」 열을 걷고 줄 아무 곳이나 눌러 라인을 연다(사용자 지시 2026-12-02). */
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
