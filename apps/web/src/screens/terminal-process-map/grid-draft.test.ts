import { describe, expect, it } from 'vitest';

import { ALL_CLOSED, bundleOf, FLAG_KEYS } from './flags';
import { toProcessRowView } from './types';
import {
  addProcess,
  hasNoFlag,
  hasProcess,
  isDirty,
  isRowOpen,
  removeProcess,
  setBundle,
  setRow,
  splitRowErrors,
  toggleFlag,
  toReplaceBody,
  type GridDraft,
} from './grid-draft';
import type { ProcessRowView } from './types';

const row = (processId: number, patch: Partial<ProcessRowView> = {}): ProcessRowView => ({
  processId,
  processName: `공정 ${String(processId)}`,
  ...ALL_CLOSED,
  ...patch,
});

describe('addProcess', () => {
  it('1단계(omf-all-around#402) — 새 줄은 모든 기능을 켠 채로 선다', () => {
    const [added] = addProcess([], 7, '사출');

    expect(added).toBeDefined();
    expect(FLAG_KEYS.filter((key) => added?.[key] === true)).toEqual([...FLAG_KEYS]);
  });

  it('이미 있는 공정은 두 줄로 두지 않는다', () => {
    const draft = [row(7)];

    expect(addProcess(draft, 7, '사출')).toBe(draft);
  });

  it('공정 이름을 함께 담는다 — 표가 번호만 보이면 고를 수 없다', () => {
    expect(addProcess([], 7, '사출')[0]?.processName).toBe('사출');
  });
});

describe('hasProcess · removeProcess', () => {
  it('있는 것과 없는 것을 가린다', () => {
    expect(hasProcess([row(7)], 7)).toBe(true);
    expect(hasProcess([row(7)], 8)).toBe(false);
  });

  it('뺀 줄만 사라진다', () => {
    expect(removeProcess([row(7), row(8)], 7).map((item) => item.processId)).toEqual([8]);
  });
});

describe('toggleFlag · setRow', () => {
  it('한 칸만 뒤집는다 — 옆 칸을 건드리지 않는다', () => {
    const next = toggleFlag([row(7)], 7, 'canStartWork');

    expect(next[0]?.canStartWork).toBe(true);
    expect(next[0]?.canCompleteWork).toBe(false);
  });

  it('다른 공정의 같은 칸은 그대로 둔다', () => {
    const next = toggleFlag([row(7), row(8)], 7, 'canStartWork');

    expect(next[1]?.canStartWork).toBe(false);
  });

  it('줄을 통째로 열고 닫는다', () => {
    const opened = setRow([row(7)], 7, true);
    const first = opened[0];

    expect(first).toBeDefined();
    expect(FLAG_KEYS.every((key) => first?.[key] === true)).toBe(true);
    expect(isRowOpen(first as ProcessRowView)).toBe(true);
    expect(isRowOpen(setRow(opened, 7, false)[0] as ProcessRowView)).toBe(false);
  });

  it('한 칸이라도 닫혀 있으면 「모두 열림」이 아니다', () => {
    const almost = setRow([row(7)], 7, true);
    const partial = toggleFlag(almost, 7, 'canPrintLabel');

    expect(isRowOpen(partial[0] as ProcessRowView)).toBe(false);
  });
});

describe('isDirty', () => {
  const original: GridDraft = [row(7, { canStartWork: true }), row(8)];

  it('그대로면 저장할 것이 없다', () => {
    expect(isDirty([row(7, { canStartWork: true }), row(8)], original)).toBe(false);
  });

  it('⭐ 줄 순서만 다른 것은 바뀐 것이 아니다', () => {
    expect(isDirty([row(8), row(7, { canStartWork: true })], original)).toBe(false);
  });

  it('칸 하나가 달라지면 바뀐 것이다', () => {
    expect(isDirty([row(7), row(8)], original)).toBe(true);
  });

  it('줄을 빼면 바뀐 것이다 — 뺀 줄은 저장할 때 지워진다', () => {
    expect(isDirty([row(7, { canStartWork: true })], original)).toBe(true);
  });

  it('같은 수의 다른 공정으로 바꿔치면 바뀐 것이다', () => {
    expect(isDirty([row(7, { canStartWork: true }), row(9)], original)).toBe(true);
  });
});

describe('toReplaceBody', () => {
  it('⭐ 표에 있는 줄만 담는다 — 담기지 않은 공정은 지워진다', () => {
    const body = toReplaceBody([row(7), row(8)]);

    expect(body.items.map((item) => item.processId)).toEqual([7, 8]);
  });

  it('⭐ 빈 표도 보낼 수 있는 값이다 — 창고 전용 단말은 0건이 정상이다', () => {
    expect(toReplaceBody([]).items).toEqual([]);
  });

  it('모든 칸을 싣는다 — 빠진 칸은 서버가 기본값으로 읽는다', () => {
    const line = toReplaceBody([row(7, { canPrintLabel: true })]).items[0];

    expect(line).toBeDefined();
    for (const key of FLAG_KEYS) expect(line?.[key]).toBe(key === 'canPrintLabel');
  });

  it('⛔ 공정 이름을 싣지 않는다 — 마스터가 가진 값이다', () => {
    expect('processName' in (toReplaceBody([row(7)]).items[0] ?? {})).toBe(false);
  });

  it('⛔ 승인 플래그를 만들지 않는다 — 계약에 없다', () => {
    expect('canApprove' in (toReplaceBody([row(7)]).items[0] ?? {})).toBe(false);
  });
});

describe('기능 없는 줄과 서버의 줄 오류', () => {
  it('여덟 칸이 모두 꺼진 줄만 기능 없음이다', () => {
    expect(hasNoFlag(row(1))).toBe(true);
    expect(hasNoFlag(row(1, { canReturnMaterial: true }))).toBe(false);
    expect(hasNoFlag(row(1, { canCloseWorkOrder: true }))).toBe(true);
  });

  it('items[i] 는 보낸 순서로 공정을 찾고, 나머지는 띠로 남긴다', () => {
    const split = splitRowErrors(
      {
        kind: 'validation',
        status: 400,
        errors: [
          { scope: 'field', field: 'items[1]', code: 'INVALID', message: '둘째 줄' },
          { scope: 'field', field: 'items[0].processId', code: 'DUPLICATE', message: '중복' },
          { scope: 'field', field: 'items[9]', code: 'INVALID', message: '모르는 줄' },
        ],
      },
      [31, 32],
    );

    expect([...split.rows]).toEqual([[32, '둘째 줄']]);
    expect(split.rest).toEqual({
      kind: 'validation',
      status: 400,
      errors: [
        { scope: 'field', field: 'items[0].processId', code: 'DUPLICATE', message: '중복' },
        { scope: 'field', field: 'items[9]', code: 'INVALID', message: '모르는 줄' },
      ],
    });
    expect(splitRowErrors(null, [31]).rest).toBeNull();
  });
});

describe('toProcessRowView', () => {
  it('응답에 없는 칸은 닫힘으로, 기본이 열림인 작업지시 마감만 열림으로 읽는다', () => {
    const view = toProcessRowView({ processId: 7, processName: '사출' } as never);

    expect(view.canCloseWorkOrder).toBe(true);
    expect(view.canStartWork).toBe(false);
  });

  it('서버가 끈 작업지시 마감은 꺼진 채로 읽는다', () => {
    expect(
      toProcessRowView({ processId: 7, processName: '사출', canCloseWorkOrder: false } as never)
        .canCloseWorkOrder,
    ).toBe(false);
  });
});

describe('setBundle · bundleOf', () => {
  it('시작·투입은 작업 시작 · 자재 투입 · 투입 취소만 켠다', () => {
    const [next] = setBundle([row(7, { canInputResult: true })], 7, 'front');

    expect(FLAG_KEYS.filter((key) => next?.[key] === true)).toEqual([
      'canStartWork',
      'canInputMaterial',
      'canCancelInput',
    ]);
    expect(next === undefined ? null : bundleOf(next)).toBe('front');
  });

  it('실적·마감은 작업 시작 · 자재 투입 · 투입 취소만 끈다', () => {
    const [next] = setBundle([row(7)], 7, 'back');

    expect(FLAG_KEYS.filter((key) => next?.[key] === false)).toEqual([
      'canStartWork',
      'canInputMaterial',
      'canCancelInput',
    ]);
    expect(next === undefined ? null : bundleOf(next)).toBe('back');
  });

  it('묶음과 맞지 않는 줄은 직접 고르기다', () => {
    expect(bundleOf(row(7, { canStartWork: true }))).toBe('custom');
    expect(bundleOf(row(7))).toBe('custom');
  });
});
