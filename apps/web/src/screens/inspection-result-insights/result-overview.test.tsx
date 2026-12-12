import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { components } from '@omf-mes/api-client';
import { describe, expect, it, vi } from 'vitest';
import { useState } from 'react';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { headerText } from '../../test/header-text';
import type { LookupSource } from '../../patterns/lookup-display';
import { EMPTY_INSPECTION_INSIGHT_FILTERS, type InspectionInsightFilters } from './filters';
import { SERVER_STATUS_WORDS } from '../../patterns/status-words';
import { ResultOverview } from './result-overview';

const source = (
  entries: LookupSource['entries'] = [],
  state: Partial<Pick<LookupSource, 'isError' | 'isLoading'>> = {},
): LookupSource => ({ entries, isError: false, isLoading: false, ...state });
const labels = {
  item: source([{ value: '101', label: '합성 품목', isActive: false }]),
  judgment: source([{ value: 'REJECTED', label: '불합격', isActive: true }]),
};
const emptyLabels = { item: source(), judgment: source() };

const filters: InspectionInsightFilters = {
  ...EMPTY_INSPECTION_INSIGHT_FILTERS,
  from: '2026-08-01',
  to: '2026-08-31',
  inspectionTypeCode: 'IQC',
};
const row = (id: number, no: string): components['schemas']['InspectionResult'] => ({
  inspectionResultId: id,
  inspectionResultNo: `SAMPLE-RESULT-${id}`,
  defects: [],
  inspectionRequestId: 900 + id,
  inspectionRequestNo: no,
  inspectionTypeCode: 'IQC',
  itemId: 101,
  lotId: 200 + id,
  lotNo: `SAMPLE-LOT-${id}`,
  inspectionRound: 1,
  inspectedQty: 30,
  acceptedQty: 28,
  rejectedQty: 2,
  heldQty: 0,
  uomId: 301,
  overallJudgmentCode: 'REJECTED',
  inspectorId: 401,
  inspectedAt: '2026-08-12T10:22:00+09:00',
  statusCode: '확정',
  processId: 501,
  processName: '합성 공정',
});
const route = (path: string, respond: StubRoute['respond']): StubRoute => ({
  match: (request) => new URL(request.url).pathname === path,
  respond,
});

describe('검사 결과 요약·목록', () => {
  it('서버 순서의 9열 평면 목록(검사자 열 · omf-all-around#85)과 검교정 만료 알림을 표시한다', async () => {
    const user = userEvent.setup();
    const onSortChange = vi.fn();
    const onPageChange = vi.fn();
    const onViewExpiredCalibration = vi.fn();
    const requests: URL[] = [];
    const routes = [
      route('/quality/inspection-results/summary', (request) => {
        requests.push(new URL(request.url));
        return jsonResponse({
          inspectionCount: 2,
          inspectedQty: 60,
          acceptedQty: 56,
          rejectedQty: 4,
          heldQty: 0,
          defectRate: 6.67,
          calibrationExpiredCount: 2,
          finalRoundOnly: true,
          asOf: '2026-08-31T09:30:00+09:00',
        });
      }),
      route('/quality/inspection-results', (request) => {
        requests.push(new URL(request.url));
        return jsonResponse({
          items: [row(2, 'SAMPLE-REQ-B'), row(1, 'SAMPLE-REQ-A')],
          page: { page: 1, size: 50, total: 51 },
        });
      }),
    ];

    renderWithProviders(
      <ResultOverview
        filters={filters}
        sort="inspectedAt,desc"
        page={1}
        labels={labels}
        onSortChange={onSortChange}
        onPageChange={onPageChange}
        onSelectResult={() => undefined}
        onViewExpiredCalibration={onViewExpiredCalibration}
      />,
      { fetch: createStubFetch(routes) },
    );

    expect(await screen.findByText('SAMPLE-REQ-B')).toBeInTheDocument();
    const table = screen.getByRole('table', { name: '검사 결과 목록' });
    expect(within(table).getAllByRole('columnheader')).toHaveLength(9);
    expect(within(table).getAllByRole('columnheader').map(headerText)).toEqual([
      '종합 판정',
      '검사 유형',
      '의뢰번호',
      '품목코드',
      '품목명',
      '검사/판정 수량',
      'LOT 번호',
      '검사자',
      '검사 일시 / 회차',
    ]);
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent('SAMPLE-REQ-B');
    expect(within(table).getAllByRole('row')[2]).toHaveTextContent('SAMPLE-REQ-A');
    expect(within(table).getAllByRole('cell', { name: 'IQC' }).length).toBeGreaterThan(0);
    expect(within(table).queryByText(/수입검사/)).toBeNull();
    expect(within(table).getByRole('columnheader', { name: /검사 일시 \/ 회차/ })).toHaveAttribute(
      'aria-sort',
      'descending',
    );
    await user.click(within(table).getByRole('button', { name: /의뢰번호/ }));
    expect(onSortChange).toHaveBeenCalledWith('inspectionRequestNo,asc');
    await user.click(screen.getByRole('button', { name: '다음' }));
    expect(onPageChange).toHaveBeenCalledWith(2);
    expect(screen.queryByRole('group', { name: /검사실적 요약 카드/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '집계 기준' })).not.toBeInTheDocument();
    expect(screen.queryByText(/^기준 /)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '갱신' })).toBeInTheDocument();
    expect(screen.queryByText('최종 회차만 집계합니다.')).not.toBeInTheDocument();
    expect(
      screen.getByText(/검교정 만료 장비 측정 건수 2건이 기본 집계에 포함/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/검교정 만료 결과 2건/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '검교정 만료만 분리해 보기' }));
    expect(onViewExpiredCalibration).toHaveBeenCalledOnce();
    expect(screen.queryByText('101')).not.toBeInTheDocument();
    expect(screen.getAllByText('합성 품목 (미사용)')).not.toHaveLength(0);
    expect(screen.getAllByText(SERVER_STATUS_WORDS.INSPECTION_RESULT.REJECTED)).not.toHaveLength(0);
    const viewRequests = requests.filter(
      (url) => url.pathname.startsWith('/quality/') && url.searchParams.get('size') !== '100',
    );
    expect(viewRequests).toHaveLength(2);
    for (const request of requests.filter((url) => url.pathname.startsWith('/quality/'))) {
      expect(request.searchParams.get('inspectionTypeCode')).toBe('IQC');
      expect(request.searchParams.get('finalRoundOnly')).toBe('true');
    }
  });

  it('줄을 누르면 그 결과를 고르고, 고른 줄은 의뢰번호 단추에 표시한다', async () => {
    const user = userEvent.setup();
    const onSelectResult = vi.fn();
    renderWithProviders(
      <ResultOverview
        filters={filters}
        sort="inspectedAt,desc"
        page={1}
        labels={emptyLabels}
        selectedId={1}
        onSortChange={() => undefined}
        onPageChange={() => undefined}
        onSelectResult={onSelectResult}
        onViewExpiredCalibration={() => undefined}
      />,
      {
        fetch: createStubFetch([
          route('/quality/inspection-results/summary', () =>
            jsonResponse({
              inspectionCount: 2,
              inspectedQty: 60,
              acceptedQty: 56,
              rejectedQty: 4,
              heldQty: 0,
              defectRate: 6.67,
              calibrationExpiredCount: 0,
              finalRoundOnly: true,
              asOf: '2026-08-31T09:30:00+09:00',
            }),
          ),
          route('/quality/inspection-results', () =>
            jsonResponse({
              items: [row(2, 'SAMPLE-REQ-B'), row(1, 'SAMPLE-REQ-A')],
              page: { page: 1, size: 50, total: 2 },
            }),
          ),
        ]),
      },
    );

    const table = await screen.findByRole('table', { name: '검사 결과 목록' });
    expect(await within(table).findByRole('button', { name: 'SAMPLE-REQ-A' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    await user.click(within(within(table).getAllByRole('row')[1]!).getAllByRole('cell')[3]!);

    expect(onSelectResult).toHaveBeenCalledWith(2);
  });

  it('검사 유형 「전체」는 목록을 유형 없이 한 번 조회하고, 유형별 요약 탭은 없다', async () => {
    const requests: URL[] = [];
    renderWithProviders(
      <ResultOverview
        filters={{ ...filters, inspectionTypeCode: '' }}
        sort="inspectedAt,desc"
        page={1}
        labels={emptyLabels}
        onSortChange={() => undefined}
        onPageChange={() => undefined}
        onSelectResult={() => undefined}
        onViewExpiredCalibration={() => undefined}
      />,
      {
        fetch: async (request) => {
          const url = new URL(request.url);
          requests.push(url);
          return url.pathname.endsWith('/summary')
            ? jsonResponse({
                inspectionCount: 0,
                inspectedQty: 0,
                acceptedQty: 0,
                rejectedQty: 0,
                heldQty: 0,
                defectRate: 0,
                finalRoundOnly: true,
                asOf: '2026-08-31T09:30:00+09:00',
              })
            : jsonResponse({ items: [], page: { page: 1, size: 50, total: 0 } });
        },
      },
    );

    expect(await screen.findByText('조회된 검사 결과가 없습니다')).toBeInTheDocument();
    expect(screen.queryByRole('tablist', { name: '검사 유형별 요약' })).not.toBeInTheDocument();
    const listRequests = requests.filter((url) => url.pathname === '/quality/inspection-results');
    expect(listRequests).toHaveLength(1);
    expect(listRequests[0]?.searchParams.has('inspectionTypeCode')).toBe(false);
  });

  it('기간이 미확정이면 API를 호출하지 않는다', () => {
    const calls: Request[] = [];
    renderWithProviders(
      <ResultOverview
        filters={EMPTY_INSPECTION_INSIGHT_FILTERS}
        sort="inspectedAt,desc"
        page={1}
        labels={emptyLabels}
        onSortChange={() => undefined}
        onPageChange={() => undefined}
        onSelectResult={() => undefined}
        onViewExpiredCalibration={() => undefined}
      />,
      { fetch: async (request) => (calls.push(request), jsonResponse({})) },
    );

    expect(screen.getByText('조회 기간 또는 LOT 번호를 입력해 주세요.')).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it('다음 page placeholder 동안 이전 page 행과 선택을 숨긴다', async () => {
    const user = userEvent.setup();
    const PendingPage = () => {
      const [page, setPage] = useState(1);
      return (
        <ResultOverview
          filters={filters}
          sort="inspectedAt,desc"
          page={page}
          labels={labels}
          onSortChange={() => undefined}
          onPageChange={setPage}
          onSelectResult={() => undefined}
          onViewExpiredCalibration={() => undefined}
        />
      );
    };
    renderWithProviders(<PendingPage />, {
      fetch: async (request) => {
        const url = new URL(request.url);
        if (url.pathname.endsWith('/summary'))
          return jsonResponse({
            inspectionCount: 1,
            inspectedQty: 30,
            acceptedQty: 28,
            rejectedQty: 2,
            heldQty: 0,
            defectRate: 6.67,
            finalRoundOnly: true,
            asOf: '2026-08-31T09:30:00+09:00',
          });
        if (url.searchParams.get('page') === '2') return new Promise(() => undefined);
        return jsonResponse({
          items: [row(1, 'SAMPLE-PAGE-ONE')],
          page: { page: 1, size: 50, total: 51 },
        });
      },
    });

    await user.click(await screen.findByRole('button', { name: '다음' }));
    expect(
      await screen.findByRole('status', { name: '검사 결과 페이지를 불러오는 중' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('SAMPLE-PAGE-ONE')).not.toBeInTheDocument();
  });

  it('재검 전체 보기에서 같은 페이지의 사슬을 회차 깊이로 표시한다', async () => {
    const root = row(1, 'SAMPLE-ROOT');
    const reinspection = {
      ...row(2, 'SAMPLE-REINSPECTION'),
      inspectionRequestId: root.inspectionRequestId,
      inspectionRound: 2,
      previousResultId: 1,
    };
    const allRounds = { ...filters, finalRoundOnly: false };
    const requests: URL[] = [];

    renderWithProviders(
      <ResultOverview
        filters={allRounds}
        sort="inspectedAt,desc"
        page={1}
        labels={emptyLabels}
        onSortChange={() => undefined}
        onPageChange={() => undefined}
        onSelectResult={() => undefined}
        onViewExpiredCalibration={() => undefined}
      />,
      {
        fetch: async (request) => {
          const url = new URL(request.url);
          requests.push(url);
          return url.pathname.endsWith('/summary')
            ? jsonResponse({
                inspectionCount: 1,
                inspectedQty: 30,
                acceptedQty: 28,
                rejectedQty: 2,
                heldQty: 0,
                defectRate: 6.67,
                finalRoundOnly: false,
                asOf: '2026-08-31T09:30:00+09:00',
              })
            : jsonResponse({
                items: [root, reinspection],
                page: { page: 1, size: 50, total: 1 },
              });
        },
      },
    );

    const rootLink = await screen.findByText('SAMPLE-ROOT');
    const childLink = screen.getByText('SAMPLE-REINSPECTION');
    expect(rootLink).toHaveAttribute('data-depth', '0');
    expect(childLink).toHaveAttribute('data-depth', '1');
    expect(childLink).toHaveStyle({ paddingInlineStart: '1rem' });
    expect(screen.queryByText(/뿌리 결과 기준 페이지에서 재검 사슬 전체/)).not.toBeInTheDocument();
    for (const request of requests.filter((url) => url.pathname.startsWith('/quality/')))
      expect(request.searchParams.get('finalRoundOnly')).toBe('false');
  });

  it('참조 조회의 로딩·실패를 원본 ID나 코드로 바꾸지 않는다', async () => {
    renderWithProviders(
      <ResultOverview
        filters={filters}
        sort="inspectedAt,desc"
        page={1}
        labels={{
          item: source([], { isLoading: true }),
          judgment: source([], { isError: true }),
        }}
        onSortChange={() => undefined}
        onPageChange={() => undefined}
        onSelectResult={() => undefined}
        onViewExpiredCalibration={() => undefined}
      />,
      {
        fetch: async (request) =>
          new URL(request.url).pathname.endsWith('/summary')
            ? jsonResponse({
                inspectionCount: 1,
                inspectedQty: 30,
                acceptedQty: 28,
                rejectedQty: 2,
                heldQty: 0,
                defectRate: 6.67,
                finalRoundOnly: true,
                asOf: '2026-08-31T09:30:00+09:00',
              })
            : jsonResponse({
                items: [row(1, 'SAMPLE-LOOKUP')],
                page: { page: 1, size: 50, total: 1 },
              }),
      },
    );

    expect(await screen.findByText('이름 불러오는 중')).toBeInTheDocument();
    expect(screen.getByText(SERVER_STATUS_WORDS.INSPECTION_RESULT.REJECTED)).toBeInTheDocument();
    expect(screen.queryByText('101')).not.toBeInTheDocument();
    expect(screen.queryByText('REJECTED')).not.toBeInTheDocument();
  });
});
