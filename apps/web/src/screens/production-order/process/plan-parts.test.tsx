import type { PartRequirement, PartRequirementPlan } from '@omf-mes/api-client';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';

import { planChipsOf } from './part-requirements';
import type { PlanPartsData } from './plan-parts';
import { PlanSequence, type SequenceEntry } from './plan-sequence';

const part = (patch: Partial<PartRequirement> = {}): PartRequirement => ({
  itemId: 10,
  itemCode: 'PART-1',
  itemName: '부품',
  uomCode: 'EA',
  lotSize: 320,
  requiredQty: 960,
  stockQty: 0,
  shortageQty: 960,
  neededAt: '2026-12-30T08:00:00+07:00',
  earliestStartAt: null,
  latestStarts: [
    { lineCount: 1, startAt: '2026-12-29T14:00:00+07:00' },
    { lineCount: 2, startAt: '2026-12-30T02:00:00+07:00' },
  ],
  unknownReasonCode: null,
  supplies: [],
  ...patch,
});

const plan = (patch: Partial<PartRequirementPlan> = {}): PartRequirementPlan => ({
  productionPlanId: 1,
  planNo: 'PP-1',
  productionLineId: 7,
  itemId: 1,
  remainingQty: 960,
  expectedStartAt: '2026-12-30T08:00:00+07:00',
  expectedEndAt: '2026-12-30T14:00:00+07:00',
  statusCode: 'SHORT',
  earliestStartAt: null,
  waitMinutes: 0,
  swapPlanIds: [2],
  parts: [part()],
  ...patch,
});

const ready = plan({
  productionPlanId: 2,
  statusCode: 'READY',
  swapPlanIds: [],
  parts: [
    part({
      itemId: 11,
      itemCode: 'PART-2',
      stockQty: 960,
      shortageQty: 0,
      neededAt: null,
      latestStarts: [],
    }),
  ],
});

const entry = (planId: number, code: string): SequenceEntry => ({
  key: code,
  planId,
  code,
  quantity: 960,
  unit: 'EA',
  selected: planId === 1,
  schedule: undefined,
  setup: [],
});

const show = (patch: Partial<PlanPartsData> = {}) => {
  const onSplit = vi.fn();
  render(
    <PlanSequence
      where="조립 1라인"
      date="2026-12-30"
      shift={undefined}
      breaks={[]}
      entries={[entry(1, 'FG-1'), entry(2, 'FG-2')]}
      failed={false}
      moving={false}
      unsaved={false}
      error={null}
      onMove={() => {}}
      onRetry={() => {}}
      parts={{
        plans: [plan(), ready],
        calculatedAt: '2026-12-29T15:00:00+07:00',
        failed: false,
        onRetry: () => {},
        splitBlocked: false,
        unsaved: false,
        onSplit,
        ...patch,
      }}
    />,
  );
  return onSplit;
};

beforeEach(() => window.localStorage.clear());

it('부족한 부품과 지난 기한을 보이고, 부족한 부품만 나눌 수 있다', async () => {
  const onSplit = show();
  const tab = screen.getByRole('tab', { name: /사출 부품/ });
  expect(tab).toHaveTextContent('1');
  await userEvent.click(tab);
  const [, , short, enough] = screen.getAllByRole('row');
  expect(short).toHaveTextContent('FG-1');
  expect(short).toHaveTextContent('부품 부족');
  expect(short).toHaveTextContent('12.29 14:00 지남');
  expect(within(short!).getByText('12.30 02:00')).toBeVisible();
  expect(enough).toHaveTextContent('부품 준비됨');
  expect(within(enough!).queryByRole('button')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'PART-1 사출 계획 나누기' }));
  expect(onSplit).toHaveBeenCalledWith({ plan: plan(), part: part() });
});

it('시각을 계산할 수 없는 부품은 까닭을 보이고 나눌 수 없다', async () => {
  show({
    plans: [
      plan({
        statusCode: 'UNKNOWN',
        parts: [part({ unknownReasonCode: 'LOT_SIZE_MISSING', lotSize: null, latestStarts: [] })],
      }),
    ],
  });
  await userEvent.click(screen.getByRole('tab', { name: /사출 부품/ }));
  expect(screen.getByText('LOT 크기 없음')).toBeVisible();
  expect(screen.queryByRole('button', { name: /사출 계획 나누기/ })).toBeNull();
});

it('저장하지 않은 계획이 있으면 나눌 수 없다', async () => {
  show({ unsaved: true });
  await userEvent.click(screen.getByRole('tab', { name: /사출 부품/ }));
  const split = screen.getByRole('button', { name: /사출 계획 나누기/ });
  expect(split).toBeDisabled();
  expect(split).toHaveAccessibleDescription('계획을 저장하면 나눌 수 있습니다.');
});

it('사출 부품이 없는 라인에는 탭이 없다', () => {
  show({ plans: [] });
  expect(screen.queryByRole('tab')).toBeNull();
});

it('부품이 늦은 계획의 대기 시간과 먼저 만들 수 있는 계획을 알린다', () => {
  const late = plan({ statusCode: 'LATE', waitMinutes: 120, parts: [part({ shortageQty: 0 })] });
  expect(planChipsOf(1, [late, ready]).map((chip) => chip.text)).toEqual(['부품 2시간 늦음']);
  expect(planChipsOf(2, [late, ready]).map((chip) => chip.text)).toEqual([
    '부품 준비됨',
    '먼저 생산 가능',
  ]);
  expect(planChipsOf(9, [late, ready])).toEqual([]);
});
