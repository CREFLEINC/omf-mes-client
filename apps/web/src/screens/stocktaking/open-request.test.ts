import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  EMPTY_OPEN_DRAFT,
  hasAnyOpenDraftValue,
  toCountCreate,
  type OpenDraft,
} from './open-request';

const draft = (overrides: Partial<OpenDraft> = {}): OpenDraft => ({
  countType: 'SAMPLE_COUNT_TYPE_A',
  warehouse: '9101',
  plannedDate: '2026-08-06',
  blindCount: false,
  ...overrides,
});

afterEach(() => {
  vi.useRealTimers();
});

describe('toCountCreate — 개시 요청 본문', () => {
  it('계약이 요구하는 넷을 싣고 그 밖의 키를 만들지 않는다', () => {
    expect(toCountCreate(draft())).toEqual({
      countTypeCode: 'SAMPLE_COUNT_TYPE_A',
      warehouseId: 9101,
      plannedDate: '2026-08-06',
      blindCount: false,
    });
  });

  it('블라인드를 끄고 보내도 키가 빠지지 않는다', () => {
    const body = toCountCreate(draft({ blindCount: false }));

    expect(Object.keys(body)).toContain('blindCount');
    expect(body.blindCount).toBe(false);
  });

  it('블라인드를 켜면 참으로 싣는다', () => {
    expect(toCountCreate(draft({ blindCount: true })).blindCount).toBe(true);
  });

  it('창고를 정수로 옮긴다', () => {
    expect(toCountCreate(draft({ warehouse: '9102' })).warehouseId).toBe(9102);
  });

  it('실사 유형의 앞뒤 공백을 떼고 싣는다', () => {
    expect(toCountCreate(draft({ countType: '  SAMPLE_COUNT_TYPE_A  ' })).countTypeCode).toBe(
      'SAMPLE_COUNT_TYPE_A',
    );
  });

  it('자정 직전과 직후에 같은 본문을 만든다', () => {
    vi.useFakeTimers();

    vi.setSystemTime(new Date('2026-08-06T23:59:59+09:00'));
    const before = toCountCreate(draft({ plannedDate: '2026-08-10' }));

    vi.setSystemTime(new Date('2026-08-07T00:00:01+09:00'));
    const after = toCountCreate(draft({ plannedDate: '2026-08-10' }));

    expect(before).toEqual(after);
    expect(before.plannedDate).toBe('2026-08-10');
  });
});

describe('hasAnyOpenDraftValue — 버릴 것이 있는가', () => {
  it('빈 초안에는 버릴 것이 없다', () => {
    expect(hasAnyOpenDraftValue(EMPTY_OPEN_DRAFT)).toBe(false);
  });

  it.each<[string, Partial<OpenDraft>]>([
    ['실사 유형', { countType: 'SAMPLE_COUNT_TYPE_A' }],
    ['창고', { warehouse: '9101' }],
    ['계획일', { plannedDate: '2026-08-06' }],
    ['블라인드', { blindCount: true }],
  ])('%s만 넣어도 버릴 것이 있다', (_label, overrides) => {
    expect(hasAnyOpenDraftValue({ ...EMPTY_OPEN_DRAFT, ...overrides })).toBe(true);
  });

  it('공백만 친 실사 유형은 버릴 것이 아니다', () => {
    expect(hasAnyOpenDraftValue({ ...EMPTY_OPEN_DRAFT, countType: '   ' })).toBe(false);
  });
});
