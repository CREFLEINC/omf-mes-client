import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import type { LookupSource } from '../../patterns/lookup-display';
import {
  PM_CYCLE_UNIT_OPTIONS,
  PM_TRIGGER,
  PM_TRIGGER_OPTIONS,
  SORT_OPTIONS,
  codeLabel,
  defaultToolFilters,
  ensureOption,
  lookupLabel,
  selectableOptions,
  toCodeLabels,
  toToolSort,
  usesDateAxis,
  usesShotAxis,
} from './code-options';
import { makeCodeValue } from './fixtures';

const lookupSource = (
  entries: LookupSource['entries'] = [],
  state: 'ready' | 'loading' | 'failed' = 'ready',
): LookupSource => ({
  entries,
  isLoading: state === 'loading',
  isError: state === 'failed',
});

describe('toCodeLabels', () => {
  it('쓰지 않는 코드값의 이름도 남긴다', () => {
    const options = toCodeLabels([makeCodeValue('OLD', '쓰지 않는 상태', false)]);

    expect(options).toEqual([{ value: 'OLD', label: '쓰지 않는 상태' }]);
  });

  it.each(['', '   '])('이름이 %s 면 코드를 그대로 쓴다', (codeName) => {
    expect(toCodeLabels([makeCodeValue('IN_SERVICE', codeName)])[0]?.label).toBe('IN_SERVICE');
  });
});

describe('codeLabel', () => {
  it('못 찾으면 코드를 그대로 보인다', () => {
    expect(codeLabel('JIG', [])).toBe('JIG');
  });

  it('찾으면 이름을 보인다', () => {
    expect(codeLabel('JIG', [{ value: 'JIG', label: '지그' }])).toBe('지그');
  });
});

describe('ensureOption', () => {
  it('목록에 없는 값을 코드 그대로 덧붙인다', () => {
    expect(ensureOption([{ value: 'A', label: '가' }], 'B')).toEqual([
      { value: 'A', label: '가' },
      { value: 'B', label: 'B' },
    ]);
  });

  it('빈 값은 덧붙이지 않는다', () => {
    const options = [{ value: 'A', label: '가' }];

    expect(ensureOption(options, '')).toBe(options);
  });
});

describe('selectableOptions', () => {
  const entries = [
    { value: '11', label: '제1공장', isActive: true },
    { value: '13', label: '제3공장', isActive: false },
  ];

  it('쓰지 않는 것은 고를 목록에서 뺀다', () => {
    expect(selectableOptions(lookupSource(entries), '').map((option) => option.value)).toEqual([
      '11',
    ]);
  });

  it('지금 고른 값이면 쓰지 않는 것도 표식과 함께 남긴다', () => {
    expect(selectableOptions(lookupSource(entries), '13')).toContainEqual({
      value: '13',
      label: `제3공장${messages.common.reference.inactiveSuffix}`,
    });
  });

  it.each([
    ['ready', messages.common.reference.unknown],
    ['loading', messages.common.reference.loading],
    ['failed', messages.common.reference.failed],
  ] as const)('목록에 없는 숫자 FK는 %s 상태를 이름으로 남긴다', (state, label) => {
    expect(selectableOptions(lookupSource(entries, state), '99')).toContainEqual({
      value: '99',
      label,
    });
  });
});

describe('lookupLabel', () => {
  it.each([
    ['ready', messages.common.reference.unknown],
    ['loading', messages.common.reference.loading],
    ['failed', messages.common.reference.failed],
  ] as const)('못 찾은 숫자 FK는 %s 상태를 보인다', (state, label) => {
    expect(lookupLabel(lookupSource([], state), '11')).toBe(label);
  });
});

describe('toToolSort', () => {
  it('계약이 정한 값은 그대로 쓴다', () => {
    for (const option of SORT_OPTIONS) {
      expect(toToolSort(option.value)).toBe(option.value);
    }
  });

  it.each(['', 'NAME_ASC', 'shot_usage_desc'])('모르는 값 %s 은 기본 정렬로 돌아간다', (value) => {
    expect(toToolSort(value)).toBe(defaultToolFilters.sort);
  });
});

describe('defaultToolFilters', () => {
  it('처음 차례는 코드 순이다', () => {
    expect(defaultToolFilters.sort).toBe('CODE');
  });

  it('처음에는 아무 조건도 걸지 않는다', () => {
    expect(defaultToolFilters).toEqual({
      q: '',
      plantId: '',
      toolTypeCode: '',
      guaranteedShotCountMissing: false,
      pmDueOnly: false,
      sort: 'CODE',
      includeInactive: false,
    });
  });
});

describe('usesDateAxis · usesShotAxis', () => {
  it('BOTH 은 두 축을 모두 쓴다', () => {
    expect(usesDateAxis(PM_TRIGGER.both)).toBe(true);
    expect(usesShotAxis(PM_TRIGGER.both)).toBe(true);
  });

  it('DATE 는 날짜 축만 쓴다', () => {
    expect(usesDateAxis(PM_TRIGGER.date)).toBe(true);
    expect(usesShotAxis(PM_TRIGGER.date)).toBe(false);
  });

  it('SHOT 은 타발수 축만 쓴다', () => {
    expect(usesDateAxis(PM_TRIGGER.shot)).toBe(false);
    expect(usesShotAxis(PM_TRIGGER.shot)).toBe(true);
  });

  it('NONE 은 어느 축도 쓰지 않는다', () => {
    expect(usesDateAxis(PM_TRIGGER.none)).toBe(false);
    expect(usesShotAxis(PM_TRIGGER.none)).toBe(false);
  });

  it('모르는 값은 어느 축도 아니다', () => {
    expect(usesDateAxis('WHATEVER')).toBe(false);
    expect(usesShotAxis('WHATEVER')).toBe(false);
  });
});

describe('PM_TRIGGER_OPTIONS · PM_CYCLE_UNIT_OPTIONS', () => {
  it('판정 기준은 계약의 네 값이다', () => {
    expect(PM_TRIGGER_OPTIONS.map((option) => option.value)).toEqual([
      'NONE',
      'SHOT',
      'DATE',
      'BOTH',
    ]);
  });

  it('주기 단위는 계약이 좁힌 둘뿐이다', () => {
    expect(PM_CYCLE_UNIT_OPTIONS.map((option) => option.value)).toEqual(['DAY', 'MONTH']);
  });
});
