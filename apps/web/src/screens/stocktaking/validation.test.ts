import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { EMPTY_OPEN_DRAFT, type OpenDraft } from './open-request';
import { CODE_MAX, openBlockReason, OPEN_FIELD_NAMES, validateOpenDraft } from './validation';

const t = messages.stocktaking;

const ready = (overrides: Partial<OpenDraft> = {}): OpenDraft => ({
  countType: 'SAMPLE_COUNT_TYPE_A',
  warehouse: '9101',
  plannedDate: '2026-08-06',
  blindCount: false,
  ...overrides,
});

describe('openBlockReason — 「실사 개시」를 열지 말지', () => {
  it('실사 유형의 값 목록이 없으면 그 사정이 가장 앞이다', () => {
    expect(openBlockReason({ isCountTypeListPending: true, draft: ready() })).toBe(
      t.actionReasons.openCodeListPending,
    );
  });

  it('다 채운 초안이어도 값 목록이 없으면 그 사정을 낸다', () => {
    expect(openBlockReason({ isCountTypeListPending: true, draft: EMPTY_OPEN_DRAFT })).toBe(
      t.actionReasons.openCodeListPending,
    );
  });

  it('값 목록이 차고 세 칸이 다 있으면 열린다', () => {
    expect(openBlockReason({ isCountTypeListPending: false, draft: ready() })).toBeNull();
  });

  it.each<[string, Partial<OpenDraft>, string]>([
    ['실사 유형', { countType: '' }, t.actionReasons.openNeedsCountType],
    ['창고', { warehouse: '' }, t.actionReasons.openNeedsWarehouse],
    ['계획일', { plannedDate: '' }, t.actionReasons.openNeedsPlannedDate],
  ])('%s가 비면 그 칸의 사유를 낸다', (_label, overrides, reason) => {
    expect(openBlockReason({ isCountTypeListPending: false, draft: ready(overrides) })).toBe(
      reason,
    );
  });

  it('공백만 친 실사 유형은 고르지 않은 것으로 본다', () => {
    expect(
      openBlockReason({ isCountTypeListPending: false, draft: ready({ countType: ' \t ' }) }),
    ).toBe(t.actionReasons.openNeedsCountType);
  });

  it('블라인드를 끄고도 열린다', () => {
    expect(
      openBlockReason({ isCountTypeListPending: false, draft: ready({ blindCount: false }) }),
    ).toBeNull();
  });
});

describe('validateOpenDraft — 인라인 오류', () => {
  it('제대로 채운 초안에는 오류가 없다', () => {
    expect(validateOpenDraft(ready())).toEqual({});
  });

  it.each(['2026-8-6', '20260806', '2026-02-31', '2026-13-01', '어제'])(
    '달력에 없는 계획일 %s를 인라인 오류로 낸다',
    (raw) => {
      expect(validateOpenDraft(ready({ plannedDate: raw }))).toEqual({
        [OPEN_FIELD_NAMES.plannedDate]: t.errors.plannedDateInvalid,
      });
    },
  );

  it('윤년 2월 29일은 오류가 아니다', () => {
    expect(validateOpenDraft(ready({ plannedDate: '2028-02-29' }))).toEqual({});
  });

  it('빈 계획일은 형식 오류로 내지 않는다', () => {
    expect(validateOpenDraft(ready({ plannedDate: '' }))).toEqual({});
  });

  it(`실사 유형이 ${String(CODE_MAX)}자를 넘으면 인라인 오류다`, () => {
    expect(validateOpenDraft(ready({ countType: 'A'.repeat(CODE_MAX + 1) }))).toEqual({
      [OPEN_FIELD_NAMES.countType]: t.errors.codeTooLong(CODE_MAX),
    });
  });

  it(`실사 유형이 딱 ${String(CODE_MAX)}자면 오류가 아니다`, () => {
    expect(validateOpenDraft(ready({ countType: 'A'.repeat(CODE_MAX) }))).toEqual({});
  });

  it('앞뒤 공백을 뗀 뒤의 길이로 잰다', () => {
    expect(validateOpenDraft(ready({ countType: `  ${'A'.repeat(CODE_MAX)}  ` }))).toEqual({});
  });

  it('길이와 형식이 함께 틀리면 둘 다 낸다', () => {
    expect(
      validateOpenDraft(ready({ countType: 'A'.repeat(CODE_MAX + 1), plannedDate: '2026-02-31' })),
    ).toEqual({
      [OPEN_FIELD_NAMES.countType]: t.errors.codeTooLong(CODE_MAX),
      [OPEN_FIELD_NAMES.plannedDate]: t.errors.plannedDateInvalid,
    });
  });
});
