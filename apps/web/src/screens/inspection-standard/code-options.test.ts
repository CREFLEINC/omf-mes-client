import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import type { LookupSource } from '../../patterns/lookup-display';
import {
  DATA_TYPE_CODE_GROUP,
  FREQUENCY_INTERVAL_UOM_CODE_GROUP,
  INSPECTION_FREQUENCY_CODE_GROUP,
  INSPECTION_METHOD_CODE_GROUP,
  INSPECTION_TYPE_OPTIONS,
  SAMPLING_METHOD_OPTIONS,
  ensureOption,
  inspectionTypeLabel,
  selectableOptions,
} from './code-options';
import type { LookupEntry } from './types';

const entries: LookupEntry[] = [
  { value: '5001', label: '합성 품목 A', isActive: true },
  { value: '5002', label: '합성 품목 B', isActive: false },
];

const source = (
  lookupEntries: LookupEntry[] = entries,
  state: 'ready' | 'loading' | 'failed' = 'ready',
): LookupSource<LookupEntry> => ({
  entries: lookupEntries,
  isError: state === 'failed',
  isLoading: state === 'loading',
});

const values = (options: { value: string }[]): string[] => options.map((option) => option.value);

describe('selectableOptions — 미사용 걸러내기', () => {
  it('고르지 않은 미사용 항목은 선택지에서 뺀다', () => {
    const options = selectableOptions(source(), '');

    expect(values(options)).toEqual(['5001']);
    expect(values(options)).not.toContain('5002');
  });

  it('사용 중인 항목은 표식 없이 그대로 낸다', () => {
    expect(selectableOptions(source(), '')[0]).toEqual({ value: '5001', label: '합성 품목 A' });
  });

  it('모두 미사용이고 고른 값도 없으면 선택지가 비어 있다', () => {
    expect(
      selectableOptions(source([{ value: '5002', label: '합성 품목 B', isActive: false }]), ''),
    ).toEqual([]);
  });
});

describe('selectableOptions — 지금 고른 값 보존', () => {
  it('고른 값이 미사용이어도 선택지에 남긴다', () => {
    expect(values(selectableOptions(source(), '5002'))).toEqual(['5001', '5002']);
  });

  it('미사용인 고른 값에는 「(미사용)」 표식을 붙인다', () => {
    const options = selectableOptions(source(), '5002');

    expect(options.find((option) => option.value === '5002')?.label).toBe('합성 품목 B (미사용)');
  });

  it('사용 중인 값을 골랐으면 표식을 붙이지 않는다', () => {
    const options = selectableOptions(source(), '5001');

    expect(options.find((option) => option.value === '5001')?.label).toBe('합성 품목 A');
  });

  it.each([
    ['ready', messages.common.reference.unknown],
    ['loading', messages.common.reference.loading],
    ['failed', messages.common.reference.failed],
  ] as const)('%s 상태의 미확인 FK는 값만 보존하고 번호를 라벨로 내지 않는다', (state, label) => {
    const options = selectableOptions(source([], state), '9999');

    expect(options).toEqual([{ value: '9999', label }]);
    expect(options[0]?.label).not.toContain('9999');
  });
});

describe('ensureOption', () => {
  it('이미 있는 값은 목록을 그대로 돌려준다', () => {
    const options = [{ value: 'IQC', label: 'IQC' }];

    expect(ensureOption(options, 'IQC')).toBe(options);
  });

  it('빈 값에는 아무것도 덧붙이지 않는다', () => {
    const options = [{ value: 'IQC', label: 'IQC' }];

    expect(ensureOption(options, '')).toBe(options);
  });

  it('없는 값은 코드 그대로 덧붙인다', () => {
    expect(ensureOption([{ value: 'IQC', label: 'IQC' }], 'XQC')).toEqual([
      { value: 'IQC', label: 'IQC' },
      { value: 'XQC', label: 'XQC' },
    ]);
  });
});

describe('inspectionTypeLabel', () => {
  it('아는 코드는 이름으로 옮긴다', () => {
    expect(inspectionTypeLabel('IQC')).toBe('IQC');
    expect(inspectionTypeLabel('OQC')).toBe('OQC');
  });

  it('모르는 코드는 원문을 그대로 낸다', () => {
    expect(inspectionTypeLabel('XQC')).toBe('XQC');
  });
});

describe('자리표시 상수', () => {
  it('샘플링 방법은 시드 네 값이다', () => {
    expect(values(SAMPLING_METHOD_OPTIONS)).toEqual([
      'FULL_INSPECTION',
      'SAMPLE_BY_UNIT',
      'SAMPLE_BY_LOT',
      'AQL',
    ]);
  });

  it('검사 유형은 세 값뿐이다', () => {
    expect(values(INSPECTION_TYPE_OPTIONS)).toEqual(['IQC', 'PQC', 'OQC']);
  });

  it('공통코드로 받는 선택지는 서버가 검사하는 그룹을 가리킨다', () => {
    expect([
      INSPECTION_FREQUENCY_CODE_GROUP,
      FREQUENCY_INTERVAL_UOM_CODE_GROUP,
      DATA_TYPE_CODE_GROUP,
      INSPECTION_METHOD_CODE_GROUP,
    ]).toEqual([
      'INSPECTION_FREQUENCY',
      'INSPECTION_FREQUENCY_INTERVAL_UOM',
      'INSPECTION_ITEM_SPEC_DATA_TYPE',
      'INSPECTION_ITEM_SPEC_METHOD',
    ]);
  });
});
