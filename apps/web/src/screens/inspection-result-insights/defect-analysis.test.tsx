import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { EMPTY_INSPECTION_INSIGHT_FILTERS, type InspectionInsightFilters } from './filters';
import { DefectAnalysis } from './defect-analysis';
import { fillTrendDays } from './trend-panels';

const filters: InspectionInsightFilters = {
  ...EMPTY_INSPECTION_INSIGHT_FILTERS,
  from: '2026-08-01',
  to: '2026-08-31',
  inspectionTypeCode: 'PQC',
  itemId: '101',
};
const route = (path: string, respond: StubRoute['respond']): StubRoute => ({
  match: (request) => new URL(request.url).pathname === path,
  respond,
});

describe('검사 추이·불량 분포', () => {
  it('추이는 기간의 모든 날을 날짜 차례로 그리고, 표는 서버 point 순서 그대로다', async () => {
    const calls: URL[] = [];
    let requestCount = 0;
    const { queryClient } = renderWithProviders(<DefectAnalysis filters={filters} />, {
      fetch: createStubFetch([
        route('/quality/inspection-results/defect-rate-trend', (request) => {
          calls.push(new URL(request.url));
          requestCount += 1;
          if (requestCount > 1)
            return jsonResponse({ message: 'synthetic error' }, { status: 500 });
          return jsonResponse({
            points: [
              { bucket: '2026-08-02', inspectedQty: 20, rejectedQty: 2, defectRate: 10 },
              { bucket: '2026-08-01', inspectedQty: 10, rejectedQty: 1, defectRate: 10 },
            ],
            asOf: '2026-08-31T10:30:00+09:00',
          });
        }),
      ]),
    });

    // 그래프 축은 기간의 모든 날(검사 없는 날은 0) — 「08-01」 형식, 날짜 차례(사용자 2026-12-07 개편 안 A).
    const chart = await screen.findByRole('img', { name: /08-01 10%.*08-02 10%.*08-03 0%/ });
    expect(chart).toBeInTheDocument();
    const table = screen.getByRole('table', { name: '불량률 추이 데이터' });
    expect(within(table).getAllByRole('columnheader')).toHaveLength(4);
    const rows = within(table).getAllByRole('row');
    expect(
      within(rows[1]!)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['2026-08-02', '20', '2', '10%']);
    expect(
      within(rows[2]!)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['2026-08-01', '10', '1', '10%']);
    // 「기준 …」 시각은 뺐다 — 화면 위 「마지막 갱신」이 대신한다(사용자 2026-10-30).
    expect(screen.queryByText(/^기준 /)).not.toBeInTheDocument();
    expect(calls).toHaveLength(1);
    expect(calls[0]?.searchParams.get('finalRoundOnly')).toBe('true');

    await queryClient.refetchQueries({ queryKey: ['inspection-result-insights', 'trend'] });
    await waitFor(() =>
      expect(screen.getByText('불량률 추이를 불러오지 못했습니다.')).toBeInTheDocument(),
    );
    expect(screen.queryByRole('img', { name: /08-02 10%/ })).not.toBeInTheDocument();
    expect(screen.queryByText('기준 2026-08-31 08:30')).not.toBeInTheDocument();
  });

  it('검사 유형이 비면 합계 추이 하나를 유형 없이 부른다', async () => {
    const calls: URL[] = [];
    renderWithProviders(<DefectAnalysis filters={{ ...filters, inspectionTypeCode: '' }} />, {
      fetch: createStubFetch([
        route('/quality/inspection-results/defect-rate-trend', (request) => {
          calls.push(new URL(request.url));
          return jsonResponse({
            points: [{ bucket: '2026-08-01', inspectedQty: 10, rejectedQty: 1, defectRate: 10 }],
            asOf: '2026-08-31T10:30:00+09:00',
          });
        }),
      ]),
    });

    expect(await screen.findByRole('table', { name: '불량률 추이 데이터' })).toBeInTheDocument();
    // 유형별로 셋을 쌓지 않는다(사용자 2026-11-02).
    expect(screen.getAllByRole('table', { name: /불량률 추이 데이터$/ })).toHaveLength(1);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.searchParams.has('inspectionTypeCode')).toBe(false);
    expect(calls[0]?.searchParams.get('finalRoundOnly')).toBe('true');
  });

  it('수입검사(IQC)는 분포 표 대신 안내를 두고 분포를 부르지 않는다', async () => {
    let distributionCalls = 0;
    renderWithProviders(<DefectAnalysis filters={{ ...filters, inspectionTypeCode: 'IQC' }} />, {
      fetch: createStubFetch([
        route('/quality/inspection-results/defect-rate-trend', () =>
          jsonResponse({ points: [], asOf: '2026-08-31T10:30:00+09:00' }),
        ),
        route('/quality/defect-records/distribution', () => {
          distributionCalls += 1;
          return jsonResponse({
            nodes: [],
            groupBy: 'defectCode',
            asOf: '2026-08-31T10:31:00+09:00',
          });
        }),
      ]),
    });

    expect(
      await screen.findByText('수입검사는 불량 분포를 따로 볼 수 없습니다.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: '불량코드 분포' })).not.toBeInTheDocument();
    expect(distributionCalls).toBe(0);
  });

  it('불량 분포는 모집단 안내 없이 빈 응답에도 5열 골격을 유지한다', async () => {
    const calls: URL[] = [];
    renderWithProviders(<DefectAnalysis filters={filters} />, {
      fetch: createStubFetch([
        route('/quality/inspection-results/defect-rate-trend', () =>
          jsonResponse({ points: [], asOf: '2026-08-31T10:30:00+09:00' }),
        ),
        route('/quality/defect-records/distribution', (request) => {
          calls.push(new URL(request.url));
          return jsonResponse({
            nodes: [],
            groupBy: 'defectCode',
            asOf: '2026-08-31T10:31:00+09:00',
          });
        }),
      ]),
    });

    const table = await screen.findByRole('table', { name: '불량코드 분포' });
    expect(within(table).getAllByRole('columnheader')).toHaveLength(5);
    expect(within(table).getByText('조회된 불량 내역이 없습니다.')).toBeInTheDocument();
    // 모집단 · 불량 원천 안내는 뺐다(사용자 2026-10-30).
    expect(screen.queryByText(/목록·요약·추이와 다른 모집단/)).not.toBeInTheDocument();
    expect(screen.queryByText(/현재 담기지 않는 불량 원천/)).not.toBeInTheDocument();
    expect(screen.queryByText(/^기준 /)).not.toBeInTheDocument();
    expect(calls).toHaveLength(1);
    expect(Object.fromEntries(calls[0]?.searchParams ?? [])).toEqual({
      groupBy: 'defectCode',
      sourceCode: 'PQC',
      itemId: '101',
      detectedFrom: expect.stringMatching(
        /^2026-08-01T00:00:00[+-]\d{2}:\d{2}$/,
      ) as unknown as string,
      detectedTo: expect.stringMatching(
        /^2026-08-31T23:59:59[+-]\d{2}:\d{2}$/,
      ) as unknown as string,
    });
  });

  it('검출·발생 공정과 서버 duplicateRisk 사실을 모두 경고한다', async () => {
    const user = userEvent.setup();
    renderWithProviders(<DefectAnalysis filters={filters} />, {
      fetch: createStubFetch([
        route('/quality/inspection-results/defect-rate-trend', () =>
          jsonResponse({ points: [], asOf: '2026-08-31T10:30:00+09:00' }),
        ),
        route('/quality/defect-records/distribution', (request) => {
          const groupBy = new URL(request.url).searchParams.get('groupBy');
          return jsonResponse({
            nodes:
              groupBy === 'defectCode'
                ? [
                    {
                      defectCodeId: 701,
                      label: '합성 불량',
                      recordCount: 1,
                      defectQty: 1,
                      duplicateRisk: true,
                    },
                  ]
                : [],
            groupBy,
            asOf: '2026-08-31T10:31:00+09:00',
          });
        }),
      ]),
    });

    expect(await screen.findByText('공정별 분포는 중복 계상될 수 있습니다.')).toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: '분포 묶음 기준' }));
    await user.click(screen.getByRole('option', { name: '검출 공정' }));
    expect(await screen.findByText('조회된 불량 내역이 없습니다.')).toBeInTheDocument();
    expect(screen.getByText('공정별 분포는 중복 계상될 수 있습니다.')).toBeInTheDocument();
  });

  it('날짜 채우기 — 기간이 길거나 일 단위가 아니면 받은 그대로', () => {
    const point = { bucket: '2026-08-02', inspectedQty: 1, rejectedQty: 0, defectRate: 5 };
    expect(fillTrendDays([point], '2026-08-01', '2026-08-03')).toEqual([
      { label: '08-01', value: 0 },
      { label: '08-02', value: 5 },
      { label: '08-03', value: 0 },
    ]);
    expect(fillTrendDays([point], '2026-01-01', '2026-12-31')).toEqual([
      { label: '2026-08-02', value: 5 },
    ]);
    expect(fillTrendDays([{ ...point, bucket: '2026-W31' }], '2026-08-01', '2026-08-03')).toEqual([
      { label: '2026-W31', value: 5 },
    ]);
  });
});
