import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import {
  CODE_FIELD_NAMES,
  CODE_MAX,
  RETURN_FORM_FIELDS,
  returnBlockReason,
  validateReturnDraft,
  type ReturnGateInput,
} from './validation';
import { EMPTY_RETURN_DRAFT, type ReturnDraft } from './types';

const t = messages.supplierReturn;

const FILLED: ReturnDraft = {
  supplier: '9901',
  codes: {
    issueType: 'SAMPLE_ISSUE_TYPE_A',
    sourceDocumentType: 'SAMPLE_SOURCE_TYPE_A',
    destinationType: 'SAMPLE_DESTINATION_TYPE_A',
    reason: 'SAMPLE_REASON_A',
  },
  issuedDate: '2026-08-06',
  issuedTime: '09:12',
  replacementExpected: false,
  sendToErp: true,
  remarks: '',
};

const gate = (overrides: Partial<ReturnGateInput> = {}): ReturnGateInput => ({
  isCodeListPending: false,
  draft: FILLED,
  selection: { kind: 'ready' },
  ...overrides,
});

describe('returnBlockReason — 「반품 처리」를 열지 말지 가른다', () => {
  it('전부 갖춰지면 막지 않는다', () => {
    expect(returnBlockReason(gate())).toBeNull();
  });

  it('필수 코드의 값 목록 자체가 없으면 그 사정을 사유로 낸다', () => {
    expect(returnBlockReason(gate({ isCodeListPending: true }))).toBe(
      t.actionReasons.codeListPending,
    );
  });

  it('값 목록이 없으면 다른 사유보다 그 사정이 앞선다', () => {
    const reason = returnBlockReason(gate({ isCodeListPending: true, draft: EMPTY_RETURN_DRAFT }));

    expect(reason).toBe(t.actionReasons.codeListPending);
    expect(reason).not.toBe(t.actionReasons.needsSupplier);
  });

  it('줄 판정이 막혀 있으면 그 사유를 그대로 낸다', () => {
    expect(
      returnBlockReason(gate({ selection: { kind: 'blocked', reason: t.reasons.selectNone } })),
    ).toBe(t.reasons.selectNone);
  });

  it('줄 판정이 막혀 있으면 반품 정보가 비어 있어도 줄 사유가 앞선다', () => {
    expect(
      returnBlockReason(
        gate({
          draft: EMPTY_RETURN_DRAFT,
          selection: { kind: 'blocked', reason: t.reasons.selectQtyMissing },
        }),
      ),
    ).toBe(t.reasons.selectQtyMissing);
  });

  it('공급사를 고르지 않으면 막는다', () => {
    expect(returnBlockReason(gate({ draft: { ...FILLED, supplier: '' } }))).toBe(
      t.actionReasons.needsSupplier,
    );
  });

  it.each([
    ['issueType' as const],
    ['sourceDocumentType' as const],
    ['destinationType' as const],
    ['reason' as const],
  ])('%s가 공백만이면 막는다', (key) => {
    expect(
      returnBlockReason(gate({ draft: { ...FILLED, codes: { ...FILLED.codes, [key]: '   ' } } })),
    ).toBe(t.actionReasons.needsCodes);
  });

  it('코드 넷 중 하나만 비어도 막는다', () => {
    expect(
      returnBlockReason(gate({ draft: { ...FILLED, codes: { ...FILLED.codes, reason: '' } } })),
    ).toBe(t.actionReasons.needsCodes);
  });

  it('반품 사유를 계약 필수와 같은 무게로 막는다', () => {
    expect(
      returnBlockReason(gate({ draft: { ...FILLED, codes: { ...FILLED.codes, reason: '' } } })),
    ).not.toBeNull();
  });

  it('출고 일자를 고르지 않으면 막는다', () => {
    expect(returnBlockReason(gate({ draft: { ...FILLED, issuedDate: '' } }))).toBe(
      t.actionReasons.needsIssuedDate,
    );
  });

  it('출고 시각이 비면 막는다', () => {
    expect(returnBlockReason(gate({ draft: { ...FILLED, issuedTime: '' } }))).toBe(
      t.actionReasons.needsIssuedTime,
    );
  });

  it('비고가 비어 있어도 막지 않는다', () => {
    expect(returnBlockReason(gate({ draft: { ...FILLED, remarks: '' } }))).toBeNull();
  });

  it('ERP 송신을 끄거나 대체입고 예정을 켜도 막지 않는다', () => {
    expect(
      returnBlockReason(
        gate({ draft: { ...FILLED, sendToErp: false, replacementExpected: true } }),
      ),
    ).toBeNull();
  });
});

describe('validateReturnDraft — 인라인으로 낼 오류', () => {
  it('정상 초안에는 오류가 없다', () => {
    expect(validateReturnDraft(FILLED)).toEqual({});
  });

  it('코드가 상한을 넘으면 그 칸의 오류를 낸다', () => {
    const errors = validateReturnDraft({
      ...FILLED,
      codes: { ...FILLED.codes, issueType: 'A'.repeat(CODE_MAX + 1) },
    });

    expect(errors[CODE_FIELD_NAMES.issueType]).toBe(t.errors.codeTooLong(CODE_MAX));
  });

  it('상한과 같은 길이는 막지 않는다', () => {
    expect(
      validateReturnDraft({
        ...FILLED,
        codes: { ...FILLED.codes, issueType: 'A'.repeat(CODE_MAX) },
      }),
    ).toEqual({});
  });

  it('앞뒤 공백을 뗀 길이로 잰다', () => {
    expect(
      validateReturnDraft({
        ...FILLED,
        codes: { ...FILLED.codes, issueType: `  ${'A'.repeat(CODE_MAX)}  ` },
      }),
    ).toEqual({});
  });

  it('코드 넷 모두를 잰다', () => {
    const long = 'A'.repeat(CODE_MAX + 1);
    const errors = validateReturnDraft({
      ...FILLED,
      codes: {
        issueType: long,
        sourceDocumentType: long,
        destinationType: long,
        reason: long,
      },
    });

    expect(Object.keys(errors).sort()).toEqual(Object.values(CODE_FIELD_NAMES).sort());
  });
});

describe('RETURN_FORM_FIELDS — 서버 오류를 인라인으로 낼지 가른다', () => {
  it('코드 넷과 공급사·출고 일시·비고를 담는다', () => {
    expect([...RETURN_FORM_FIELDS].sort()).toEqual(
      [
        'destinationId',
        'destinationTypeCode',
        'issuedAt',
        'issueTypeCode',
        'reasonCode',
        'remarks',
        'sourceDocumentTypeCode',
      ].sort(),
    );
  });

  it('화면에 칸이 없는 필드는 담지 않는다', () => {
    for (const field of [
      'sourceDocumentId',
      'sourceWarehouseId',
      'businessDate',
      'occurredAt',
      'lines',
      'postImmediately',
    ]) {
      expect(RETURN_FORM_FIELDS).not.toContain(field);
    }
  });
});
