import { messages } from '@omf-mes/i18n';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { jsonResponse, renderWithProviders } from '../../test/api-harness';
import { headerText } from '../../test/header-text';
import { DEFAULT_PLAN_FILTERS } from './code-options';
import { inspectionPlanFixtures } from './fixtures';
import { autoRequestCellOf, showsAutoRequestColumn, useAutoRequestCells } from './oqc-auto-request';
import { toPageView } from './pagination';
import { PlanListPane } from './plan-list-pane';
import type { ItemNameParts } from './queries';
import type { InspectionPlan } from './types';

vi.mock('../../patterns/item-text');

const t = messages.inspectionStandard.autoRequest;
const PLANT_ID = 8401;
const SETTINGS_PATH = '/quality/item-oqc-settings';

const oqcPlan = (overrides: Partial<InspectionPlan>): InspectionPlan => ({
  ...inspectionPlanFixtures[2]!,
  ...overrides,
});

const PLANS: InspectionPlan[] = [
  inspectionPlanFixtures[0]!,
  oqcPlan({ inspectionPlanId: 3101, inspectionPlanName: '완제품 OQC', itemId: 7001 }),
  oqcPlan({ inspectionPlanId: 3102, inspectionPlanName: '완제품 OQC 둘', itemId: 7002 }),
  oqcPlan({
    inspectionPlanId: 3103,
    inspectionPlanName: '생략 OQC',
    itemId: 7003,
    defaultSkip: true,
  }),
  oqcPlan({ inspectionPlanId: 3104, inspectionPlanName: '반제품 OQC', itemId: 7004 }),
];

const PARTS: Record<number, ItemNameParts> = {
  5001: { name: '자재 품목', code: 'SYN-M-01', typeCode: 'RAW_MATERIAL' },
  7001: { name: '완제품 가', code: 'SYN-F-01', typeCode: 'FINISHED' },
  7002: { name: '완제품 나', code: 'SYN-F-02', typeCode: 'FINISHED' },
  7003: { name: '완제품 다', code: 'SYN-F-03', typeCode: 'FINISHED' },
  7004: { name: '반제품 라', code: 'SYN-S-04', typeCode: 'SEMI_FINISHED' },
};

const partsOf = (itemId: number | null | undefined): ItemNameParts | null =>
  typeof itemId === 'number' ? (PARTS[itemId] ?? null) : null;

const Harness = () => {
  const autoRequestOf = useAutoRequestCells(PLANT_ID, partsOf);
  return (
    <PlanListPane
      plans={PLANS}
      isLoading={false}
      appliedFilters={DEFAULT_PLAN_FILTERS}
      onApplyFilters={vi.fn()}
      pageView={toPageView({ page: 1, size: 50, total: PLANS.length }, PLANS.length)}
      pageMeta={{ page: 1, size: 50, total: PLANS.length }}
      onChangePageSize={vi.fn()}
      onChangePage={vi.fn()}
      selectedPlanId={null}
      onSelect={vi.fn()}
      loadError={null}
      itemPartsOf={partsOf}
      autoRequestOf={autoRequestOf}
    />
  );
};

interface Sent {
  method: string;
  url: URL;
  idempotencyKey: string | null;
  body: unknown;
}

const renderHarness = (put: (body: { itemId: number; enabled: boolean }) => Response) => {
  const sent: Sent[] = [];
  const fetch = async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    const body: unknown = request.method === 'GET' ? null : await request.clone().json();
    sent.push({
      method: request.method,
      url,
      idempotencyKey: request.headers.get('Idempotency-Key'),
      body,
    });
    if (url.pathname !== SETTINGS_PATH) throw new Error(`스텁에 없는 요청입니다: ${request.url}`);
    if (request.method === 'GET') {
      return jsonResponse({
        items: [
          {
            plantId: PLANT_ID,
            itemId: 7002,
            itemCode: 'SYN-F-02',
            itemName: '완제품 나',
            enabled: true,
            updatedAt: '2026-12-21T01:00:00Z',
          },
        ],
      });
    }
    return put(body as { itemId: number; enabled: boolean });
  };
  renderWithProviders(<Harness />, { fetch });
  return { sent, user: userEvent.setup() };
};

const savedResponse = (body: { itemId: number; enabled: boolean }): Response =>
  jsonResponse({
    plantId: PLANT_ID,
    itemId: body.itemId,
    itemCode: PARTS[body.itemId]?.code ?? '',
    itemName: PARTS[body.itemId]?.name ?? '',
    enabled: body.enabled,
    updatedAt: '2026-12-21T02:00:00Z',
  });

describe('autoRequestCellOf', () => {
  it('완제품 품목 전용 OQC 기준만 켜고 끌 수 있다', () => {
    const plan = oqcPlan({ itemId: 7001 });

    expect(autoRequestCellOf(plan, 'FINISHED')).toEqual({ kind: 'toggle', itemId: 7001 });
    expect(autoRequestCellOf(plan, 'SEMI_FINISHED')).toEqual({ kind: 'none' });
    expect(autoRequestCellOf(plan, undefined)).toEqual({ kind: 'none' });
    expect(autoRequestCellOf(oqcPlan({ itemId: null }), 'FINISHED')).toEqual({ kind: 'none' });
    expect(autoRequestCellOf({ ...plan, inspectionTypeCode: 'IQC' }, 'FINISHED')).toEqual({
      kind: 'none',
    });
  });

  it('기본 생략 기준은 켜는 칸 대신 기본 생략으로 보인다', () => {
    expect(autoRequestCellOf(oqcPlan({ itemId: 7003, defaultSkip: true }), 'FINISHED')).toEqual({
      kind: 'defaultSkip',
    });
  });

  it('유형 조건이 전체나 OQC 일 때만 칸을 낸다', () => {
    expect(showsAutoRequestColumn('')).toBe(true);
    expect(showsAutoRequestColumn('OQC')).toBe(true);
    expect(showsAutoRequestColumn('IQC')).toBe(false);
    expect(showsAutoRequestColumn('PQC')).toBe(false);
  });
});

describe('검사 기준 목록 — 자동 의뢰 칸', () => {
  it('지금 공장의 지정을 읽어 완제품 OQC 줄에만 체크 박스를 둔다', async () => {
    const { sent } = renderHarness(savedResponse);

    expect(
      await screen.findByRole('checkbox', { name: t.checkLabel('완제품 나'), checked: true }),
    ).toBeEnabled();
    expect(screen.getByRole('checkbox', { name: t.checkLabel('완제품 가') })).not.toBeChecked();
    expect(screen.queryByRole('checkbox', { name: t.checkLabel('완제품 다') })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: t.checkLabel('반제품 라') })).toBeNull();
    expect(screen.getByText(t.defaultSkip)).toBeInTheDocument();
    expect(
      screen
        .getAllByRole('columnheader')
        .map(headerText)
        .some((text) => text.startsWith(t.column)),
    ).toBe(true);
    expect(sent[0]?.url.searchParams.get('plantId')).toBe(String(PLANT_ID));
  });

  it('체크하면 공장 · 품목 · 켬을 멱등 키와 함께 저장하고 알린다', async () => {
    const { sent, user } = renderHarness(savedResponse);

    await screen.findByRole('checkbox', { name: t.checkLabel('완제품 나'), checked: true });
    await user.click(screen.getByRole('checkbox', { name: t.checkLabel('완제품 가') }));

    expect(await screen.findByText(t.turnedOn('완제품 가'))).toBeInTheDocument();
    const put = sent.find((request) => request.method === 'PUT');
    expect(put?.body).toEqual({ plantId: PLANT_ID, itemId: 7001, enabled: true });
    expect(put?.idempotencyKey).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: t.checkLabel('완제품 가') })).toBeChecked();
  });

  it('저장이 거절되면 서버 이유를 알리고 체크를 되돌린다', async () => {
    const { user } = renderHarness(() =>
      jsonResponse(
        {
          errors: [
            {
              scope: 'field',
              field: 'itemId',
              code: 'INVALID',
              message: '완제품만 지정할 수 있습니다.',
            },
          ],
        },
        { status: 400 },
      ),
    );

    await user.click(
      await screen.findByRole('checkbox', { name: t.checkLabel('완제품 나'), checked: true }),
    );

    expect(await screen.findByText('완제품만 지정할 수 있습니다.')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('checkbox', { name: t.checkLabel('완제품 나') })).toBeChecked();
    });
  });
});
