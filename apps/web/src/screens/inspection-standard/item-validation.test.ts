import { describe, expect, it } from 'vitest';

import { inspectionItemSpecFixtures } from './fixtures';
import { toItemDrafts } from './item-order';
import { hasInvalidItemDraft, validateItemDraft, warnItemDraft } from './item-validation';
import type { ItemDraft } from './types';

const saved = (): ItemDraft[] => toItemDrafts(inspectionItemSpecFixtures);

const draft = (overrides: Partial<ItemDraft> = {}): ItemDraft => ({
  draftId: 'new:1',
  inspectionItemSpecId: null,
  inspectionItemCode: 'SYN-ITEM-CODE-09',
  inspectionItemName: '합성 항목 Z',
  dataTypeCode: 'PENDING',
  xrfMaterialId: '',
  uomId: '',
  targetValue: '',
  lowerLimit: '',
  upperLimit: '',
  measurementCount: '1',
  inspectionMethodCode: '',
  defaultInspectionEquipmentId: '',
  requiredFlag: true,
  automaticJudgment: true,
  ...overrides,
});

describe('validateItemDraft — 필수', () => {
  it('필수를 채우면 오류가 없다', () => {
    expect(validateItemDraft(draft(), [])).toEqual({});
  });

  it('항목명이 비면 필수 오류를 내고, 항목코드는 비어도 막지 않는다', () => {
    const errors = validateItemDraft(draft({ inspectionItemCode: '', inspectionItemName: '' }), []);

    expect(errors.inspectionItemCode).toBeUndefined();
    expect(errors.inspectionItemName).toBe('필수 입력 항목입니다.');
  });
  it('자료형이 비면 필수 오류를 낸다', () => {
    expect(validateItemDraft(draft({ dataTypeCode: '' }), []).dataTypeCode).toBe(
      '필수 입력 항목입니다.',
    );
  });

  it('수치 항목의 단위가 비면 필수 오류를 낸다', () => {
    expect(validateItemDraft(draft({ dataTypeCode: 'NUMERIC', uomId: '' }), []).uomId).toBe(
      '필수 입력 항목입니다.',
    );
    expect(validateItemDraft(draft({ dataTypeCode: 'NUMERIC', uomId: '41' }), [])).toEqual({});
  });

  it('XRF 항목은 재질이 없으면 막는다', () => {
    expect(validateItemDraft(draft({ dataTypeCode: 'XRF' }), []).xrfMaterialId).toBe(
      '필수 입력 항목입니다.',
    );
    expect(validateItemDraft(draft({ dataTypeCode: 'XRF', xrfMaterialId: '2' }), [])).toEqual({});
  });

  it.each(['TEXT', 'BOOLEAN'])('%s 항목은 단위가 비어도 통과한다', (dataTypeCode) => {
    expect(validateItemDraft(draft({ dataTypeCode, uomId: '' }), [])).toEqual({});
  });
});

describe('validateItemDraft — 항목코드 중복', () => {
  it('같은 코드가 다른 행에 있으면 막는다', () => {
    const errors = validateItemDraft(draft({ inspectionItemCode: 'SYN-ITEM-CODE-01' }), saved());

    expect(errors.inspectionItemCode).toBe(
      '같은 항목코드가 이 버전에 이미 있습니다. 다른 코드를 입력해 주세요.',
    );
  });

  it('자기 자신은 중복으로 세지 않는다', () => {
    const list = saved();
    const target = list[0]!;

    expect(validateItemDraft(target, list).inspectionItemCode).toBeUndefined();
  });

  it('앞뒤 공백만 다른 코드도 중복으로 본다', () => {
    const errors = validateItemDraft(draft({ inspectionItemCode: ' SYN-ITEM-CODE-01 ' }), saved());

    expect(errors.inspectionItemCode).toBeDefined();
  });
});

describe('validateItemDraft — 상하한', () => {
  it('상한이 하한보다 작으면 두 칸 모두에 오류를 낸다', () => {
    const errors = validateItemDraft(draft({ lowerLimit: '11', upperLimit: '9' }), []);

    expect(errors.lowerLimit).toBe('상한값은 하한값과 같거나 그보다 커야 합니다.');
    expect(errors.upperLimit).toBe('상한값은 하한값과 같거나 그보다 커야 합니다.');
  });

  it('상한과 하한이 같으면 통과한다', () => {
    expect(validateItemDraft(draft({ lowerLimit: '10', upperLimit: '10' }), [])).toEqual({});
  });

  it('한쪽만 있으면 막지 않는다', () => {
    expect(validateItemDraft(draft({ lowerLimit: '11' }), [])).toEqual({});
    expect(validateItemDraft(draft({ upperLimit: '9' }), [])).toEqual({});
  });
});

describe('validateItemDraft — 측정 횟수', () => {
  it('0·음수·소수·문자를 막는다', () => {
    expect(validateItemDraft(draft({ measurementCount: '0' }), []).measurementCount).toBe(
      '측정 횟수는 1 이상의 정수여야 합니다.',
    );
    expect(validateItemDraft(draft({ measurementCount: '-1' }), []).measurementCount).toBeDefined();
    expect(
      validateItemDraft(draft({ measurementCount: '1.5' }), []).measurementCount,
    ).toBeDefined();
    expect(validateItemDraft(draft({ measurementCount: '한' }), []).measurementCount).toBeDefined();
  });

  it('비어 있으면 필수 오류를 낸다', () => {
    expect(validateItemDraft(draft({ measurementCount: '' }), []).measurementCount).toBe(
      '필수 입력 항목입니다.',
    );
  });

  it('1 이상의 정수를 통과시킨다', () => {
    expect(
      validateItemDraft(draft({ measurementCount: '5' }), []).measurementCount,
    ).toBeUndefined();
  });
});

describe('warnItemDraft — 목표값 범위', () => {
  it('목표값이 범위 밖이면 경고를 낸다', () => {
    const warnings = warnItemDraft(draft({ targetValue: '12', lowerLimit: '9', upperLimit: '11' }));

    expect(warnings.targetValue).toBe(
      '기준값이 하한값과 상한값 범위를 벗어났습니다. 값을 확인해 주세요.',
    );
  });

  it('하한보다 작아도 경고를 낸다', () => {
    expect(
      warnItemDraft(draft({ targetValue: '8', lowerLimit: '9', upperLimit: '11' })).targetValue,
    ).toBeDefined();
  });

  it('범위 안이면 경고가 없다', () => {
    expect(warnItemDraft(draft({ targetValue: '10', lowerLimit: '9', upperLimit: '11' }))).toEqual(
      {},
    );
  });

  it('한쪽만 있어도 그 쪽만으로 판정한다', () => {
    expect(warnItemDraft(draft({ targetValue: '8', lowerLimit: '9' })).targetValue).toBeDefined();
    expect(warnItemDraft(draft({ targetValue: '12', upperLimit: '11' })).targetValue).toBeDefined();
  });

  it('목표값이 없으면 경고가 없다', () => {
    expect(warnItemDraft(draft({ lowerLimit: '9', upperLimit: '11' }))).toEqual({});
  });

  it('범위 밖 목표값을 차단 검증이 막지 않는다', () => {
    expect(
      validateItemDraft(draft({ targetValue: '12', lowerLimit: '9', upperLimit: '11' }), []),
    ).toEqual({});
  });
});

describe('hasInvalidItemDraft', () => {
  it('모두 온전하면 거짓이다', () => {
    expect(hasInvalidItemDraft(saved())).toBe(false);
  });

  it('서버가 준 목록에 이미 중복 코드가 있으면 참이다', () => {
    const list = saved();
    list[1] = { ...list[1]!, inspectionItemCode: list[0]!.inspectionItemCode };

    expect(hasInvalidItemDraft(list)).toBe(true);
  });

  it('값이 어긋난 행이 섞여 있으면 참이다', () => {
    expect(hasInvalidItemDraft([...saved(), draft({ inspectionItemName: '' })])).toBe(true);
  });

  it('경고만 있는 목록은 거짓이다', () => {
    expect(
      hasInvalidItemDraft([draft({ targetValue: '12', lowerLimit: '9', upperLimit: '11' })]),
    ).toBe(false);
  });
});
