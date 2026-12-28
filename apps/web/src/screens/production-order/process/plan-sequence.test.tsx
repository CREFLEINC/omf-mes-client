import type { LineSchedulePlan } from '@omf-mes/api-client';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { PlanSequence, type SequenceEntry } from './plan-sequence';

const schedule = (patch: Partial<LineSchedulePlan>): LineSchedulePlan => ({
  productionPlanId: 1,
  planNo: 'PP-1',
  itemId: 1,
  planDate: '2026-12-29',
  plannedShiftId: 1,
  lineSequenceNo: 1,
  progressCode: 'NOT_STARTED',
  isStale: false,
  remainingQty: 600,
  plannedStartAt: '2026-12-29T06:00:00+07:00',
  plannedEndAt: '2026-12-29T09:20:00+07:00',
  setupMinutes: 0,
  expectedSetupStartAt: null,
  expectedStartAt: '2026-12-29T06:50:00+07:00',
  expectedEndAt: '2026-12-29T10:10:00+07:00',
  delayMinutes: 50,
  exceedsShift: false,
  ...patch,
});

const entries: SequenceEntry[] = [
  {
    key: 'a',
    planId: 1,
    code: 'AD-1',
    quantity: 600,
    unit: 'EA',
    selected: false,
    schedule: schedule({}),
  },
  {
    key: 'b',
    planId: 2,
    code: 'AD-2',
    quantity: 672,
    unit: 'EA',
    selected: true,
    schedule: schedule({
      productionPlanId: 2,
      exceedsShift: true,
      expectedEndAt: '2026-12-30T01:00:00+07:00',
    }),
  },
  {
    key: 'c',
    planId: null,
    code: 'AD-3',
    quantity: 10,
    unit: 'EA',
    selected: false,
    schedule: undefined,
  },
];

const show = (patch: Partial<Parameters<typeof PlanSequence>[0]> = {}) => {
  const onMove = vi.fn();
  render(
    <PlanSequence
      where="12.29 DAY"
      entries={entries}
      pending={false}
      failed={false}
      moving={false}
      unsaved={false}
      error={null}
      onMove={onMove}
      onRetry={() => {}}
      {...patch}
    />,
  );
  return onMove;
};

it('저장한 계획의 예상 시각과 경고를 보이고, 순서를 앞뒤로 옮긴다', async () => {
  const onMove = show();
  const [first, second, draft] = screen.getAllByRole('listitem');
  expect(first).toHaveTextContent('예상 06:50 ~ 10:10');
  expect(first).toHaveTextContent('50분 지연');
  expect(second).toHaveTextContent('예상 06:50 ~ 12.30 01:00');
  expect(second).toHaveTextContent('교대 종료 초과');
  expect(within(draft!).queryAllByRole('button')).toHaveLength(0);
  expect(screen.getByRole('button', { name: '1번 AD-1 순서 앞으로' })).toBeDisabled();
  expect(screen.getByRole('button', { name: '2번 AD-2 순서 뒤로' })).toBeDisabled();
  await userEvent.click(screen.getByRole('button', { name: '2번 AD-2 순서 앞으로' }));
  expect(onMove).toHaveBeenCalledWith(2, -1);
});

it('저장하지 않은 변경이 있으면 순서를 옮길 수 없다', () => {
  show({ unsaved: true });
  expect(screen.getByText('계획을 저장하면 순서를 변경할 수 있습니다.')).toBeVisible();
  for (const button of screen.getAllByRole('button')) expect(button).toBeDisabled();
});
