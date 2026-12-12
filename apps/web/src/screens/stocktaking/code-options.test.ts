import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import {
  codePlaceholder,
  isCountTypeListPending,
  isVarianceReasonListPending,
  PLACEHOLDER_STOCKTAKING_CODES,
  toCodeOptionSets,
} from './code-options';

const CONTRACT_EXAMPLES = ['CYCLE', 'MISPLACED', 'IN_PROGRESS'];

describe('PLACEHOLDER_STOCKTAKING_CODES', () => {
  it('코드 셋의 값 목록이 전부 비어 있다', () => {
    expect(PLACEHOLDER_STOCKTAKING_CODES.countType).toEqual([]);
    expect(PLACEHOLDER_STOCKTAKING_CODES.varianceReason).toEqual([]);
  });

  it('계약의 예시 값을 심지 않는다', () => {
    const all = [
      ...PLACEHOLDER_STOCKTAKING_CODES.countType,
      ...PLACEHOLDER_STOCKTAKING_CODES.varianceReason,
    ];

    for (const example of CONTRACT_EXAMPLES) expect(all).not.toContain(example);
  });
});

describe('toCodeOptionSets', () => {
  it('값 목록을 선택지로 옮긴다', () => {
    const sets = toCodeOptionSets({
      countType: ['SAMPLE_COUNT_TYPE_A'],
      varianceReason: ['SAMPLE_VARIANCE_REASON_A', 'SAMPLE_VARIANCE_REASON_B'],
    });

    expect(sets.countType).toEqual([
      { value: 'SAMPLE_COUNT_TYPE_A', label: 'SAMPLE_COUNT_TYPE_A' },
    ]);
    expect(sets.varianceReason).toHaveLength(2);
  });

  it('코드값을 그대로 라벨로 쓴다', () => {
    const [option] = toCodeOptionSets({
      countType: ['SAMPLE_COUNT_TYPE_A'],
      varianceReason: [],
    }).countType;

    expect(option?.label).toBe(option?.value);
  });

  it('값의 차례를 바꾸지 않는다', () => {
    const sets = toCodeOptionSets({
      countType: [],
      varianceReason: ['SAMPLE_VARIANCE_REASON_B', 'SAMPLE_VARIANCE_REASON_A'],
    });

    expect(sets.varianceReason.map((option) => option.value)).toEqual([
      'SAMPLE_VARIANCE_REASON_B',
      'SAMPLE_VARIANCE_REASON_A',
    ]);
  });

  it('지금의 자리표시로는 선택지가 하나도 만들어지지 않는다', () => {
    const sets = toCodeOptionSets(PLACEHOLDER_STOCKTAKING_CODES);

    expect(sets.countType).toEqual([]);
    expect(sets.varianceReason).toEqual([]);
  });
});

describe('isCountTypeListPending — 개시가 통째로 막히는가', () => {
  it('지금의 자리표시로는 개시가 막힌다', () => {
    expect(isCountTypeListPending(toCodeOptionSets(PLACEHOLDER_STOCKTAKING_CODES))).toBe(true);
  });

  it('실사 유형이 차면 막힘이 풀린다', () => {
    expect(
      isCountTypeListPending(
        toCodeOptionSets({ countType: ['SAMPLE_COUNT_TYPE_A'], varianceReason: [] }),
      ),
    ).toBe(false);
  });

  it('차이 사유만 차 있으면 개시는 여전히 막힌다', () => {
    expect(
      isCountTypeListPending(
        toCodeOptionSets({
          countType: [],
          varianceReason: ['SAMPLE_VARIANCE_REASON_A'],
        }),
      ),
    ).toBe(true);
  });
});

describe('isVarianceReasonListPending — 차이 사유를 고를 수 있는가', () => {
  it('지금의 자리표시로는 고를 값이 없다', () => {
    expect(isVarianceReasonListPending(toCodeOptionSets(PLACEHOLDER_STOCKTAKING_CODES))).toBe(true);
  });

  it('차이 사유가 차면 고를 수 있다', () => {
    expect(
      isVarianceReasonListPending(
        toCodeOptionSets({ countType: [], varianceReason: ['SAMPLE_VARIANCE_REASON_A'] }),
      ),
    ).toBe(false);
  });

  it('실사 유형만 차 있으면 차이 사유는 여전히 비어 있다', () => {
    const sets = toCodeOptionSets({
      countType: ['SAMPLE_COUNT_TYPE_A'],
      varianceReason: [],
    });

    expect(isCountTypeListPending(sets)).toBe(false);
    expect(isVarianceReasonListPending(sets)).toBe(true);
  });
});

describe('codePlaceholder', () => {
  it('고를 값이 없으면 「선택지 준비 중」을 낸다', () => {
    expect(codePlaceholder('실사 유형', [])).toBe(messages.pendingCode.placeholder);
  });

  it('고를 값이 있으면 「~을/를 선택하세요」를 낸다', () => {
    expect(codePlaceholder('실사 유형', [{ value: 'A', label: 'A' }])).toBe(
      '실사 유형을 선택하세요',
    );
  });
});

describe('toCodeOptionSets — 서버 이름', () => {
  it('서버가 준 이름이 있으면 라벨로 쓰고, 값은 코드 그대로 둔다', () => {
    const sets = toCodeOptionSets(
      { countType: ['SAMPLE_COUNT_TYPE_A', 'SAMPLE_COUNT_TYPE_B'], varianceReason: [] },
      {
        countType: new Map([['SAMPLE_COUNT_TYPE_A', '합성 유형 가']]),
        varianceReason: new Map(),
      },
    );

    expect(sets.countType).toEqual([
      { value: 'SAMPLE_COUNT_TYPE_A', label: '합성 유형 가' },
      { value: 'SAMPLE_COUNT_TYPE_B', label: 'SAMPLE_COUNT_TYPE_B' },
    ]);
  });
});
