import type { LineSchedulePlan } from '@omf-mes/api-client';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';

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
    name: 'CASE LOWER',
    quantity: 600,
    unit: 'EA',
    selected: false,
    schedule: schedule({ setupMinutes: 120 }),
    setup: [
      { kind: 'mold', seconds: 3600 },
      { kind: 'purge', seconds: 3600 },
    ],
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
    setup: [{ kind: 'setup', seconds: 5400 }],
  },
  {
    key: 'c',
    planId: null,
    code: 'AD-3',
    quantity: 10,
    unit: 'EA',
    selected: false,
    schedule: undefined,
    setup: [],
  },
];

beforeEach(() => window.localStorage.clear());

const Panel = (patch: Partial<Parameters<typeof PlanSequence>[0]>) => (
  <PlanSequence
    where="사출 28호기, 12.29 DAY 06:00~18:00"
    date="2026-12-29"
    shift={undefined}
    breaks={[]}
    entries={entries}
    failed={false}
    moving={false}
    unsaved={false}
    error={null}
    parts={{
      plans: [],
      calculatedAt: null,
      failed: false,
      onRetry: () => {},
      splitBlocked: false,
      unsaved: false,
      onSplit: () => {},
    }}
    onMove={() => {}}
    onRetry={() => {}}
    {...patch}
  />
);

const show = (patch: Partial<Parameters<typeof PlanSequence>[0]> = {}) => {
  const onMove = vi.fn();
  render(<Panel onMove={onMove} {...patch} />);
  return onMove;
};

it('저장한 계획의 예상 시각과 경고를 보이고, 순서를 앞뒤로 옮긴다', async () => {
  const onMove = show();
  const [, first, second, draft] = screen.getAllByRole('row');
  expect(first).toHaveTextContent('CASE LOWER');
  expect(first).toHaveTextContent('대기');
  expect(first).toHaveTextContent('계획06:00 ~ 09:20예상06:50 ~ 10:10');
  expect(first).toHaveTextContent('50분 지연');
  expect(second).toHaveTextContent('예상06:50 ~ 12.30 01:00');
  expect(second).toHaveTextContent('50분 지연, 교대 종료 초과');
  expect(second).toHaveAttribute('aria-current', 'true');
  expect(screen.getByRole('columnheader', { name: '생산량(EA)' })).toBeVisible();
  expect(within(draft!).queryAllByRole('button')).toHaveLength(0);
  expect(screen.getByRole('button', { name: '1번 AD-1 순서 앞으로' })).toBeDisabled();
  expect(screen.getByRole('button', { name: '2번 AD-2 순서 뒤로' })).toBeDisabled();
  await userEvent.click(screen.getByRole('button', { name: '2번 AD-2 순서 앞으로' }));
  expect(onMove).toHaveBeenCalledWith(2, -1);
});

it('준비 시간을 금형 교체, 퍼징, 휴식으로 나누고 직접 입력한 시간은 나누지 않는다', () => {
  const at = (time: string) => Date.parse(`2026-12-29T${time}:00Z`) / 1000;
  show({ breaks: [{ from: at('08:00'), to: at('08:30') }] });
  const headers = screen.getAllByRole('columnheader').map((cell) => cell.textContent);
  expect(headers.slice(4, 7)).toEqual(['금형 교체', '퍼징', '휴식']);
  const cellsOf = (row: HTMLElement) =>
    within(row)
      .getAllByRole('cell')
      .map((cell) => cell.textContent);
  const [, first, second, draft] = screen.getAllByRole('row');
  expect(cellsOf(first!).slice(4, 7)).toEqual(['60분', '60분', '30분']);
  expect(cellsOf(second!).slice(4, 6)).toEqual(['직접 입력 90분', '30분']);
  expect(cellsOf(draft!).slice(4, 7)).toEqual(['', '', '']);
});

it('저장하지 않은 변경이 있으면 순서를 옮길 수 없다', () => {
  show({ unsaved: true });
  for (const button of screen.getAllByRole('button', { name: /순서/ })) {
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('title', '계획을 저장하면 순서를 변경할 수 있습니다.');
  }
});

it('다른 날 끝난 계획은 날짜를 한 번만 붙이고 지연으로 알리지 않는다', () => {
  show({
    entries: [
      {
        ...entries[0]!,
        schedule: schedule({
          progressCode: 'FINISHED',
          expectedStartAt: '2026-12-28T09:08:00+07:00',
          expectedEndAt: '2026-12-28T09:14:00+07:00',
        }),
      },
      entries[1]!,
    ],
  });
  const [, row] = screen.getAllByRole('row');
  expect(row).toHaveTextContent('완료');
  expect(row).toHaveTextContent('실제12.28 09:08 ~ 09:14');
  expect(row).toHaveTextContent('12.28 완료');
  expect(row).not.toHaveTextContent('지연');
});

it('접으면 표를 숨기고 경고는 품목 코드와 함께 제목 줄에 남긴다', async () => {
  show();
  await userEvent.click(screen.getByRole('button', { name: '접기' }));
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
  expect(screen.getByText('AD-1 50분 지연, AD-2 50분 지연, 교대 종료 초과')).toBeVisible();
  expect(screen.getByRole('button', { name: '펼치기' })).toHaveAttribute('aria-expanded', 'false');
});

it('계획이 한 건이면 표 대신 한 줄로 요약하고, 펼친 상태는 여러 건일 때와 따로 기억한다', async () => {
  const only = [entries[1]!];
  const { unmount } = render(<Panel entries={only} />);
  const panel = screen.getByRole('region', { name: '생산 순서' });
  expect(within(panel).queryByRole('table')).not.toBeInTheDocument();
  expect(panel).toHaveTextContent('대기');
  expect(panel).toHaveTextContent('예상 06:50 ~ 12.30 01:00');
  expect(panel).toHaveTextContent('50분 지연, 교대 종료 초과');
  expect(panel).not.toHaveTextContent('1건');
  await userEvent.click(screen.getByRole('button', { name: '펼치기' }));
  expect(within(panel).getByRole('table')).toBeVisible();
  unmount();
  render(<Panel entries={entries} />);
  await userEvent.click(screen.getByRole('button', { name: '접기' }));
  cleanup();
  render(<Panel entries={only} />);
  expect(screen.getByRole('table')).toBeVisible();
});
