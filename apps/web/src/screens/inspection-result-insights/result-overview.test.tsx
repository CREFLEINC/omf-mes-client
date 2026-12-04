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
import type { LookupSource } from '../../patterns/lookup-display';
import { EMPTY_INSPECTION_INSIGHT_FILTERS, type InspectionInsightFilters } from './filters';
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
  it('같은 모집단의 5카드와 서버 순서의 9열 평면 목록(검사자 열 · omf-all-around#85)을 표시한다', async () => {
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
    /* 품목은 품목코드 · 품목명 두 열이다(품목 표기 분리) — 8열에서 9열. */
    expect(within(table).getAllByRole('columnheader')).toHaveLength(9);
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent('SAMPLE-REQ-B');
    expect(within(table).getAllByRole('row')[2]).toHaveTextContent('SAMPLE-REQ-A');
    expect(within(table).getByRole('columnheader', { name: /검사 일시 \/ 회차/ })).toHaveAttribute(
      'aria-sort',
      'descending',
    );
    await user.click(within(table).getByRole('button', { name: /의뢰번호/ }));
    expect(onSortChange).toHaveBeenCalledWith('inspectionRequestNo,asc');
    await user.click(screen.getByRole('button', { name: '다음' }));
    expect(onPageChange).toHaveBeenCalledWith(2);
    const cards = screen.getByRole('group', { name: '검사실적 요약 카드' });
    for (const label of ['검사 횟수', '검사 제품 수량', '합격량', '불합격량', '불량률']) {
      expect(within(cards).getByText(label)).toBeInTheDocument();
    }
    // 「기준 …」은 빼고 머리 오른쪽에 마지막 갱신 + [갱신](사용자 2026-10-30).
    expect(screen.queryByText(/^기준 /)).not.toBeInTheDocument();
    expect(screen.queryByText(/^마지막 갱신 /)).not.toBeInTheDocument(); // 2026-12-05 걷음
    expect(screen.getByRole('button', { name: '갱신' })).toBeInTheDocument();
    // 불량률 분모 안내는 「집계 기준」 말풍선 — 누르면 뜨고 3초 뒤 닫힌다.
    expect(screen.queryByText(/불량률의 분모는 검사수량/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '집계 기준' }));
    expect(screen.getByRole('tooltip')).toHaveTextContent(/불량률의 분모는 검사수량/);
    await waitFor(() => expect(screen.queryByRole('tooltip')).not.toBeInTheDocument(), {
      timeout: 4000,
    });
    expect(screen.queryByText('최종 회차만 집계합니다.')).not.toBeInTheDocument();
    expect(
      screen.getByText(/검교정 만료 장비 측정 건수 2건이 기본 집계에 포함/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/검교정 만료 결과 2건/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '검교정 만료만 분리해 보기' }));
    expect(onViewExpiredCalibration).toHaveBeenCalledOnce();
    expect(screen.queryByText('101')).not.toBeInTheDocument();
    expect(screen.getAllByText('합성 품목 (미사용)')).not.toHaveLength(0);
    expect(screen.getAllByText('불합격')).not.toHaveLength(0);
    // 요약 · 목록 두 요청(단위 확인용 결과 표본 size=100 · 단위 목록은 따로 센다).
    const viewRequests = requests.filter(
      (url) => url.pathname.startsWith('/quality/') && url.searchParams.get('size') !== '100',
    );
    expect(viewRequests).toHaveLength(2);
    for (const request of requests.filter((url) => url.pathname.startsWith('/quality/'))) {
      expect(request.searchParams.get('inspectionTypeCode')).toBe('IQC');
      expect(request.searchParams.get('finalRoundOnly')).toBe('true');
    }
  });

  it('전체 선택은 목록을 한 번 조회하고 요약은 [전체 · IQC · PQC · OQC] 탭으로 나눈다', async () => {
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
                inspectionCount: 1,
                inspectedQty: 10,
                acceptedQty: 9,
                rejectedQty: 1,
                heldQty: 0,
                defectRate: 10,
                finalRoundOnly: true,
                asOf: '2026-08-31T09:30:00+09:00',
              })
            : jsonResponse({ items: [], page: { page: 1, size: 50, total: 0 } });
        },
      },
    );

    // 「전체」면 유형별 요약이 탭이다 — 고른 탭의 요약만 보이고, 탭을 옮기면 그 유형을 부른다(사용자 2026-10-30).
    // 맨 앞 「전체」 탭은 유형 없이 합계를 부르고 처음 선다(사용자 2026-11-02).
    const user = userEvent.setup();
    const typeTabs = screen.getByRole('tablist', { name: '검사 유형별 요약' });
    expect(within(typeTabs).getByRole('tab', { name: '전체' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(
      await screen.findByRole('group', { name: '전체 검사실적 요약 카드' }),
    ).toBeInTheDocument();
    for (const label of ['IQC (수입검사)', 'PQC (공정검사)', 'OQC (출하검사)']) {
      await user.click(within(typeTabs).getByRole('tab', { name: label }));
      expect(
        await screen.findByRole('group', { name: `${label} 검사실적 요약 카드` }),
      ).toBeInTheDocument();
    }
    expect(screen.getAllByRole('group', { name: /검사실적 요약 카드$/ })).toHaveLength(1);
    expect(
      screen.queryByText(/검사유형별 요약을 분리하며 서로 합산하지 않습니다/),
    ).not.toBeInTheDocument();
    expect(await screen.findByText('조회된 검사 결과가 없습니다')).toBeInTheDocument();

    const summaryTypes = requests
      .filter((url) => url.pathname.endsWith('/summary'))
      .map((url) => url.searchParams.get('inspectionTypeCode'))
      .sort();
    expect(summaryTypes).toEqual(['IQC', 'OQC', 'PQC', null]);
    const listRequest = requests.find(
      (url) =>
        url.pathname === '/quality/inspection-results' && url.searchParams.get('size') !== '100',
    );
    expect(listRequest?.searchParams.has('inspectionTypeCode')).toBe(false);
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

    // 의뢰번호는 글자다 — 줄을 눌러 상세를 연다(사용자 2026-11-02).
    const rootLink = await screen.findByText('SAMPLE-ROOT');
    const childLink = screen.getByText('SAMPLE-REINSPECTION');
    expect(rootLink).toHaveAttribute('data-depth', '0');
    expect(childLink).toHaveAttribute('data-depth', '1');
    expect(childLink).toHaveStyle({ paddingInlineStart: '1rem' });
    expect(screen.queryByText(/뿌리 결과 기준 페이지에서 재검 사슬 전체/)).not.toBeInTheDocument();
    // 검사 결과 조회만 본다 — 단위 목록(/mdm/uoms)은 회차 조건과 상관없다.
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
    expect(screen.getByText('이름을 불러오지 못했습니다')).toBeInTheDocument();
    expect(screen.queryByText('101')).not.toBeInTheDocument();
    expect(screen.queryByText('REJECTED')).not.toBeInTheDocument();
  });
});
