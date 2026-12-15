import type { DirectRegistrationLot } from './direct-lots';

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
  labelQty: overrides.labelQty ?? overrides.qty ?? 500,
  labelQtyChanged: false,
  uomCode: 'EA',
  registrationNo: 'SDR-SYN-0001',
  manufacturedOn: null,
  place: 'WH-SYN / A-01',
  warehouseCode: 'WH-SYN',
  locationCode: 'WH-SYN-A01',
  locationAliasName: 'A-01',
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
