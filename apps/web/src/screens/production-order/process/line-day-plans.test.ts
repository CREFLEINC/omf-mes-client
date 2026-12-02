import { describe, expect, it } from 'vitest';

import {
  lineShiftTakenMessage,
  slotConflicts,
  takenLineShifts,
  type SlotRow,
} from './line-day-plans';

const row = (overrides: Partial<SlotRow> & Pick<SlotRow, 'key'>): SlotRow => ({
  planDate: '2026-12-10',
  plannedLineId: '152',
  plannedShiftId: '37',
  by: 'PD260603000037',
  editable: true,
  ...overrides,
});

describe('한 칸 겹침 안내 — 칸을 차지한 쪽', () => {
  it('다른 ERP W/O 의 계획이면 그 ERP W/O 번호를 적는다', () => {
    const others = takenLineShifts([
      { planDate: '2026-12-10', plannedLineId: '152', plannedShiftId: '37', by: 'PD261130000001' },
    ]);
    const conflicts = slotConflicts([row({ key: 'a', label: '2026-12-10 / 400 EA' })], others);
    expect(conflicts.get('a')).toEqual({ by: 'PD261130000001' });
    expect(lineShiftTakenMessage('2026-12-10', 'adsfasdf', 'NIGHT', conflicts.get('a')!)).toBe(
      '2026-12-10 adsfasdf NIGHT에는 PD261130000001 계획이 이미 있습니다.',
    );
  });

  it('같은 ERP W/O 의 다른 줄이면 자기 번호 대신 그 줄을 적는다(2026-12-02 실서버)', () => {
    const conflicts = slotConflicts(
      [
        row({ key: 'saved', label: 'PP-20261208-0001' }),
        row({ key: 'new', label: '2026-12-10 / 400 EA' }),
      ],
      new Map(),
    );
    expect(conflicts.get('new')).toEqual({ by: 'PD260603000037', plan: 'PP-20261208-0001' });
    expect(conflicts.get('saved')).toEqual({
      by: 'PD260603000037',
      plan: '2026-12-10 / 400 EA',
    });
    expect(lineShiftTakenMessage('2026-12-10', 'adsfasdf', 'NIGHT', conflicts.get('new')!)).toBe(
      '2026-12-10 adsfasdf NIGHT에는 같은 ERP W/O의 다른 계획(PP-20261208-0001)이 이미 있습니다.',
    );
  });

  it('여러 ERP W/O 를 함께 편성할 때 다른 ERP W/O 의 줄과 겹치면 그 ERP W/O 번호를 적는다', () => {
    const conflicts = slotConflicts(
      [row({ key: 'a', by: 'PD-A', label: 'PP-A' }), row({ key: 'b', by: 'PD-B', label: 'PP-B' })],
      new Map(),
    );
    expect(conflicts.get('a')).toEqual({ by: 'PD-B' });
    expect(conflicts.get('b')).toEqual({ by: 'PD-A' });
  });

  it('교대가 빈 옛 계획은 그날 모든 교대와 겹치고, 확정 줄은 자리만 차지한다', () => {
    const conflicts = slotConflicts(
      [
        row({ key: 'old', plannedShiftId: '', editable: false, label: 'PP-OLD' }),
        row({ key: 'new', label: '2026-12-10 / 400 EA' }),
      ],
      new Map(),
    );
    expect(conflicts.has('old')).toBe(false);
    expect(conflicts.get('new')).toEqual({ by: 'PD260603000037', plan: 'PP-OLD' });
  });
});
