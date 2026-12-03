import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../../test/api-harness';
import { DistributionCalendar, cellKey, type CalendarEntry } from './distribution-calendar';
import type { DistributionCell } from './segmented-distribution-model';

const dates = Array.from(
  { length: 10 },
  (_, index) => `2099-03-${String(index + 1).padStart(2, '0')}`,
);
const lines = [{ lineId: '31', lineName: '라인 1', shifts: [{ shiftId: '41', label: 'DAY' }] }];
const cells = new Map<string, DistributionCell>(
  dates.map((date) => [
    cellKey(date, '31', '41'),
    { date, lineId: '31', shiftId: '41', capacity: 10, holiday: false },
  ]),
);
const entry = (date: string, qty: string): [string, CalendarEntry] => [
  cellKey(date, '31', '41'),
  { key: date, qty, editable: true },
];

describe('자동 분배 미리보기 쪽 넘김', () => {
  it('보이지 않는 다음 주에 분배 수량이 있으면 「다음 주」 화살표를 칠한다(사용자 지시 2026-12-02)', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <DistributionCalendar
        dates={dates}
        lines={lines}
        cells={cells}
        entries={new Map([entry('2099-03-01', '5'), entry('2099-03-09', '3')])}
        unit="EA"
        disabled={false}
        onChange={vi.fn()}
      />,
    );
    const next = screen.getByRole('button', { name: '다음 주' });
    expect(next).toHaveAttribute('data-has-values');
    expect(next).toHaveAccessibleDescription('다음 주에도 분배 수량이 있습니다');
    expect(screen.getByRole('button', { name: '이전 주' })).not.toHaveAttribute('data-has-values');

    await user.click(next);
    expect(screen.getByRole('button', { name: '이전 주' })).toHaveAttribute('data-has-values');
    expect(screen.getByRole('button', { name: '다음 주' })).not.toHaveAttribute('data-has-values');
  });

  it('다음 주가 비어 있으면 화살표는 그대로다', () => {
    renderWithProviders(
      <DistributionCalendar
        dates={dates}
        lines={lines}
        cells={cells}
        entries={new Map([entry('2099-03-01', '5'), entry('2099-03-09', '0')])}
        unit="EA"
        disabled={false}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: '다음 주' })).not.toHaveAttribute('data-has-values');
  });
});
