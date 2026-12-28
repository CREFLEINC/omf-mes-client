import type { components, GoodsIssueListed } from '@omf-mes/api-client';
import { formatPlantDateTime } from '../../patterns/plant-time';

type DispositionDecisionResponse = components['schemas']['DispositionDecision'];
type PartnerResponse = components['schemas']['Partner'];
type GoodsIssueLine = components['schemas']['GoodsIssueLine'];

export interface DisposalTarget {
  dispositionDecisionId: number;
  nonconformanceId: number;
  nonconformanceNo: string | null;
  dispositionTypeCode: string;
  decisionQty: number;
  uomId: number;
  reason: string;
  decidedByName: string | null;
  decidedAt: string;
  lotId: number | null;
  lotNo: string | null;
  itemId: number | null;
}

export const toDisposalTarget = (data: DispositionDecisionResponse): DisposalTarget => ({
  dispositionDecisionId: data.dispositionDecisionId,
  nonconformanceId: data.nonconformanceId,
  nonconformanceNo: data.nonconformanceNo ?? null,
  dispositionTypeCode: data.dispositionTypeCode,
  decisionQty: data.decisionQty,
  uomId: data.uomId,
  reason: data.reason,
  decidedByName: data.decidedByName ?? null,
  decidedAt: data.decidedAt,
  lotId: data.lotId ?? null,
  lotNo: data.lotNo ?? null,
  itemId: data.itemId ?? null,
});

export interface IssueRow {
  goodsIssueId: number;
  goodsIssueNo: string;
  sourceDocumentTypeCode: GoodsIssueListed['sourceDocumentTypeCode'];
  sourceDocumentId: number;
  issuedAt: string;
  statusCode: string;
  reasonCode: string | null;
  approvalRequestId: number | null;
  approvalStatusCode: string | null;
  lines: readonly GoodsIssueLine[];
}

export const toIssueRow = (data: GoodsIssueListed): IssueRow => ({
  goodsIssueId: data.goodsIssueId,
  goodsIssueNo: data.goodsIssueNo,
  sourceDocumentTypeCode: data.sourceDocumentTypeCode,
  sourceDocumentId: data.sourceDocumentId,
  issuedAt: data.issuedAt,
  statusCode: data.statusCode,
  reasonCode: data.reasonCode ?? null,
  approvalRequestId: data.approvalRequestId ?? null,
  approvalStatusCode: data.approvalStatusCode ?? null,
  lines: data.lines ?? [],
});

export const isProductDisposal = (row: IssueRow): boolean =>
  row.sourceDocumentTypeCode === 'DISPOSITION_DECISION';

export const formatDateTime = (value: string): string => {
  return formatPlantDateTime(value) ?? value;
};

export interface DisposalPartner {
  partnerId: number;
  label: string;
}

export const toDisposalPartner = (data: PartnerResponse): DisposalPartner => ({
  partnerId: data.partnerId,
  label: `${data.partnerCode} · ${data.partnerName}`,
});

export const totalQtyOf = (targets: readonly DisposalTarget[]): number | null => {
  if (targets.length === 0) return 0;

  const [first] = targets;
  if (first === undefined) return 0;
  if (targets.some((target) => target.uomId !== first.uomId)) return null;

  return targets.reduce((sum, target) => sum + target.decisionQty, 0);
};

/** 한 전표의 출고 줄 수량을 단위별로 더한다 — LOT 이 여럿이면 줄도 여럿이다. */
export const lineQtysOf = (
  lines: readonly GoodsIssueLine[],
): { uomId: number; issueQty: number }[] => {
  const byUom = new Map<number, number>();
  for (const line of lines) byUom.set(line.uomId, (byUom.get(line.uomId) ?? 0) + line.issueQty);
  return [...byUom].map(([uomId, issueQty]) => ({ uomId, issueQty }));
};

export const quotedReason = (targets: readonly DisposalTarget[]): string => {
  const reasons = [
    ...new Set(targets.map((target) => target.reason.trim()).filter((r) => r !== '')),
  ];
  return reasons.join('\n');
};
