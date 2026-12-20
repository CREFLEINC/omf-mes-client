import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import type { LookupSource } from '../../patterns/lookup-display';
import {
  GROUP_TYPE_OPTIONS,
  codeNote,
  ensureOption,
  groupDeactivateImpact,
  groupTypeLabel,
  lineLocationLabel,
  lineLocationOptions,
  lookupLabel,
  selectableOptions,
  statusLabel,
  toCodeLabels,
} from './code-options';
import type { LookupEntry } from './types';

const entries: LookupEntry[] = [
  { value: '11', label: '제1공장', isActive: true },
  { value: '12', label: '제2공장', isActive: false },
];

const source = (
  lookupEntries: LookupEntry[] = entries,
  state: 'ready' | 'loading' | 'failed' = 'ready',
): LookupSource<LookupEntry> => ({
  entries: lookupEntries,
  isError: state === 'failed',
  isLoading: state === 'loading',
});

describe('그룹유형 선택지', () => {
  it('계약이 닫은 두 값을 그 순서로 낸다', () => {
    expect(GROUP_TYPE_OPTIONS.map((option) => option.value)).toEqual(['LINE', 'WORK_AREA']);
    expect(GROUP_TYPE_OPTIONS.map((option) => option.label)).toEqual([
      messages.equipmentMaster.groupTypes.LINE,
      messages.equipmentMaster.groupTypes.WORK_AREA,
    ]);
  });
});

describe('codeNote', () => {
  it('선택지가 비면 준비 중 안내를 낸다', () => {
    expect(codeNote([])).toBe(messages.pendingCode.note);
  });

  it('선택지가 차 있으면 안내를 거둔다', () => {
    expect(codeNote([{ value: 'PRESS', label: '프레스' }])).toBeUndefined();
  });
});

describe('groupTypeLabel', () => {
  it('계약 값은 표시명으로 보인다', () => {
    expect(groupTypeLabel('LINE')).toBe(messages.equipmentMaster.groupTypes.LINE);
    expect(groupTypeLabel('WORK_AREA')).toBe(messages.equipmentMaster.groupTypes.WORK_AREA);
  });

  it('선택지에 없는 코드는 코드를 그대로 보인다', () => {
    expect(groupTypeLabel('SYN-UNLISTED')).toBe('SYN-UNLISTED');
  });
});

describe('ensureOption', () => {
  it('목록에 없는 현재 값은 코드 그대로 덧붙인다', () => {
    const result = ensureOption([{ value: 'A', label: '가' }], 'B');

    expect(result).toEqual([
      { value: 'A', label: '가' },
      { value: 'B', label: 'B' },
    ]);
  });

  it('고르지 않음(빈 문자열)에는 아무것도 덧붙이지 않는다', () => {
    const options = [{ value: 'A', label: '가' }];

    expect(ensureOption(options, '')).toBe(options);
  });

  it('이미 있는 값에는 덧붙이지 않는다', () => {
    const options = [{ value: 'A', label: '가' }];

    expect(ensureOption(options, 'A')).toBe(options);
  });
});

describe('selectableOptions', () => {
  it('기본은 사용 중인 것만 낸다', () => {
    expect(selectableOptions(source(), '')).toEqual([{ value: '11', label: '제1공장' }]);
  });

  it('지금 고른 값이 미사용이면 남기고 라벨에 표식을 붙인다', () => {
    expect(selectableOptions(source(), '12')).toEqual([
      { value: '11', label: '제1공장' },
      { value: '12', label: `제2공장${messages.equipmentMaster.values.inactiveSuffix}` },
    ]);
  });

  it.each([
    ['ready', messages.common.reference.unknown],
    ['loading', messages.common.reference.loading],
    ['failed', messages.common.reference.failed],
  ] as const)('%s 상태의 미확인 FK는 값만 보존하고 번호를 라벨로 내지 않는다', (state, label) => {
    const options = selectableOptions(source([], state), '99');

    expect(options).toEqual([{ value: '99', label }]);
    expect(options[0]?.label).not.toContain('99');
  });
});

describe('lookupLabel', () => {
  it('선택 목록에서 이름을 푼다', () => {
    expect(lookupLabel(source(), '11')).toBe('제1공장');
  });

  it('못 찾으면 내부 번호 대신 미확인 상태를 보인다', () => {
    expect(lookupLabel(source(), '77')).toBe(messages.common.reference.unknown);
  });

  it('로딩과 실패를 미확인과 구분한다', () => {
    expect(lookupLabel(source([], 'loading'), '77')).toBe(messages.common.reference.loading);
    expect(lookupLabel(source([], 'failed'), '77')).toBe(messages.common.reference.failed);
  });

  it('미사용 항목의 이름도 푼다', () => {
    expect(lookupLabel(source(), '12')).toBe('제2공장');
  });
});

describe('groupDeactivateImpact', () => {
  it('소속 설비가 있으면 건수를 담은 문장을 낸다', () => {
    expect(groupDeactivateImpact(12)).toBe(messages.equipmentMaster.deactivate.members(12));
  });

  it('소속 설비가 없으면 다른 문장을 낸다', () => {
    expect(groupDeactivateImpact(0)).toBe(messages.equipmentMaster.deactivate.membersNone);
    expect(groupDeactivateImpact(0)).not.toBe(messages.equipmentMaster.deactivate.members(0));
  });
});

describe('toCodeLabels', () => {
  const values = [
    {
      codeValueId: 1,
      codeGroupId: 900,
      code: 'IN_SERVICE',
      codeName: '운용',
      displayOrder: 1,
      isActive: true,
    },
    {
      codeValueId: 2,
      codeGroupId: 900,
      code: 'DISPOSED',
      codeName: '폐기',
      displayOrder: 2,
      isActive: false,
    },
  ];

  it('미사용 코드값의 이름도 푼다', () => {
    expect(toCodeLabels(values)).toEqual([
      { value: 'IN_SERVICE', label: '운용' },
      { value: 'DISPOSED', label: '폐기' },
    ]);
  });

  it('이름이 비면 코드를 그대로 쓴다', () => {
    expect(toCodeLabels([{ ...values[0]!, codeName: '   ' }])[0]?.label).toBe('IN_SERVICE');
  });

  it('빈 목록은 빈 표로 남는다 — 시드가 아직 없을 수 있다', () => {
    expect(toCodeLabels([])).toEqual([]);
  });
});

describe('statusLabel', () => {
  const options = [{ value: 'IN_SERVICE', label: '운용' }];

  it('이름을 푼다', () => {
    expect(statusLabel('IN_SERVICE', options)).toBe('운용');
  });

  it('못 찾으면 코드를 그대로 보인다', () => {
    expect(statusLabel('DISPOSED', options)).toBe('DISPOSED');
    expect(statusLabel('DISPOSED', [])).toBe('DISPOSED');
  });
});

describe('lineLocationLabel — 라인 기본 위치 선택지(피처 007 · #267)', () => {
  const location = {
    warehouseCode: 'WH20',
    warehouseName: 'MFG WH',
    locationCode: 'WH20-DEF',
    locationName: 'MFG',
  };

  it('별칭이 있으면 「[창고 이름] 별칭」이다', () => {
    expect(lineLocationLabel({ ...location, aliasName: '합성 별칭' })).toBe('[MFG WH] 합성 별칭');
  });

  it('별칭이 없으면 「[창고 이름] 위치 이름」이다', () => {
    expect(lineLocationLabel({ ...location, aliasName: null })).toBe('[MFG WH] MFG');
  });

  it('창고 이름이 없으면 창고 코드를 쓴다', () => {
    expect(lineLocationLabel({ ...location, warehouseName: null, aliasName: null })).toBe(
      '[WH20] MFG',
    );
  });
});

describe('lineLocationOptions — 라인 기본 입고 위치 선택지', () => {
  const location = (locationId: number, overrides = {}) => ({
    locationId,
    warehouseId: 20,
    warehouseCode: 'WH20',
    warehouseTypeCode: 'PRODUCT',
    warehouseName: '합성 창고',
    locationCode: `LOC-${String(locationId)}`,
    locationName: `위치 ${String(locationId)}`,
    aliasName: null,
    isActive: true,
    ...overrides,
  });
  const lookup = {
    items: [
      location(1),
      location(2, { isActive: false }),
      location(3, { isActive: false }),
      location(4, { warehouseTypeCode: 'GENERAL' }),
    ],
    truncated: false,
    isPending: false,
    isError: false,
  };

  it('사용 중지된 위치와 다른 창고 유형의 위치는 내지 않는다', () => {
    expect(lineLocationOptions(lookup, 'PRODUCT', '').map((option) => option.value)).toEqual(['1']);
  });

  it('이미 저장된 위치가 사용 중지됐으면 표시를 붙여 그 값만 남긴다', () => {
    expect(lineLocationOptions(lookup, 'PRODUCT', '2')).toEqual([
      { value: '1', label: '[합성 창고] 위치 1' },
      {
        value: '2',
        label: `[합성 창고] 위치 2${messages.common.reference.inactiveSuffix}`,
      },
    ]);
  });
});
