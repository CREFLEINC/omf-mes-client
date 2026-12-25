import type {
  StockReinstatementCreateForward,
  StockReinstatementResponseForward,
  components,
} from '@omf-mes/api-client';

export type DecisionResponse = components['schemas']['DispositionDecision'];
export type NonconformanceResponse = components['schemas']['Nonconformance'];
export type LotDetailResponse = components['schemas']['LotDetailResponse'];
export type LotStatusResponse = components['schemas']['LotQualityStatus'];
export type LotHoldResponse = components['schemas']['LotHold'];
export type WarehouseResponse = components['schemas']['Warehouse'];
export type LocationResponse = components['schemas']['Location'];
export type StockReinstatementCreate = StockReinstatementCreateForward;
export type StockReinstatementResponse = StockReinstatementResponseForward;
export type PageMeta = components['schemas']['PageMeta'];

export interface DecisionView {
  dispositionDecisionId: number;
  nonconformanceId: number;
  dispositionTypeCode: DecisionResponse['dispositionTypeCode'];
  decisionQty: number;
  followUpQty: number;
  reinstateRemainingQty: number | null;
  uomId: number;
  reason: string;
  decidedAt: string;
  decidedByName: string | null;
  lotId: number | null;
  lotNo: string;
  itemId: number | null;
  itemCode: string | null;
  itemName: string | null;
}

export const toDecisionView = (data: DecisionResponse): DecisionView => ({
  dispositionDecisionId: data.dispositionDecisionId,
  nonconformanceId: data.nonconformanceId,
  dispositionTypeCode: data.dispositionTypeCode,
  decisionQty: data.decisionQty,
  followUpQty: data.followUpQty,
  reinstateRemainingQty: data.reinstateRemainingQty ?? null,
  uomId: data.uomId,
  reason: data.reason,
  decidedAt: data.decidedAt,
  decidedByName: data.decidedByName ?? null,
  lotId: data.lotId ?? null,
  lotNo: data.lotNo ?? '—',
  itemId: data.itemId ?? null,
  itemCode: data.itemCode ?? null,
  itemName: data.itemName ?? null,
});

export interface SelectOption {
  value: string;
  label: string;
}

export const displayItemCode = (decision: DecisionView): string => decision.itemCode || '—';

export const displayItemName = (decision: DecisionView): string => decision.itemName || '—';

export const isConcession = (decision: Pick<DecisionView, 'dispositionTypeCode'>): boolean =>
  decision.dispositionTypeCode === 'CONCESSION';

export const isRework = (decision: Pick<DecisionView, 'dispositionTypeCode'>): boolean =>
  decision.dispositionTypeCode === 'REWORK';

export const skipsHoldRelease = (decision: Pick<DecisionView, 'dispositionTypeCode'>): boolean =>
  isConcession(decision) || isRework(decision);

export const remainingDecisionQty = (
  decision: Pick<DecisionView, 'decisionQty' | 'followUpQty' | 'reinstateRemainingQty'>,
): number =>
  Math.max(0, decision.reinstateRemainingQty ?? decision.decisionQty - decision.followUpQty);

export const remainingDays = (expiryDate: string | null, now: Date): number | null => {
  if (expiryDate === null) return null;
  const expiry = new Date(`${expiryDate}T00:00:00`);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.ceil((expiry.getTime() - today.getTime()) / 86_400_000);
};

export const expectedWarehouseType = (itemTypeCode: string): 'MATERIAL' | 'PRODUCT' | null =>
  itemTypeCode === 'RAW_MATERIAL' || itemTypeCode === 'SUBSIDIARY_MATERIAL'
    ? 'MATERIAL'
    : itemTypeCode === 'FINISHED'
      ? 'PRODUCT'
      : null;
