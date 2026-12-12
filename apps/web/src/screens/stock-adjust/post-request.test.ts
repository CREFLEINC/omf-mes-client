import { messages } from '@omf-mes/i18n';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  POST_FORM_FIELDS,
  isBusinessDateApart,
  seedPostDraft,
  toPostRequest,
  validatePostDraft,
  type PostDraft,
} from './post-request';

const t = messages.stockAdjust;

const NOW = new Date('2026-08-18T14:05:09+09:00');

const draft = (overrides: Partial<PostDraft> = {}): PostDraft => ({
  businessDate: '2026-08-18',
  occurredAtLocal: '2026-08-18T14:05',
  ...overrides,
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('seedPostDraft', () => {
  const originalTz = process.env.TZ;

  beforeAll(() => {
    process.env.TZ = 'Asia/Seoul';
  });

  afterAll(() => {
    if (originalTz === undefined) delete process.env.TZ;
    else process.env.TZ = originalTz;
  });

  it('영업일과 발생 일시를 제출 순간의 공장 시각으로 채운다 — 한국 14:05 는 공장 12:05', () => {
    expect(seedPostDraft(NOW)).toEqual({
      businessDate: '2026-08-18',
      occurredAtLocal: '2026-08-18T12:05',
    });
  });

  it('한국 자정 직후는 공장의 전날이다', () => {
    expect(seedPostDraft(new Date('2026-08-19T00:30:00+09:00'))).toEqual({
      businessDate: '2026-08-18',
      occurredAtLocal: '2026-08-18T22:30',
    });
  });

  it('한 자리 수에 0을 채운다', () => {
    expect(seedPostDraft(new Date('2026-09-05T09:08:00+09:00'))).toEqual({
      businessDate: '2026-09-05',
      occurredAtLocal: '2026-09-05T07:08',
    });
  });
});

describe('validatePostDraft', () => {
  it('둘 다 갖추면 오류가 없다', () => {
    expect(validatePostDraft(draft())).toEqual({});
  });

  it('영업일이 비면 그 칸에 오류가 붙는다', () => {
    expect(validatePostDraft(draft({ businessDate: '' }))).toEqual({
      businessDate: t.errors.businessDateRequired,
    });
  });

  it('발생 일시가 비면 그 칸에 오류가 붙는다', () => {
    expect(validatePostDraft(draft({ occurredAtLocal: '' }))).toEqual({
      occurredAt: t.errors.occurredAtRequired,
    });
  });

  it('둘 다 비면 오류도 둘이다 — 하나만 말하면 고친 뒤에 또 막힌다', () => {
    expect(validatePostDraft({ businessDate: '', occurredAtLocal: '' })).toEqual({
      businessDate: t.errors.businessDateRequired,
      occurredAt: t.errors.occurredAtRequired,
    });
  });

  it.each(['2026-8-18', '18/08/2026', '2026-08-18T00:00', '어제'])(
    '영업일이 날짜 형식(%o)이 아니면 오류가 붙는다',
    (raw) => {
      expect(validatePostDraft(draft({ businessDate: raw }))).toEqual({
        businessDate: t.errors.businessDateFormat,
      });
    },
  );

  it.each(['2026-08-18', '2026-08-18 14:05', '14:05', '2026-08-18T14'])(
    '발생 일시가 일시 형식(%o)이 아니면 오류가 붙는다',
    (raw) => {
      expect(validatePostDraft(draft({ occurredAtLocal: raw }))).toEqual({
        occurredAt: t.errors.occurredAtFormat,
      });
    },
  );

  it('초까지 온 발생 일시는 정상이다', () => {
    expect(validatePostDraft(draft({ occurredAtLocal: '2026-08-18T14:05:09' }))).toEqual({});
  });
});

describe('toPostRequest', () => {
  it('본문 키가 영업일과 발생 시각 둘뿐이다', () => {
    const body = toPostRequest(draft());

    expect(body).not.toBeNull();
    expect(Object.keys(body ?? {}).sort()).toEqual(['businessDate', 'occurredAt']);
  });

  it('영업일이 친 값 그대로 실린다', () => {
    expect(toPostRequest(draft({ businessDate: '2026-08-17' }))?.businessDate).toBe('2026-08-17');
  });

  it('발생 시각에 초와 offset이 붙는다', () => {
    const occurredAt = toPostRequest(draft({ occurredAtLocal: '2026-08-18T14:05' }))?.occurredAt;

    expect(occurredAt).toBe('2026-08-18T14:05:00+07:00');
  });

  it('브라우저가 한국(+09:00)이어도 11:53 은 `+07:00` 으로 나간다', () => {
    const originalTz = process.env.TZ;
    process.env.TZ = 'Asia/Seoul';
    try {
      expect(new Date('2026-11-27T00:00:00Z').getTimezoneOffset()).toBe(-540);
      expect(
        toPostRequest(draft({ businessDate: '2026-11-27', occurredAtLocal: '2026-11-27T11:53' }))
          ?.occurredAt,
      ).toBe('2026-11-27T11:53:00+07:00');
    } finally {
      if (originalTz === undefined) delete process.env.TZ;
      else process.env.TZ = originalTz;
    }
  });

  it.each([300, -330, 0])('브라우저 offset(%i분)과 무관하게 `+07:00` 이다', (minutes) => {
    vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(minutes);

    expect(toPostRequest(draft())?.occurredAt).toBe('2026-08-18T14:05:00+07:00');
  });

  it('초까지 친 발생 시각은 그 초를 그대로 둔다', () => {
    expect(toPostRequest(draft({ occurredAtLocal: '2026-08-18T14:05:09' }))?.occurredAt).toBe(
      '2026-08-18T14:05:09+07:00',
    );
  });

  it('영업일이 발생 시각의 날짜와 달라도 그대로 싣는다', () => {
    const body = toPostRequest(
      draft({ businessDate: '2026-08-17', occurredAtLocal: '2026-08-18T00:30' }),
    );

    expect(body?.businessDate).toBe('2026-08-17');
    expect(body?.occurredAt.startsWith('2026-08-18T00:30')).toBe(true);
  });

  it.each([
    draft({ businessDate: '' }),
    draft({ occurredAtLocal: '' }),
    draft({ businessDate: '어제' }),
    draft({ occurredAtLocal: '14:05' }),
  ])('갖춰지지 않은 초안(%o)으로는 본문을 만들지 않는다', (invalid) => {
    expect(toPostRequest(invalid)).toBeNull();
  });
});

describe('isBusinessDateApart', () => {
  it('같은 날이면 거짓이다', () => {
    expect(isBusinessDateApart(draft())).toBe(false);
  });

  it('다른 날이면 참이다', () => {
    expect(
      isBusinessDateApart(
        draft({ businessDate: '2026-08-17', occurredAtLocal: '2026-08-18T00:30' }),
      ),
    ).toBe(true);
  });

  it.each([draft({ businessDate: '' }), draft({ occurredAtLocal: '' })])(
    '빈 칸이 있으면 거짓이다(%o)',
    (partial) => {
      expect(isBusinessDateApart(partial)).toBe(false);
    },
  );
});

describe('POST_FORM_FIELDS', () => {
  it('두 칸의 이름이 본문 키와 같다', () => {
    expect([...POST_FORM_FIELDS].sort()).toEqual(['businessDate', 'occurredAt']);
  });
});
