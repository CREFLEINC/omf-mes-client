import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import {
  PLACEHOLDER_APPROVAL_TYPE_CODES,
  approvalTypeLabelOf,
  codeNote,
  codePlaceholder,
  toApprovalTypeOptions,
} from './code-options';

describe('PLACEHOLDER_APPROVAL_TYPE_CODES', () => {
  it('고정 OpenAPI의 승인 유형에서 IQC 생략(#353 폐지)과 생산 실적 정정(승인 없음)을 뺀 8종을 담는다', () => {
    expect(PLACEHOLDER_APPROVAL_TYPE_CODES).toHaveLength(8);
    expect(PLACEHOLDER_APPROVAL_TYPE_CODES).toContain('STOCK_DIRECT_REGISTRATION');
    expect(PLACEHOLDER_APPROVAL_TYPE_CODES).not.toContain('PRODUCTION_RESULT_CORRECT');
    expect(PLACEHOLDER_APPROVAL_TYPE_CODES).not.toContain('IQC_SKIP');
    expect(PLACEHOLDER_APPROVAL_TYPE_CODES).not.toContain('PQC_SKIP');
  });
});

describe('toApprovalTypeOptions', () => {
  it('고정 목록은 8개 선택지가 된다', () => {
    expect(toApprovalTypeOptions(PLACEHOLDER_APPROVAL_TYPE_CODES)).toHaveLength(8);
  });

  it('값은 코드 그대로, 라벨은 사람이 읽는 이름이다(#353)', () => {
    expect(toApprovalTypeOptions(['GOODS_ISSUE_DISPOSAL', 'INVENTORY_ADJUSTMENT'])).toEqual([
      { value: 'GOODS_ISSUE_DISPOSAL', label: '폐기 출고' },
      { value: 'INVENTORY_ADJUSTMENT', label: '재고 조정' },
    ]);
  });

  it('이름이 없는 코드는 코드 그대로 보인다', () => {
    expect(approvalTypeLabelOf('UNKNOWN_TYPE')).toBe('UNKNOWN_TYPE');
    expect(approvalTypeLabelOf('PURCHASE_ORDER')).toBe('P/O');
  });

  it('차례를 바꾸지 않는다', () => {
    expect(
      toApprovalTypeOptions(['INVENTORY_ADJUSTMENT', 'GOODS_ISSUE_DISPOSAL']).map((o) => o.value),
    ).toEqual(['INVENTORY_ADJUSTMENT', 'GOODS_ISSUE_DISPOSAL']);
  });
});

describe('codeNote · codePlaceholder', () => {
  it('선택지가 비어 있으면 왜 비었는지 밝힌다', () => {
    expect(codeNote([])).toBe(messages.pendingCode.note);
    expect(codePlaceholder()).toBe(messages.pendingCode.placeholder);
  });

  it('선택지가 차면 안내를 거둔다', () => {
    expect(codeNote(toApprovalTypeOptions(['GOODS_ISSUE_DISPOSAL']))).toBeUndefined();
  });
});
