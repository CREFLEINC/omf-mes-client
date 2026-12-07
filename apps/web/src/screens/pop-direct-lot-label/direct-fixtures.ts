import type { DirectRegistrationLot } from './direct-lots';

/** 시험 전용 직접 등록 LOT(합성값). 런타임 코드는 이 모듈을 참조하지 않는다. */
export const directLot = (
  overrides: Partial<DirectRegistrationLot> = {},
): DirectRegistrationLot => ({
  lotId: 8101,
  lotNo: 'SYN-DR-M-0001',
  lotTypeCode: 'MATERIAL',
  statusCode: 'NORMAL',
  documentTypeCode: 'MATERIAL_LOT_LABEL',
  item: { itemId: 8201, itemCode: 'SYN-ITEM-M', itemName: '합성 자재' },
  qty: 500,
  /* 서버처럼 — 떼어 낸 양이 없으면 라벨 수량은 LOT 수량이다(omf-all-around#407). */
  labelQty: overrides.labelQty ?? overrides.qty ?? 500,
  labelQtyChanged: false,
  uomCode: 'EA',
  registrationNo: 'SDR-SYN-0001',
  manufacturedOn: null,
  place: 'WH-SYN / A-01',
  postedAt: '2026-12-01T01:00:00Z',
  labelIssue: null,
  ...overrides,
});

export const FAILED_ISSUE: NonNullable<DirectRegistrationLot['labelIssue']> = {
  issueCount: 1,
  lastIssueSeq: 1,
  lastPrintOutcomeCode: 'FAILED',
  lastIssuedAt: '2026-12-01T02:00:00Z',
};

export const PRINTED_ISSUE: NonNullable<DirectRegistrationLot['labelIssue']> = {
  issueCount: 2,
  lastIssueSeq: 2,
  lastPrintOutcomeCode: 'SUCCEEDED',
  lastIssuedAt: '2026-12-01T03:30:00Z',
};
