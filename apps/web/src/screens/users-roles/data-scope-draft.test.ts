import { describe, expect, it } from 'vitest';

import {
  createDataScopeDraft,
  duplicateKeyOf,
  isSameDataScopeDrafts,
  removeDataScopeDraft,
  toDataScopeDrafts,
  toDataScopesPayload,
  upsertDataScopeDraft,
  type DataScopeDraft,
} from './data-scope-draft';
import type { UserDataScope } from './types';

const saved = (
  userDataScopeId: number,
  businessUnitId: number | null,
  plantId: number | null,
): UserDataScope => ({ userDataScopeId, appUserId: 1001, businessUnitId, plantId });

const draftOf = (overrides: Partial<DataScopeDraft> = {}): DataScopeDraft => ({
  draftId: 'new:1',
  businessUnitId: '',
  plantId: '',
  ...overrides,
});

describe('toDataScopeDrafts', () => {
  it('서버가 준 줄을 초안으로 옮긴다', () => {
    expect(toDataScopeDrafts([saved(9001, 2001, 4001)])).toEqual([
      { draftId: 'saved:9001', businessUnitId: '2001', plantId: '4001' },
    ]);
  });

  it('널과 키 부재를 모두 빈 축으로 모은다', () => {
    expect(toDataScopeDrafts([saved(9002, null, 4001)])[0]?.businessUnitId).toBe('');
    expect(
      toDataScopeDrafts([{ userDataScopeId: 9003, appUserId: 1001, plantId: 4001 }])[0]
        ?.businessUnitId,
    ).toBe('');
  });

  it('빈 목록은 빈 초안이다', () => {
    expect(toDataScopeDrafts([])).toEqual([]);
  });
});

describe('createDataScopeDraft', () => {
  it('두 축이 모두 빈 새 줄을 만든다', () => {
    const draft = createDataScopeDraft();

    expect(draft.businessUnitId).toBe('');
    expect(draft.plantId).toBe('');
  });

  it('초안 키가 저장된 줄과 겹치지 않고 부를 때마다 다르다', () => {
    const first = createDataScopeDraft();
    const second = createDataScopeDraft();

    expect(first.draftId).not.toBe(second.draftId);
    expect(first.draftId.startsWith('saved:')).toBe(false);
  });
});

describe('upsertDataScopeDraft', () => {
  it('없는 키는 뒤에 더한다', () => {
    const drafts = [draftOf({ draftId: 'saved:9001', businessUnitId: '2001' })];

    expect(
      upsertDataScopeDraft(drafts, draftOf({ draftId: 'new:2' })).map((d) => d.draftId),
    ).toEqual(['saved:9001', 'new:2']);
  });

  it('있는 키는 자리를 지킨 채 값만 바꾼다', () => {
    const drafts = [
      draftOf({ draftId: 'saved:9001', businessUnitId: '2001' }),
      draftOf({ draftId: 'saved:9002', businessUnitId: '2002' }),
    ];

    const next = upsertDataScopeDraft(
      drafts,
      draftOf({ draftId: 'saved:9001', businessUnitId: '2009' }),
    );

    expect(next.map((d) => d.draftId)).toEqual(['saved:9001', 'saved:9002']);
    expect(next[0]?.businessUnitId).toBe('2009');
  });
});

describe('removeDataScopeDraft', () => {
  it('그 줄만 지운다', () => {
    const drafts = [draftOf({ draftId: 'a' }), draftOf({ draftId: 'b' })];

    expect(removeDataScopeDraft(drafts, 'a').map((d) => d.draftId)).toEqual(['b']);
  });
});

describe('duplicateKeyOf', () => {
  it('빈 축을 0으로 접는다', () => {
    expect(duplicateKeyOf(draftOf({ businessUnitId: '2001' }))).toBe(
      duplicateKeyOf(draftOf({ draftId: 'new:2', businessUnitId: '2001' })),
    );
  });

  it('두 축이 모두 비면 같은 키다', () => {
    expect(duplicateKeyOf(draftOf())).toBe(duplicateKeyOf(draftOf({ draftId: 'new:2' })));
  });

  it('축이 다르면 다른 키다', () => {
    expect(duplicateKeyOf(draftOf({ businessUnitId: '2001' }))).not.toBe(
      duplicateKeyOf(draftOf({ plantId: '2001' })),
    );
  });

  it('사업부만 고른 줄과 두 축을 다 고른 줄은 다른 키다', () => {
    expect(duplicateKeyOf(draftOf({ businessUnitId: '2001' }))).not.toBe(
      duplicateKeyOf(draftOf({ businessUnitId: '2001', plantId: '4001' })),
    );
  });
});

describe('toDataScopesPayload', () => {
  it('식별자를 싣지 않는다', () => {
    const payload = toDataScopesPayload(toDataScopeDrafts([saved(9001, 2001, 4001)]));

    expect(Object.keys(payload[0] ?? {})).toEqual(['businessUnitId', 'plantId']);
  });

  it('번호를 계약 표현(숫자)으로 옮긴다', () => {
    expect(toDataScopesPayload([draftOf({ businessUnitId: '2001', plantId: '4001' })])).toEqual([
      { businessUnitId: 2001, plantId: 4001 },
    ]);
  });

  it('빈 축은 키를 빼지 않고 널로 명시해 싣는다', () => {
    const payload = toDataScopesPayload([draftOf({ businessUnitId: '2001' })]);

    expect(payload[0]).toEqual({ businessUnitId: 2001, plantId: null });
    expect(Object.keys(payload[0] ?? {})).toContain('plantId');
  });

  it('순서는 표의 줄 순서 그대로다', () => {
    const payload = toDataScopesPayload([
      draftOf({ draftId: 'a', businessUnitId: '2002' }),
      draftOf({ draftId: 'b', businessUnitId: '2001' }),
    ]);

    expect(payload.map((item) => item.businessUnitId)).toEqual([2002, 2001]);
  });

  it('줄이 없으면 빈 배열이다 — 전체 회수도 정상 조작이다', () => {
    expect(toDataScopesPayload([])).toEqual([]);
  });
});

describe('isSameDataScopeDrafts', () => {
  it('같은 값이면 같다', () => {
    expect(
      isSameDataScopeDrafts(
        [draftOf({ businessUnitId: '2001' })],
        [draftOf({ businessUnitId: '2001' })],
      ),
    ).toBe(true);
  });

  it('축 하나만 달라도 다르다', () => {
    expect(
      isSameDataScopeDrafts(
        [draftOf({ businessUnitId: '2001' })],
        [draftOf({ businessUnitId: '2002' })],
      ),
    ).toBe(false);
  });

  it('건수가 다르면 다르다', () => {
    expect(isSameDataScopeDrafts([draftOf()], [])).toBe(false);
  });

  it('순서가 다르면 다르다', () => {
    const a = draftOf({ draftId: 'a', businessUnitId: '2001' });
    const b = draftOf({ draftId: 'b', businessUnitId: '2002' });

    expect(isSameDataScopeDrafts([a, b], [b, a])).toBe(false);
  });
});
