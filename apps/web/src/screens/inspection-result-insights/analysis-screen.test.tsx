import { cleanup, screen, waitFor } from '@testing-library/react';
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
      route:
        '/quality/defect-analysis?from=2026-08-01&to=2026-08-31&type=PQC&judgment=REJECTED&lot=LOT-1',
      fetch: createStubFetch(analysisRoutes(calls)),
    });

    expect(await screen.findByRole('img', { name: /08-01 10%/ })).toBeInTheDocument();
    expect(await screen.findByText('합성 분포')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: '불량률 추이' })).toBeVisible();
    expect(screen.getByRole('heading', { level: 2, name: '불량 분포' })).toBeVisible();
    // 조회 줄 — 분석이 쓰지 않는 칸은 없다. 목록 · 상세도 없다.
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

  it('조건 없이 열면 기간을 오늘로 채운다', async () => {
    const today = plantToday();
    renderWithProviders(
      <>
        <DefectAnalysisScreen lookups={lookups} />
        <LocationProbe />
      </>,
      { route: '/quality/defect-analysis', fetch: createStubFetch(analysisRoutes([])) },
    );

    await waitFor(() =>
      expect(screen.getByLabelText('현재 주소')).toHaveTextContent(`from=${today}&to=${today}`),
    );
  });

  it.each([
    ['비실재 날짜', '?from=2026-02-30&to=2026-03-31&type=PQC'],
    ['미확정 검사유형', '?from=2026-08-01&to=2026-08-31&type=UNKNOWN'],
  ])('%s 주소는 집계 요청을 보내지 않는다', (_name, search) => {
    const calls: Request[] = [];
    renderWithProviders(<DefectAnalysisScreen lookups={lookups} />, {
      route: `/quality/defect-analysis${search}`,
      fetch: async (request) => (calls.push(request), jsonResponse({})),
    });

    expect(screen.getByText('조회 후 분석 결과가 표시됩니다.')).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it('검사 결과 탭에서 조회하던 기간 · 검사 유형을 이어받는다(판정 · LOT 번호는 빼고)', async () => {
    const calls: URL[] = [];
    renderWithProviders(<InspectionResultInsightsScreen lookups={lookups} />, {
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
      { route: '/quality/defect-analysis', fetch: createStubFetch(analysisRoutes(calls)) },
    );

    await waitFor(() =>
      expect(screen.getByLabelText('현재 주소')).toHaveTextContent(
        '?from=2026-08-01&to=2026-08-31&type=PQC',
      ),
    );
    expect(screen.getByLabelText('현재 주소')).not.toHaveTextContent('judgment=');
    cleanup();

    // 검사 결과 탭으로 돌아오면 그 탭에서 고른 판정까지 그대로다.
    renderWithProviders(
      <>
        <InspectionResultInsightsScreen lookups={lookups} />
        <LocationProbe />
      </>,
      { route: '/quality/inspection-results', fetch: createStubFetch(analysisRoutes(calls)) },
    );
    await waitFor(() =>
      expect(screen.getByLabelText('현재 주소')).toHaveTextContent(
        '?from=2026-08-01&to=2026-08-31&type=PQC&judgment=REJECTED',
      ),
    );
  });
});
