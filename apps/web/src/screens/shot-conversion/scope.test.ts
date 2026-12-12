import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { makeRatio, ratioItems } from './fixtures';
import {
  axisValue,
  formulaText,
  isEnded,
  narrowestAxis,
  periodText,
  scopeText,
  specifiedAxes,
  type ScopeLookups,
} from './scope';

const t = messages.shotConversion;

const lookups: ScopeLookups = {
  itemId: {
    entries: [{ value: '21', label: 'ITM-201 · 가상 하우징', isActive: true }],
    isLoading: false,
    isError: false,
  },
  processId: {
    entries: [{ value: '31', label: 'PRC-301 · 가상 프레스', isActive: true }],
    isLoading: false,
    isError: false,
  },
  plantId: {
    entries: [{ value: '11', label: '가상 1공장', isActive: false }],
    isLoading: false,
    isError: false,
  },
  businessUnitId: {
    entries: [{ value: '1', label: '가상 사업부', isActive: true }],
    isLoading: false,
    isError: false,
  },
};

describe('범위 축 읽기', () => {
  it('지정한 축의 값을 준다', () => {
    expect(axisValue(makeRatio(1, 1, { itemId: 21 }), 'itemId')).toBe(21);
  });

  it('지정하지 않은 축은 없음이다', () => {
    expect(axisValue(makeRatio(1, 1), 'itemId')).toBeNull();
  });

  it('지정한 축을 우선순위 차례로 준다', () => {
    const policy = makeRatio(1, 1, { businessUnitId: 1, plantId: 11, itemId: 21 });

    expect(specifiedAxes(policy)).toEqual(['itemId', 'plantId', 'businessUnitId']);
  });

  it('아무 축도 없으면 빈 목록이다', () => {
    expect(specifiedAxes(makeRatio(1, 1))).toEqual([]);
  });

  it('가장 좁은 축은 우선순위가 앞선 것이다', () => {
    expect(narrowestAxis(makeRatio(1, 1, { plantId: 11, itemId: 21 }))).toBe('itemId');
  });

  it('아무 축도 없으면 가장 좁은 축도 없다', () => {
    expect(narrowestAxis(makeRatio(1, 1))).toBeNull();
  });
});

describe('범위를 한 줄로', () => {
  it('아무 축도 없으면 전체다', () => {
    expect(scopeText(makeRatio(1, 1), lookups)).toBe(t.scope.all);
  });

  it('한 축이면 축 이름과 값 이름을 함께 낸다', () => {
    expect(scopeText(makeRatio(1, 1, { itemId: 21 }), lookups)).toBe(
      t.scope.entry(t.scope.itemId, 'ITM-201 · 가상 하우징'),
    );
  });

  it('두 축이면 우선순위 차례로 잇는다', () => {
    expect(scopeText(makeRatio(1, 1, { plantId: 11, itemId: 21 }), lookups)).toBe(
      [
        t.scope.entry(t.scope.itemId, 'ITM-201 · 가상 하우징'),
        t.scope.entry(t.scope.plantId, '가상 1공장 (미사용)'),
      ].join(t.scope.join),
    );
  });

  it('축 이음쇠가 값 이름 안의 이음쇠와 다르다', () => {
    const valueSeparator = ' · ';

    expect(t.scope.join).not.toBe(valueSeparator);

    const text = scopeText(
      makeRatio(1, 1, { itemId: 21, processId: 31, plantId: 11, businessUnitId: 1 }),
      lookups,
    );

    expect(text.split(t.scope.join)).toHaveLength(4);
  });

  it('이름을 못 찾으면 알 수 없음으로 보인다', () => {
    expect(scopeText(makeRatio(1, 1, { itemId: 99 }), lookups)).toBe(
      t.scope.entry(t.scope.itemId, messages.common.reference.unknown),
    );
  });

  it.each([
    ['loading', messages.common.reference.loading],
    ['failed', messages.common.reference.failed],
  ] as const)('이름 조회가 %s이면 그 상태를 보인다', (kind, label) => {
    const itemLookups: ScopeLookups = {
      ...lookups,
      itemId: { entries: [], isLoading: kind === 'loading', isError: kind === 'failed' },
    };

    expect(scopeText(makeRatio(1, 1, { itemId: 21 }), itemLookups)).toBe(
      t.scope.entry(t.scope.itemId, label),
    );
  });
});

describe('유효기간을 한 줄로', () => {
  it('끝이 없으면 그렇게 보인다', () => {
    expect(periodText(makeRatio(1, 1))).toBe(t.period.open('2026-01-01'));
  });

  it('끝이 있으면 두 날을 함께 낸다', () => {
    expect(periodText(makeRatio(1, 1, { effectiveTo: '2026-12-31' }))).toBe(
      t.period.closed('2026-01-01', '2026-12-31'),
    );
  });

  it('빈 문자열도 끝이 없는 것으로 본다', () => {
    expect(periodText(makeRatio(1, 1, { effectiveTo: '' }))).toBe(t.period.open('2026-01-01'));
  });
});

describe('끝났는가', () => {
  it('종료일이 오늘보다 앞이면 끝났다', () => {
    expect(isEnded(makeRatio(1, 1, { effectiveTo: '2026-08-19' }), '2026-08-23')).toBe(true);
  });

  it('종료일이 오늘이면 아직 끝나지 않았다', () => {
    expect(isEnded(makeRatio(1, 1, { effectiveTo: '2026-08-23' }), '2026-08-23')).toBe(false);
  });

  it('종료일이 뒤면 끝나지 않았다', () => {
    expect(isEnded(makeRatio(1, 1, { effectiveTo: '2026-12-31' }), '2026-08-23')).toBe(false);
  });

  it('끝이 없으면 끝나지 않았다', () => {
    expect(isEnded(makeRatio(1, 1), '2026-08-23')).toBe(false);
    expect(isEnded(makeRatio(1, 1, { effectiveTo: '' }), '2026-08-23')).toBe(false);
  });
});

describe('계산식', () => {
  it('비율을 식으로 보인다', () => {
    expect(formulaText(makeRatio(1, 0.25))).toBe(t.formula(0.25));
  });

  it('값이 없으면 식도 없다', () => {
    expect(formulaText(makeRatio(1, 0, { valueNumeric: null }))).toBeNull();
    expect(formulaText(makeRatio(1, 0, { valueNumeric: undefined }))).toBeNull();
  });

  it('0 이어도 값이 있는 것이다', () => {
    expect(formulaText(makeRatio(1, 0))).toBe(t.formula(0));
  });
});

describe('표본이 서로 다른 넓이를 갖는다', () => {
  it('네 줄이 전체·공장·품목·공정으로 갈린다', () => {
    expect(ratioItems.map((row) => narrowestAxis(row))).toEqual([
      null,
      'plantId',
      'itemId',
      'processId',
    ]);
  });
});
