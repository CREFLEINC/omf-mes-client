import { NETWORK_ERROR, normalizeApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ApiRequestError } from '../../patterns/request';
import {
  toWorkOrderCloseDailyLoadCause,
  WorkOrderCloseDailyResultsPane,
  type WorkOrderCloseDailyResultsState,
} from './daily-results-pane';
import type { WorkOrderCloseDailyResults } from './queries';

const t = messages.workOrderClose.dailyResults;

const qty = (good: number, defect: number, resultCount: number, correctedCount = 0) => ({
  goodQty: good,
  defectQty: defect,
  holdQty: 1,
  scrapQty: 2,
  reworkQty: 3,
  resultCount,
  correctedCount,
});

const data: WorkOrderCloseDailyResults = {
  uomId: 1,
  uomCode: 'EA',
  orderQty: 500,
  items: [
    {
      workDate: '2026-10-20',
      ...qty(120, 4, 5, 1),
      firstAt: '2026-10-20T06:10:00+07:00',
      lastAt: '2026-10-21T05:40:00+07:00',
      byShift: [
        { shiftId: 1, shiftName: '주간', ...qty(70, 3, 3, 1) },
        { shiftId: 2, shiftName: '야간', ...qty(40, 1, 1) },
        { shiftId: null, shiftName: '교대 없음', ...qty(10, 0, 1) },
      ],
    },
    {
      workDate: '2026-10-21',
      ...qty(80, 2, 2),
      firstAt: '2026-10-21T22:00:00+07:00',
      lastAt: '2026-10-22T05:00:00+07:00',
      byShift: [{ shiftId: 2, shiftName: '야간', ...qty(80, 2, 2) }],
    },
  ],
  totals: {
    goodQty: 200,
    defectQty: 6,
    holdQty: 2,
    scrapQty: 4,
    reworkQty: 6,
    resultCount: 7,
    correctedCount: 1,
  },
};

const resolved = (
  overrides: Partial<Extract<WorkOrderCloseDailyResultsState, { kind: 'RESOLVED' }>> = {},
): WorkOrderCloseDailyResultsState => ({
  kind: 'RESOLVED',
  data,
  refetchFailed: false,
  onRetry: () => undefined,
  ...overrides,
});
const pane = () => screen.getByRole('region', { name: t.pane });
const bodyRows = () =>
  within(pane())
    .getAllByRole('row')
    .filter((row) => row.closest('tbody'));

describe('toWorkOrderCloseDailyLoadCause', () => {
  const failed = (status: number, body: unknown) =>
    new ApiRequestError(normalizeApiError(status, body), { httpStatus: status });

  it('응답이 없으면 연결 끊김, 그 밖의 실패는 일반 실패로 본다', () => {
    expect(toWorkOrderCloseDailyLoadCause(new ApiRequestError(NETWORK_ERROR))).toBe('offline');
    expect(toWorkOrderCloseDailyLoadCause(failed(500, { message: 'x' }))).toBe('other');
    expect(
      toWorkOrderCloseDailyLoadCause(
        failed(422, {
          errors: [{ scope: 'field', field: 'x', code: 'INVALID', message: '형식 오류' }],
        }),
      ),
    ).toBe('other');
    expect(toWorkOrderCloseDailyLoadCause(new Error('render'))).toBe('other');
  });
});

describe('WorkOrderCloseDailyResultsPane', () => {
  it('다시 불러오기에 실패하면 표는 그대로 두고 경고와 다시 시도를 보인다', () => {
    const onRetry = vi.fn();
    render(
      <WorkOrderCloseDailyResultsPane
        state={resolved({ refetchFailed: true, onRetry })}
        unitLabel="EA"
      />,
    );

    expect(within(pane()).getByText(t.refetchFailed)).toBeInTheDocument();
    expect(bodyRows()).toHaveLength(2);
    fireEvent.click(within(pane()).getByRole('button', { name: messages.common.retry }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('불러오는 중에는 상태 표시, 처음 불러오기에 실패하면 구획 문구와 다시 시도를 보인다', () => {
    const onRetry = vi.fn();
    const { rerender } = render(
      <WorkOrderCloseDailyResultsPane state={{ kind: 'CHECKING' }} unitLabel={null} />,
    );
    expect(screen.getByRole('status', { name: t.loading })).toBeInTheDocument();

    rerender(
      <WorkOrderCloseDailyResultsPane
        state={{ kind: 'UNAVAILABLE', cause: 'other', onRetry }}
        unitLabel={null}
      />,
    );
    expect(within(pane()).getByText(t.loadFailedTitle)).toBeInTheDocument();
    expect(within(pane()).getByText(t.loadFailed)).toBeInTheDocument();
    fireEvent.click(within(pane()).getByRole('button', { name: messages.common.retry }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
