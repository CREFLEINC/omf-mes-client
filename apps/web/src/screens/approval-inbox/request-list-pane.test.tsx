import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { declaredColWidth } from '../../test/col-width';
import {
  FIRST_LINE_OF_MULTILINE_REASON,
  SECOND_LINE_OF_MULTILINE_REASON,
  requestFixtures,
  requestRowFixtures,
} from './fixtures';
import { toPageView } from './pagination';
import {
  REASON_COLUMN_BUDGET_PX,
  REQUEST_COLUMN_WIDTH,
  RequestListPane,
  WIDE_TABLE_MIN_WIDTH_PX,
} from './request-list-pane';
import type { RequestRow } from './types';

const t = messages.approvalInbox;

interface RenderOptions {
  rows?: RequestRow[];
  isLoading?: boolean;
  meta?: { page: number; size: number; total: number };
  selectedRequestId?: number | null;
  loadError?: ReactNode;
}

const renderPane = ({
  rows = requestRowFixtures,
  isLoading = false,
  meta = { page: 1, size: 20, total: rows.length },
  selectedRequestId = null,
  loadError = null,
}: RenderOptions = {}) => {
  const onSelect = vi.fn();
  const onChangePage = vi.fn();

  const result = render(
    <RequestListPane
      rows={rows}
      isLoading={isLoading}
      pageView={toPageView(meta)}
      pageMeta={meta}
      onChangePage={onChangePage}
      onChangeSize={vi.fn()}
      selectedRequestId={selectedRequestId}
      onSelect={onSelect}
      loadError={loadError}
    />,
  );

  return { ...result, onSelect, onChangePage, user: userEvent.setup() };
};

const renderedColumnWidths = (container: HTMLElement): (string | null)[] =>
  [...container.querySelectorAll<HTMLElement>('colgroup col')].map((col) =>
    col.style.width === '' ? null : declaredColWidth(col.style.width),
  );

const EXPECTED_COLUMN_WIDTHS: (string | null)[] = [
  REQUEST_COLUMN_WIDTH.approvalRequestNo,
  REQUEST_COLUMN_WIDTH.approvalTypeCode,
  REQUEST_COLUMN_WIDTH.status,
  REQUEST_COLUMN_WIDTH.requester,
  REQUEST_COLUMN_WIDTH.requestedAt,
  null,
];

const pxOf = (width: string): number => Number.parseInt(width, 10);

describe('열 폭 예산 — 선언(상수)', () => {
  it('흡수 열은 사유 하나뿐이다', () => {
    expect(Object.keys(REQUEST_COLUMN_WIDTH)).toEqual([
      'approvalRequestNo',
      'approvalTypeCode',
      'status',
      'requester',
      'requestedAt',
    ]);
  });

  it('지정 폭과 흡수 예산의 합이 표 최소 폭 안이다', () => {
    const specified = Object.values(REQUEST_COLUMN_WIDTH).reduce(
      (sum, width) => sum + pxOf(width),
      0,
    );

    expect(specified).toBe(632);
    expect(specified + REASON_COLUMN_BUDGET_PX).toBeLessThanOrEqual(WIDE_TABLE_MIN_WIDTH_PX);
  });

  it('상신 일시 칸이 일시 표기의 저장소 전례 폭을 갖는다', () => {
    expect(REQUEST_COLUMN_WIDTH.requestedAt).toBe('160px');
  });

  it('요청번호 · 승인 유형 · 상태 · 상신자가 좌우 배치 목록 칸 폭 안에 든다', () => {
    const leading =
      pxOf(REQUEST_COLUMN_WIDTH.approvalRequestNo) +
      pxOf(REQUEST_COLUMN_WIDTH.approvalTypeCode) +
      pxOf(REQUEST_COLUMN_WIDTH.status) +
      pxOf(REQUEST_COLUMN_WIDTH.requester);

    expect(leading).toBeLessThanOrEqual(480);
  });
});

describe('열 폭 예산 — 산출물(열 정의)', () => {
  it('표가 받은 폭이 열마다·차례대로 선언과 같다', () => {
    const { container } = renderPane();

    expect(screen.getAllByRole('columnheader')).toHaveLength(6);
    expect(renderedColumnWidths(container)).toEqual(EXPECTED_COLUMN_WIDTHS);
  });

  it('폭 없는 열이 정확히 하나다 — 그 하나가 남는 폭을 흡수한다', () => {
    const { container } = renderPane();
    const widths = renderedColumnWidths(container);

    expect(widths).toHaveLength(6);
    expect(widths.filter((width) => width === null)).toHaveLength(1);
    expect(widths.at(-1)).toBeNull();
  });

  it('표가 받은 지정 폭의 합과 흡수 예산이 표 최소 폭 안이다', () => {
    const { container } = renderPane();
    const specified = renderedColumnWidths(container)
      .filter((width): width is string => width !== null)
      .reduce((sum, width) => sum + pxOf(width), 0);

    expect(specified).toBe(632);
    expect(specified + REASON_COLUMN_BUDGET_PX).toBeLessThanOrEqual(WIDE_TABLE_MIN_WIDTH_PX);
  });
});

describe('RequestListPane — 확정된 여섯 열', () => {
  it('머리글이 확정 목록 그대로이고 차례도 같다', () => {
    renderPane();

    expect(
      screen
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent?.replace('drag_indicator', '')),
    ).toEqual([
      t.fields.approvalRequestNo,
      t.fields.approvalTypeCode,
      t.fields.status,
      t.fields.requestedByName,
      t.fields.requestedAt,
      t.fields.reason,
    ]);
  });

  it('상신 일시를 시각까지 낸다', () => {
    const { container } = renderPane();
    const text = container.textContent ?? '';

    expect(screen.getByText('2026-08-06 12:20')).toBeInTheDocument();
    expect(screen.getByText('2026-08-05 07:05')).toBeInTheDocument();
    expect(text).toContain('12:20');
    expect(text).toContain('16:40');
  });

  it('승인 유형 열이 서고 사람이 읽는 이름을 낸다', () => {
    renderPane();

    expect(
      screen.getByRole('columnheader', { name: t.fields.approvalTypeCode }),
    ).toBeInTheDocument();
    expect(screen.getAllByText('폐기 출고').length).toBe(2);
    expect(screen.getByText('재고 조정')).toBeInTheDocument();
  });

  it('대상 표시명을 목록에 내지 않는다 — 대상은 상세 구획 소관이다', () => {
    const { container } = renderPane();
    const text = container.textContent ?? '';

    expect(screen.getAllByRole('columnheader')).toHaveLength(6);
    expect(text).toContain('폐기 출고');

    for (const request of requestFixtures) {
      if (request.target.displayName !== '') expect(text).not.toContain(request.target.displayName);
    }
  });

  it('진행 단계를 목록에 내지 않는다', () => {
    const { container } = renderPane();
    const text = container.textContent ?? '';

    expect(text).toContain('SYNTH-REQ-001');
    expect(text).not.toContain('2 / 3');
    expect(text).not.toContain('2 / 1');
  });
});

describe('RequestListPane — 보이는 값', () => {
  it('요청번호와 상신자 이름을 낸다', () => {
    renderPane();

    expect(screen.getByText('SYNTH-REQ-001')).toBeInTheDocument();
    expect(screen.getAllByText('합성 상신자1').length).toBe(2);
  });

  it('내부 번호를 어느 칸에도 내지 않는다', () => {
    const { container } = renderPane();
    const text = container.textContent ?? '';

    expect(text).toContain('합성 상신자1');
    expect(text).toContain('SYNTH-REQ-001');

    for (const request of requestFixtures) {
      expect(text).not.toContain(String(request.approvalRequestId));
      expect(text).not.toContain(String(request.requestedBy));
      expect(text).not.toContain(String(request.target.targetId));
    }
  });

  it('사유는 첫 줄만 낸다 — 요약 열을 두지 않는다', () => {
    renderPane();

    expect(screen.getByText(FIRST_LINE_OF_MULTILINE_REASON)).toBeInTheDocument();
    expect(screen.queryByText(SECOND_LINE_OF_MULTILINE_REASON)).not.toBeInTheDocument();
    expect(
      screen.queryByRole('columnheader', { name: new RegExp('요약') }),
    ).not.toBeInTheDocument();
  });

  it('이름이 오지 않은 자리에 번호를 대신 내지 않는다', () => {
    renderPane();

    expect(screen.getByText(t.values.unknownRequester)).toBeInTheDocument();
  });
});

describe('RequestListPane — 고르기', () => {
  it('줄 아무 곳이나 누르면 그 요청을 고른다', async () => {
    const { onSelect, user } = renderPane();

    await user.click(screen.getByText('SYNTH-REQ-001'));

    expect(onSelect).toHaveBeenCalledWith(9001);
  });

  it('사유 칸을 눌러도 그 요청을 고른다', async () => {
    const { onSelect, user } = renderPane();

    await user.click(screen.getByText(FIRST_LINE_OF_MULTILINE_REASON));

    expect(onSelect).toHaveBeenCalledWith(9001);
  });

  it('요청번호 칸이 줄 고르기 단추라 방향키로 다음 줄에 간다', async () => {
    const { user } = renderPane();

    screen.getByRole('button', { name: 'SYNTH-REQ-001' }).focus();
    await user.keyboard('{ArrowDown}');

    expect(screen.getByRole('button', { name: 'SYNTH-REQ-002' })).toHaveFocus();
  });

  it('고른 행을 표시한다', () => {
    renderPane({ selectedRequestId: 9001 });

    expect(screen.getByRole('button', { name: 'SYNTH-REQ-001' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(screen.getByRole('button', { name: 'SYNTH-REQ-002' })).not.toHaveAttribute(
      'aria-current',
    );
  });
});

describe('RequestListPane — 빈 상태', () => {
  it('0건이어도 표를 그리고 그 안의 빈 자리가 맡는다', () => {
    renderPane({ rows: [], meta: { page: 1, size: 20, total: 0 } });

    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByText(t.empty.noResultTitle)).toBeInTheDocument();
  });

  it('쪽 밖은 결과 없음과 다른 안내다', async () => {
    const { onChangePage, user } = renderPane({
      rows: [],
      meta: { page: 9, size: 20, total: 45 },
    });

    expect(screen.getByText(t.empty.beyondLastTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.noResultTitle)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.actions.goFirstPage }));
    expect(onChangePage).toHaveBeenCalledWith(1);
  });
});

describe('RequestListPane — 조회 실패와 로딩', () => {
  it('실패하면 표도 빈 상태 문구도 내지 않는다', () => {
    renderPane({ rows: [], loadError: <p>조회에 실패했습니다</p> });

    expect(screen.getByText('조회에 실패했습니다')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText(t.empty.noResultTitle)).not.toBeInTheDocument();
  });

  it('불러오는 중에는 그 사실을 알린다', () => {
    renderPane({ rows: [], isLoading: true });

    expect(screen.getByRole('status', { name: t.loading.list })).toBeInTheDocument();
    expect(screen.queryByText(t.empty.noResultTitle)).not.toBeInTheDocument();
  });
});
