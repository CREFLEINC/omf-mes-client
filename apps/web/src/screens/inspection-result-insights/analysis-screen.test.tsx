import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useLocation } from 'react-router';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { plantToday } from '../../patterns/plant-time';
import { DefectAnalysisScreen } from './analysis-screen';
import { forgetCarriedConditions } from './conditions';
import type { InspectionLookup } from './lookups';
import { InspectionResultInsightsScreen } from './screen';

const source = (value: string, label: string): InspectionLookup => ({
  entries: [{ value, label, isActive: true }],
  isError: false,
  isLoading: false,
  truncated: false,
  refetch: vi.fn(),
});
const lookups = {
  inspectionType: source('PQC', '공정검사'),
  item: source('101', '합성 품목'),
  process: source('501', '합성 공정'),
  judgment: source('REJECTED', '불합격'),
};
const pathRoute = (path: string, respond: StubRoute['respond']): StubRoute => ({
  match: (request) => new URL(request.url).pathname === path,
  respond,
});
const LocationProbe = () => <output aria-label="현재 주소">{useLocation().search}</output>;

const analysisRoutes = (calls: URL[]): StubRoute[] => {
  const capture = (request: Request): void => void calls.push(new URL(request.url));
  return [
    pathRoute('/quality/inspection-results/summary', (request) => {
      capture(request);
      return jsonResponse({
        inspectionCount: 1,
        inspectedQty: 30,
        acceptedQty: 27,
        rejectedQty: 3,
        heldQty: 0,
        defectRate: 10,
        finalRoundOnly: true,
        asOf: '2026-08-31T09:30:00+09:00',
      });
    }),
    pathRoute('/quality/inspection-results', (request) => {
      capture(request);
      return jsonResponse({ items: [], page: { page: 1, size: 50, total: 0 } });
    }),
    pathRoute('/quality/inspection-results/defect-rate-trend', (request) => {
      capture(request);
      return jsonResponse({
        points: [{ bucket: '2026-08-01', inspectedQty: 30, rejectedQty: 3, defectRate: 10 }],
        asOf: '2026-08-31T09:31:00+09:00',
      });
    }),
    pathRoute('/quality/defect-records/distribution', (request) => {
      capture(request);
      return jsonResponse({
        nodes: [{ defectCodeId: 901, label: '합성 분포', recordCount: 1, defectQty: 2 }],
        groupBy: 'defectCode',
        asOf: '2026-08-31T09:32:00+09:00',
      });
    }),
  ];
};

afterEach(() => forgetCarriedConditions());

describe('불량 분석 탭', () => {
  it('주소의 조건으로 추이 · 분포를 부르고, 판정 · LOT 번호 조건은 쓰지 않는다', async () => {
    const calls: URL[] = [];
    renderWithProviders(<DefectAnalysisScreen lookups={lookups} />, {
      withSessionProvider: true,
      session: null,
      route:
        '/quality/defect-analysis?from=2026-08-01&to=2026-08-31&type=PQC&judgment=REJECTED&lot=LOT-1',
      fetch: createStubFetch(analysisRoutes(calls)),
    });

    expect(
      await screen.findByRole('button', { name: '2026-08-01 불량률 10%' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '2026-08-31 검사 없음' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: '합성 분포' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: '불량률 추이' })).toBeVisible();
    expect(screen.getByRole('heading', { level: 2, name: '불량 분포' })).toBeVisible();
    const trendPane = screen.getByRole('region', { name: '불량률 추이' });
    expect(within(trendPane).getByText('검사').nextElementSibling).toHaveTextContent('30');
    expect(within(trendPane).getByText('불합격').nextElementSibling).toHaveTextContent('3');
    expect(screen.getByLabelText('검사 유형')).toHaveTextContent('PQC (공정검사)');
    expect(screen.queryByLabelText('판정')).toBeNull();
    expect(screen.queryByLabelText('LOT 번호')).toBeNull();
    expect(screen.queryByRole('region', { name: '검사 결과 상세' })).toBeNull();

    const trend = calls.find((url) => url.pathname.endsWith('/defect-rate-trend'));
    expect(trend?.searchParams.get('inspectionTypeCode')).toBe('PQC');
    expect(trend?.searchParams.has('overallJudgmentCode')).toBe(false);
    expect(
      calls
        .find((url) => url.pathname === '/quality/defect-records/distribution')
        ?.searchParams.get('sourceCode'),
    ).toBe('PQC');
  });

  it('불량 줄을 고르면 그 불량의 기록을 같은 기간 · 출처 · 품목으로 부르고, 검사 결과로 가는 연결을 둔다', async () => {
    const user = userEvent.setup();
    const calls: URL[] = [];
    renderWithProviders(<DefectAnalysisScreen lookups={lookups} />, {
      withSessionProvider: true,
      session: null,
      route: '/quality/defect-analysis?from=2026-08-01&to=2026-08-31&type=PQC&item=101',
      fetch: createStubFetch([
        ...analysisRoutes(calls).filter(
          (route) =>
            !route.match(new Request('http://test.invalid/quality/defect-records/distribution')),
        ),
        pathRoute('/quality/defect-records/distribution', (request) => {
          calls.push(new URL(request.url));
          return jsonResponse({
            nodes: [
              { defectCodeId: 900, label: '외관', recordCount: 1, defectQty: 2 },
              {
                defectCodeId: 901,
                parentDefectCodeId: 900,
                label: '스크래치',
                recordCount: 1,
                defectQty: 2,
              },
            ],
            groupBy: 'defectCode',
            asOf: '2026-08-31T09:32:00+09:00',
          });
        }),
        pathRoute('/quality/defect-records', (request) => {
          calls.push(new URL(request.url));
          return jsonResponse({
            items: [
              {
                defectRecordId: 1,
                inspectionResultId: 701,
                sourceCode: 'PQC',
                workOrderId: null,
                lotId: 201,
                lotNo: 'SAMPLE-LOT-201',
                itemId: 101,
                itemCode: 'SAMPLE-ITEM-101',
                itemName: '합성 품목',
                defectCodeId: 901,
                defectQty: 2,
                uomId: 301,
                occurrenceProcessId: 501,
                occurrenceProcessName: '합성 사출',
                detectionProcessId: 501,
                detectionProcessName: '합성 사출',
                detectedAt: '2026-08-12T10:22:00+07:00',
              },
            ],
            page: { page: 1, size: 100, total: 1 },
          });
        }),
      ]),
    });

    const list = await screen.findByRole('table', { name: '불량코드 분포' });
    expect(within(list).getAllByRole('row')).toHaveLength(2);
    expect(screen.getByText('불량을 선택해 주세요.')).toBeInTheDocument();

    await user.click(within(list).getByRole('button', { name: '스크래치' }));
    const detail = screen.getByRole('region', { name: '불량 기록' });
    expect(await within(detail).findByText('SAMPLE-LOT-201')).toBeInTheDocument();
    expect(within(detail).getByText('SAMPLE-ITEM-101')).toBeInTheDocument();
    expect(within(detail).getByText('합성 사출')).toBeInTheDocument();
    expect(calls.some((url) => url.pathname.startsWith('/trace/lots'))).toBe(false);
    const records = calls.find((url) => url.pathname === '/quality/defect-records');
    expect(records?.searchParams.get('defectCodeId')).toBe('901');
    expect(records?.searchParams.get('itemId')).toBe('101');
    expect(records?.searchParams.get('sourceCode')).toBe('PQC');
    expect(records?.searchParams.get('detectedFrom')).toMatch(/^2026-08-01T00:00:00/);
    expect(records?.searchParams.get('detectedTo')).toMatch(/^2026-08-31T23:59:59/);
    expect(within(detail).getByRole('link', { name: /검사 결과 보기$/ })).toHaveAttribute(
      'href',
      '/quality/inspection-results?from=2026-08-01&to=2026-08-31&selected=701',
    );
  });

  it('공정으로 묶은 줄을 고르면 분포가 준 공정 번호로 기록을 좁힌다', async () => {
    const user = userEvent.setup();
    const calls: URL[] = [];
    renderWithProviders(<DefectAnalysisScreen lookups={lookups} />, {
      withSessionProvider: true,
      session: null,
      route: '/quality/defect-analysis?from=2026-08-01&to=2026-08-31&type=PQC',
      fetch: createStubFetch([
        ...analysisRoutes(calls).filter(
          (route) =>
            !route.match(new Request('http://test.invalid/quality/defect-records/distribution')),
        ),
        pathRoute('/quality/defect-records/distribution', (request) => {
          const url = new URL(request.url);
          calls.push(url);
          const groupBy = url.searchParams.get('groupBy');
          return jsonResponse({
            nodes:
              groupBy === 'defectCode'
                ? [{ defectCodeId: 901, label: '합성 분포', recordCount: 1, defectQty: 2 }]
                : [
                    {
                      defectCodeId: 901,
                      processId: 777,
                      processName: '합성 조립',
                      label: '합성 조립 · 스크래치',
                      recordCount: 1,
                      defectQty: 2,
                    },
                  ],
            groupBy,
            asOf: '2026-08-31T09:32:00+09:00',
          });
        }),
        pathRoute('/quality/defect-records', (request) => {
          calls.push(new URL(request.url));
          return jsonResponse({ items: [], page: { page: 1, size: 100, total: 0 } });
        }),
      ]),
    });

    await screen.findByRole('button', { name: '합성 분포' });
    await user.click(screen.getByRole('button', { name: '검출 공정' }));
    await user.click(await screen.findByRole('button', { name: '스크래치' }));
    await waitFor(() =>
      expect(calls.some((url) => url.pathname === '/quality/defect-records')).toBe(true),
    );
    const records = calls.find((url) => url.pathname === '/quality/defect-records');
    expect(records?.searchParams.get('defectCodeId')).toBe('901');
    expect(records?.searchParams.get('detectionProcessId')).toBe('777');
    expect(records?.searchParams.has('occurrenceProcessId')).toBe(false);
  });

  it('추이에서 날을 고르면 분포를 그 하루로 다시 부르고, [전체 기간 보기]로 되돌린다', async () => {
    const user = userEvent.setup();
    const calls: URL[] = [];
    renderWithProviders(<DefectAnalysisScreen lookups={lookups} />, {
      withSessionProvider: true,
      session: null,
      route: '/quality/defect-analysis?from=2026-08-01&to=2026-08-31&type=PQC',
      fetch: createStubFetch(analysisRoutes(calls)),
    });
    const distributionFroms = () =>
      calls
        .filter((url) => url.pathname === '/quality/defect-records/distribution')
        .map((url) => url.searchParams.get('detectedFrom')?.slice(0, 10));

    const day = await screen.findByRole('button', { name: '2026-08-01 불량률 10%' });
    await waitFor(() => expect(distributionFroms()).toEqual(['2026-08-01']));
    await user.click(screen.getByRole('button', { name: '2026-08-02 검사 없음' }));
    await waitFor(() => expect(distributionFroms()).toEqual(['2026-08-01', '2026-08-02']));
    const last = calls.filter((url) => url.pathname === '/quality/defect-records/distribution')[1];
    expect(last?.searchParams.get('detectedTo')).toMatch(/^2026-08-02T23:59:59/);
    expect(screen.getByRole('button', { name: '2026-08-02 검사 없음' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(day).toHaveAttribute('aria-pressed', 'false');

    await user.click(screen.getByRole('button', { name: '전체 기간 보기' }));
    expect(screen.queryByRole('button', { name: '전체 기간 보기' })).toBeNull();
    expect(screen.getByRole('button', { name: '2026-08-02 검사 없음' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('공정으로 묶으면 경고 줄 없이 ⓘ 단추를 두고, 누르면 합계 설명이 뜬다', async () => {
    const user = userEvent.setup();
    renderWithProviders(<DefectAnalysisScreen lookups={lookups} />, {
      withSessionProvider: true,
      session: null,
      route: '/quality/defect-analysis?from=2026-08-01&to=2026-08-31&type=PQC',
      fetch: createStubFetch(analysisRoutes([])),
    });

    await screen.findByRole('button', { name: '합성 분포' });
    expect(screen.queryByRole('button', { name: '공정별 합계' })).toBeNull();
    await user.click(screen.getByRole('button', { name: '발생 공정' }));
    const info = await screen.findByRole('button', { name: '공정별 합계' });
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(screen.queryByText(/중복 계상/)).toBeNull();

    await user.click(info);
    expect(screen.getByRole('tooltip')).toHaveTextContent('같은 불량이 공정마다 집계되어');
    await user.click(info);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('수입검사(IQC)는 분포 표 대신 안내를 두고 분포를 부르지 않는다', async () => {
    const calls: URL[] = [];
    renderWithProviders(
      <DefectAnalysisScreen lookups={{ ...lookups, inspectionType: source('IQC', '수입검사') }} />,
      {
        withSessionProvider: true,
        session: null,
        route: '/quality/defect-analysis?from=2026-08-01&to=2026-08-31&type=IQC',
        fetch: createStubFetch(analysisRoutes(calls)),
      },
    );

    expect(await screen.findByText('수입검사는 불량 분포를 제공하지 않습니다.')).toBeVisible();
    await screen.findByRole('button', { name: '2026-08-01 불량률 10%' });
    expect(calls.some((url) => url.pathname === '/quality/defect-records/distribution')).toBe(
      false,
    );
  });

  it('조건 없이 열면 기간을 오늘까지 7일로 채운다', async () => {
    const today = plantToday();
    const weekAgo = new Date(Date.parse(`${today}T00:00:00Z`) - 6 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    renderWithProviders(
      <>
        <DefectAnalysisScreen lookups={lookups} />
        <LocationProbe />
      </>,
      {
        withSessionProvider: true,
        session: null,
        route: '/quality/defect-analysis',
        fetch: createStubFetch(analysisRoutes([])),
      },
    );

    await waitFor(() =>
      expect(screen.getByLabelText('현재 주소')).toHaveTextContent(`from=${weekAgo}&to=${today}`),
    );
  });

  it('검사 결과 탭에서 기간을 고치지 않았으면 이어받지 않고 7일로 연다(검사 유형은 이어받는다)', async () => {
    const today = plantToday();
    const weekAgo = new Date(Date.parse(`${today}T00:00:00Z`) - 6 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const calls: URL[] = [];
    renderWithProviders(<InspectionResultInsightsScreen lookups={lookups} />, {
      withSessionProvider: true,
      session: null,
      route: `/quality/inspection-results?from=${today}&to=${today}&type=PQC`,
      fetch: createStubFetch(analysisRoutes(calls)),
    });
    await waitFor(() =>
      expect(calls.some((url) => url.pathname === '/quality/inspection-results')).toBe(true),
    );
    cleanup();

    renderWithProviders(
      <>
        <DefectAnalysisScreen lookups={lookups} />
        <LocationProbe />
      </>,
      {
        withSessionProvider: true,
        session: null,
        route: '/quality/defect-analysis',
        fetch: createStubFetch(analysisRoutes(calls)),
      },
    );
    await waitFor(() =>
      expect(screen.getByLabelText('현재 주소')).toHaveTextContent(
        `?from=${weekAgo}&to=${today}&type=PQC`,
      ),
    );
    cleanup();

    renderWithProviders(
      <>
        <InspectionResultInsightsScreen lookups={lookups} />
        <LocationProbe />
      </>,
      {
        withSessionProvider: true,
        session: null,
        route: '/quality/inspection-results',
        fetch: createStubFetch(analysisRoutes(calls)),
      },
    );
    await waitFor(() =>
      expect(screen.getByLabelText('현재 주소')).toHaveTextContent(
        `?from=${today}&to=${today}&type=PQC`,
      ),
    );
  });

  it.each([
    ['비실재 날짜', '?from=2026-02-30&to=2026-03-31&type=PQC'],
    ['미확정 검사유형', '?from=2026-08-01&to=2026-08-31&type=UNKNOWN'],
  ])('%s 주소는 집계 요청을 보내지 않는다', (_name, search) => {
    const calls: Request[] = [];
    renderWithProviders(<DefectAnalysisScreen lookups={lookups} />, {
      withSessionProvider: true,
      session: null,
      route: `/quality/defect-analysis${search}`,
      fetch: async (request) => (calls.push(request), jsonResponse({})),
    });

    expect(screen.getByText('조회 후 분석 결과가 표시됩니다.')).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it('검사 결과 탭에서 조회하던 기간 · 검사 유형을 이어받는다(판정 · LOT 번호는 빼고)', async () => {
    const calls: URL[] = [];
    renderWithProviders(<InspectionResultInsightsScreen lookups={lookups} />, {
      withSessionProvider: true,
      session: null,
      route: '/quality/inspection-results?from=2026-08-01&to=2026-08-31&type=PQC&judgment=REJECTED',
      fetch: createStubFetch(analysisRoutes(calls)),
    });
    await waitFor(() =>
      expect(calls.some((url) => url.pathname === '/quality/inspection-results')).toBe(true),
    );
    cleanup();

    renderWithProviders(
      <>
        <DefectAnalysisScreen lookups={lookups} />
        <LocationProbe />
      </>,
      {
        withSessionProvider: true,
        session: null,
        route: '/quality/defect-analysis',
        fetch: createStubFetch(analysisRoutes(calls)),
      },
    );

    await waitFor(() =>
      expect(screen.getByLabelText('현재 주소')).toHaveTextContent(
        '?from=2026-08-01&to=2026-08-31&type=PQC',
      ),
    );
    expect(screen.getByLabelText('현재 주소')).not.toHaveTextContent('judgment=');
    cleanup();

    renderWithProviders(
      <>
        <InspectionResultInsightsScreen lookups={lookups} />
        <LocationProbe />
      </>,
      {
        withSessionProvider: true,
        session: null,
        route: '/quality/inspection-results',
        fetch: createStubFetch(analysisRoutes(calls)),
      },
    );
    await waitFor(() =>
      expect(screen.getByLabelText('현재 주소')).toHaveTextContent(
        '?from=2026-08-01&to=2026-08-31&type=PQC&judgment=REJECTED',
      ),
    );
  });
});
