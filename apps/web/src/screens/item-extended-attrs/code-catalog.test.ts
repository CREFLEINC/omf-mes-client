import type { components } from '@omf-mes/api-client';
import { describe, expect, it } from 'vitest';

import { FIFO_POLICY_CODES, FREE_TEXT_CODES, fifoPolicyOptions } from './code-catalog';

type ItemUpdate = components['schemas']['ItemUpdate'];

const CONTRACT_EXAMPLE_STRINGS = ['STANDARD', 'MATERIAL', 'NONE'];

describe('FIFO_POLICY_CODES (M27)', () => {
  it('계약이 이름으로 밝힌 두 값뿐이다', () => {
    expect(FIFO_POLICY_CODES).toEqual(['FIFO', 'FEFO']);
  });

  it('스키마 예시 문자열을 코드값으로 담지 않는다', () => {
    for (const example of CONTRACT_EXAMPLE_STRINGS) {
      expect(FIFO_POLICY_CODES).not.toContain(example);
    }
  });
});

describe('FREE_TEXT_CODES', () => {
  it('전부 계약 요청 본문의 필드 이름이다', () => {
    const updateKeys: (keyof ItemUpdate)[] = [
      'lotControlled',
      'serialControlTypeCode',
      'shelfLifeDays',
      'inspectionRequired',
      'fifoPolicyCode',
      'negativeStockAllowed',
      'storageConditionCode',
      'openedShelfLifeHours',
      'isActive',
    ];

    const writeFields: string[] = updateKeys;

    for (const field of FREE_TEXT_CODES) {
      expect(writeFields).toContain(field);
    }
  });

  it('선출 정책은 자유 입력이 아니다', () => {
    expect(FREE_TEXT_CODES).not.toContain('fifoPolicyCode');
  });

  it('스키마 예시 문자열이 섞여 있지 않다', () => {
    for (const example of CONTRACT_EXAMPLE_STRINGS) {
      expect(FREE_TEXT_CODES).not.toContain(example);
    }
  });
});

describe('fifoPolicyOptions', () => {
  it('계약이 밝힌 두 값을 선택지로 낸다', () => {
    expect(fifoPolicyOptions('FIFO')).toEqual([
      { value: 'FIFO', label: 'FIFO' },
      { value: 'FEFO', label: 'FEFO' },
    ]);
  });

  it('서버가 준 현재 값이 목록에 없으면 그대로 남긴다', () => {
    expect(fifoPolicyOptions('SYN-POLICY-X')).toContainEqual({
      value: 'SYN-POLICY-X',
      label: 'SYN-POLICY-X',
    });
  });

  it('값이 없으면 아무것도 덧붙이지 않는다', () => {
    expect(fifoPolicyOptions('')).toHaveLength(FIFO_POLICY_CODES.length);
  });

  it('라벨을 코드 그대로 낸다', () => {
    for (const option of fifoPolicyOptions('FIFO')) {
      expect(option.label).toBe(option.value);
    }
  });
});
