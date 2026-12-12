import { describe, expect, it } from 'vitest';

import {
  cancelResourceOf,
  cancelTargetOf,
  describeDisabledTypes,
  DOCUMENT_TYPES,
  documentTypeName,
  findDocumentType,
  findSelectableDocumentType,
  isDocumentTypeListPending,
  subTypeGroupOf,
  toDocumentTypeOptions,
} from './document-types';
import { documentTypeFixtures } from './fixtures';

describe('DOCUMENT_TYPES — 고정 OpenAPI 목록', () => {
  it('계약이 닫은 9종을 담는다', () => {
    expect(DOCUMENT_TYPES.map((entry) => entry.code)).toEqual([
      'PURCHASE_ORDER',
      'INBOUND_RECEIPT',
      'GOODS_RECEIPT',
      'MATERIAL_ISSUE_REQUEST',
      'PICKING_ORDER',
      'STOCK_TRANSFER',
      'SUBCONTRACT_ISSUE',
      'SUBCONTRACT_RECEIPT',
      'GOODS_ISSUE',
    ]);
  });

  it('더 이상 값 목록 대기로 판정하지 않는다', () => {
    expect(isDocumentTypeListPending(DOCUMENT_TYPES)).toBe(false);
  });

  it('채운 표를 넘기면 판정이 뒤집힌다', () => {
    expect(isDocumentTypeListPending(documentTypeFixtures)).toBe(false);
  });
});

describe('findDocumentType', () => {
  it('표에 있는 코드의 줄을 준다', () => {
    expect(findDocumentType('GOODS_ISSUE', documentTypeFixtures)?.label).toBe('합성 유형 나');
  });

  it('표에 없는 코드는 null이다', () => {
    expect(findDocumentType('SYN_DOC_TYPE_Z', documentTypeFixtures)).toBeNull();
  });

  it('고정 표에서 발주 유형을 찾는다', () => {
    expect(findDocumentType('PURCHASE_ORDER', DOCUMENT_TYPES)?.code).toBe('PURCHASE_ORDER');
  });
});

describe('findSelectableDocumentType', () => {
  it('고를 수 있는 유형은 그대로 준다', () => {
    expect(findSelectableDocumentType('GOODS_RECEIPT', documentTypeFixtures)?.code).toBe(
      'GOODS_RECEIPT',
    );
  });

  it('고를 수 없는 유형은 null이다 — 표에 있어도 마찬가지다', () => {
    expect(findDocumentType('INBOUND_RECEIPT', documentTypeFixtures)).not.toBeNull();
    expect(findSelectableDocumentType('INBOUND_RECEIPT', documentTypeFixtures)).toBeNull();
  });

  it('표에 없는 코드도 null이다', () => {
    expect(findSelectableDocumentType('SYN_DOC_TYPE_Z', documentTypeFixtures)).toBeNull();
  });
});

describe('toDocumentTypeOptions', () => {
  it('고정 표는 9개 선택지가 된다', () => {
    expect(toDocumentTypeOptions(DOCUMENT_TYPES)).toHaveLength(9);
  });

  it('표의 차례 그대로 옮긴다', () => {
    expect(toDocumentTypeOptions(documentTypeFixtures).map((option) => option.value)).toEqual([
      'GOODS_RECEIPT',
      'GOODS_ISSUE',
      'INBOUND_RECEIPT',
    ]);
  });

  it('고를 수 없는 유형을 목록에 두되 비활성한다', () => {
    const options = toDocumentTypeOptions(documentTypeFixtures);

    expect(options[2]?.disabled).toBe(true);
    expect(options[0]?.disabled).toBeUndefined();
    expect(options[1]?.disabled).toBeUndefined();
  });
});

describe('describeDisabledTypes', () => {
  it('막힌 유형이 없으면 안내를 만들지 않는다', () => {
    expect(
      describeDisabledTypes([
        { code: 'PURCHASE_ORDER', label: '가', cancelResource: null, disabledReason: null },
      ]),
    ).toBeUndefined();
  });

  it('고정 표에는 막힌 유형 안내가 없다', () => {
    expect(describeDisabledTypes(DOCUMENT_TYPES)).toBeUndefined();
  });

  it('막힌 유형의 이름과 사유를 함께 낸다', () => {
    const note = describeDisabledTypes(documentTypeFixtures);

    expect(note).toContain('합성 유형 다');
    expect(note).toContain('이 유형에는 상태 컬럼이 없어 진행현황을 볼 수 없습니다');
    expect(note).not.toContain('합성 유형 가');
  });

  it('막힌 유형이 둘이면 경계가 보이게 가른다', () => {
    const note = describeDisabledTypes([
      { code: 'PURCHASE_ORDER', label: '가', cancelResource: null, disabledReason: '사유 하나' },
      { code: 'GOODS_RECEIPT', label: '나', cancelResource: null, disabledReason: '사유 둘' },
    ]);

    expect(note).toBe('가: 사유 하나 · 나: 사유 둘');
  });
});

describe('cancelResourceOf', () => {
  it('고정 표에서 입고 취소 리소스를 얻는다', () => {
    expect(cancelResourceOf('GOODS_RECEIPT', DOCUMENT_TYPES)).toBe('goods-receipts');
  });

  it('표를 채우면 그 유형의 리소스를 낸다', () => {
    expect(cancelResourceOf('GOODS_ISSUE', documentTypeFixtures)).toBe('goods-receipts');
  });

  it('취소 리소스가 없는 유형은 null이다', () => {
    expect(cancelResourceOf('GOODS_RECEIPT', documentTypeFixtures)).toBeNull();
  });

  it('표에 없는 코드는 null이다', () => {
    expect(cancelResourceOf('SYN_DOC_TYPE_ZZ', documentTypeFixtures)).toBeNull();
  });

  it('고를 수 없는 유형은 리소스가 있어도 null이다', () => {
    expect(findDocumentType('INBOUND_RECEIPT', documentTypeFixtures)?.cancelResource).toBe(
      'goods-issues',
    );
    expect(cancelResourceOf('INBOUND_RECEIPT', documentTypeFixtures)).toBeNull();
  });
});

describe('cancelTargetOf', () => {
  it('고를 수 있고 취소 가능한 유형이면 유형 코드와 잠금 조회 리소스를 함께 낸다', () => {
    expect(cancelTargetOf('GOODS_RECEIPT', DOCUMENT_TYPES)).toEqual({
      documentTypeCode: 'GOODS_RECEIPT',
      resource: 'goods-receipts',
    });
  });

  it('취소 리소스가 없거나 고를 수 없는 유형이면 null이다', () => {
    expect(cancelTargetOf('GOODS_RECEIPT', documentTypeFixtures)).toBeNull();
    expect(cancelTargetOf('INBOUND_RECEIPT', documentTypeFixtures)).toBeNull();
  });
});

describe('documentTypeName', () => {
  it('출고 전표는 「출고」, 출고 요청은 「출고 요청」이다', () => {
    expect(documentTypeName('GOODS_ISSUE')).toBe('출고');
    expect(documentTypeName('MATERIAL_ISSUE_REQUEST')).toBe('출고 요청');
  });

  it('선택지에도 코드가 아니라 이름이 나온다', () => {
    const labels = toDocumentTypeOptions(DOCUMENT_TYPES).map((option) => option.label);

    expect(labels).toContain('출고');
    expect(labels).not.toContain('GOODS_ISSUE');
  });

  it('표에 없는 유형은 코드를 그대로 보인다', () => {
    expect(documentTypeName('SHIPMENT')).toBe('SHIPMENT');
  });
});

describe('subTypeGroupOf', () => {
  it('입고 계열은 RECEIPT_TYPE, 출고 계열은 ISSUE_TYPE, 그 밖은 없다', () => {
    expect(subTypeGroupOf('GOODS_RECEIPT')).toBe('RECEIPT_TYPE');
    expect(subTypeGroupOf('SUBCONTRACT_RECEIPT')).toBe('RECEIPT_TYPE');
    expect(subTypeGroupOf('GOODS_ISSUE')).toBe('ISSUE_TYPE');
    expect(subTypeGroupOf('SUBCONTRACT_ISSUE')).toBe('ISSUE_TYPE');
    expect(subTypeGroupOf('PURCHASE_ORDER')).toBeNull();
  });
});
