import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { toPlantDateTimeParts } from '../../patterns/plant-time';
import type {
  ConsumptionBlockCode,
  IssuedLotRow,
  WorkOrderCloseAdjustmentKind,
  WorkOrderCloseFact,
  WorkOrderFinalClosePreview,
  WorkOrderFinalClosePreviewMaterial,
  WorkOrderWipReconcile,
} from './queries';

const t = messages.workOrderClose.finalClose;

export const NOT_FINALIZED_STATUS_FILTER = 'CLOSED:NOT_FINALIZED';

export const CONSUMPTION_MISMATCH_STATUS_FILTER = 'CLOSED:CONSUMPTION_MISMATCH';

export const CANCELLED_CONSUMPTION_MISMATCH_STATUS_FILTER = 'CANCELLED:CONSUMPTION_MISMATCH';

const SETTLED_STATUS_CODES: readonly string[] = ['CLOSED', 'CANCELLED'];

export const statusCodeOf = (token: string): string => token.split(':')[0] ?? token;

export const isConsumptionMismatchToken = (token: string): boolean =>
  token === CONSUMPTION_MISMATCH_STATUS_FILTER ||
  token === CANCELLED_CONSUMPTION_MISMATCH_STATUS_FILTER;

export const isConsumptionMismatchView = (statusCode: string): boolean =>
  statusCode.split(',').some(isConsumptionMismatchToken);

export const isSettledStatusView = (statusCode: string): boolean =>
  statusCode.split(',').every((token) => SETTLED_STATUS_CODES.includes(statusCodeOf(token)));

export const isClosedStatusView = (statusCode: string): boolean =>
  statusCode === 'CLOSED' ||
  statusCode === NOT_FINALIZED_STATUS_FILTER ||
  statusCode === CONSUMPTION_MISMATCH_STATUS_FILTER;

export const toStatusQuery = (
  statusCode: string,
): { statusCode: string; finalized?: boolean; consumptionMismatch?: boolean } => {
  const tokens = statusCode.split(',');
  const codes = tokens.map(statusCodeOf).join(',');
  if (tokens.some(isConsumptionMismatchToken))
    return { statusCode: codes, finalized: false, consumptionMismatch: true };
  if (tokens.includes(NOT_FINALIZED_STATUS_FILTER)) return { statusCode: codes, finalized: false };
  return { statusCode };
};

const qtyFormat = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 6 });

export const formatQtyNumber = (qty: number): string => qtyFormat.format(qty);

export const formatFinalCloseQty = (qty: number, uomCode: string): string =>
  t.values.qty(qtyFormat.format(qty), uomCode);

export type JudgementTone = 'success' | 'warning' | 'error' | 'idle';

export const isWithinTolerance = (material: WorkOrderFinalClosePreviewMaterial): boolean =>
  material.judgement === 'SHORTAGE' &&
  material.diffQty !== null &&
  (material.toleranceQty ?? 0) > 0 &&
  -material.diffQty <= (material.toleranceQty ?? 0) + 1e-9;

export const judgementOf = (
  material: WorkOrderFinalClosePreviewMaterial,
): { text: string; tone: JudgementTone } => {
  const diff = Math.abs(material.diffQty ?? 0);
  switch (material.judgement) {
    case 'MATCH':
      return { text: t.judgements.MATCH, tone: 'success' };
    case 'SURPLUS':
      return { text: t.judgements.SURPLUS(formatQtyNumber(diff)), tone: 'warning' };
    case 'SHORTAGE':
      return isWithinTolerance(material)
        ? { text: t.judgements.SHORTAGE_WITHIN_TOLERANCE(formatQtyNumber(diff)), tone: 'idle' }
        : { text: t.judgements.SHORTAGE(formatQtyNumber(diff)), tone: 'error' };
    case 'UOM_UNCONVERTIBLE':
      return { text: t.judgements.UOM_UNCONVERTIBLE, tone: 'error' };
    case 'NOT_RECONCILED':
      return { text: t.judgements.NOT_RECONCILED, tone: 'idle' };
  }
};

export const lotsOfMaterial = (lots: readonly IssuedLotRow[], itemId: number): IssuedLotRow[] =>
  lots
    .filter((lot) => lot.itemId === itemId)
    .sort((left, right) => {
      const l =
        left.lastIssuedAt === undefined ? Number.POSITIVE_INFINITY : Date.parse(left.lastIssuedAt);
      const r =
        right.lastIssuedAt === undefined
          ? Number.POSITIVE_INFINITY
          : Date.parse(right.lastIssuedAt);
      if (l !== r) return r - l;
      return left.lotNo < right.lotNo ? -1 : left.lotNo > right.lotNo ? 1 : 0;
    });

// 재공에서 바로 투입받은 생산 LOT 만 되돌림으로 처리한다 — 서버가 그 LOT 에만 productionLotReturnableQty 를 싣는다.
// 창고에서 출고받은 생산 LOT(반제품)은 자재 LOT 처럼 반납·폐기·이관한다(omf-all-around#513).
export const isInProcessProductionLot = (lot: IssuedLotRow): boolean =>
  lot.lotTypeCode === 'PRODUCTION' && lot.productionLotReturnableQty !== undefined;

export const needsInputConfirm = (lot: IssuedLotRow): boolean =>
  !isInProcessProductionLot(lot) && lot.inputRequired && lot.inputState === 'NONE';

export type LotRowAction = Extract<
  WorkOrderCloseAdjustmentKind,
  'INPUT_CONFIRM' | 'FIELD_RETURN' | 'SCRAP' | 'PRODUCTION_LOT_RETURN'
>;

export const lotActionsOf = (
  lot: IssuedLotRow,
  material: WorkOrderFinalClosePreviewMaterial,
): LotRowAction[] => {
  if (isInProcessProductionLot(lot)) return lot.remainingQty > 0 ? ['PRODUCTION_LOT_RETURN'] : [];
  const confirm = needsInputConfirm(lot);
  const returnable = lot.remainingQty > 0 && (confirm || material.judgement === 'SURPLUS');
  return [
    ...(confirm ? (['INPUT_CONFIRM'] as const) : []),
    ...(returnable ? (['FIELD_RETURN', 'SCRAP'] as const) : []),
  ];
};

export const fillQtyOf = (material: WorkOrderFinalClosePreviewMaterial): number | null =>
  material.judgement === 'SHORTAGE' && material.diffQty !== null && material.diffQty < 0
    ? -material.diffQty
    : null;

export const isExpandedByDefault = (
  material: WorkOrderFinalClosePreviewMaterial,
  lots: readonly IssuedLotRow[],
): boolean =>
  material.judgement === 'SURPLUS' ||
  lots.some((lot) => lot.itemId === material.itemId && needsInputConfirm(lot));

export const fieldReturnAvailableOf = (lot: IssuedLotRow): number =>
  Math.max(0, lot.issuedQty - lot.fieldReturnQty - lot.scrappedQty);

export const scrapAvailableOf = (lot: IssuedLotRow): number => Math.max(0, lot.remainingQty);

export const lotReturnAvailableOf = (lot: IssuedLotRow): number =>
  Math.max(0, lot.productionLotReturnableQty ?? 0);

export const lotReturnQtyTextOf = (lot: IssuedLotRow): string => {
  const available = lotReturnAvailableOf(lot);
  const leftover = Math.min(lot.leftoverQty ?? available, available);
  return leftover > 0 ? String(Number(leftover.toFixed(6))) : '';
};

export interface ReconcileBlockerBanner {
  code: ConsumptionBlockCode;
  title: string;
  lines: string[];
}

export const wipReconcileOf = (preview: WorkOrderFinalClosePreview): WorkOrderWipReconcile | null =>
  preview.wipReconcile ?? null;

export const wipDiffOf = (
  wip: WorkOrderWipReconcile,
): { text: string; tone: JudgementTone } | null => {
  if (!wip.target) return null;
  if (wip.shortageQty > 0)
    return { text: t.wipReconcile.shortage(formatQtyNumber(wip.shortageQty)), tone: 'error' };
  const over = Number((wip.wipInputQty - wip.producedQty).toFixed(6));

  return over > 0
    ? { text: t.wipReconcile.over(formatQtyNumber(over)), tone: 'success' }
    : { text: t.wipReconcile.match, tone: 'success' };
};

export const wipInputDefaultQty = (shortageQty: number, remainingQty: number): number =>
  shortageQty > 0 ? Math.min(shortageQty, remainingQty) : remainingQty;

const toWipBlockerBanner = (preview: WorkOrderFinalClosePreview): ReconcileBlockerBanner | null => {
  const wip = wipReconcileOf(preview);
  if (wip === null || !preview.blockers.includes('WIP_INPUT_SHORTAGE')) return null;
  const qtyText = formatFinalCloseQty(wip.shortageQty, wip.uomCode);

  return {
    code: 'WIP_INPUT_SHORTAGE',
    title: t.wipReconcile.blockerTitle(qtyText),
    lines: [
      t.wipReconcile.blockerDetail(qtyText),
      ...(wip.uomUnconvertible === true ? [t.wipReconcile.unconvertible] : []),
    ],
  };
};

export const isReturnNotReceived = (lot: IssuedLotRow): boolean =>
  lot.fieldReturnQty - lot.warehouseReturnQty > 1e-9;

const toReturnBlockerBanner = (
  preview: WorkOrderFinalClosePreview,
): ReconcileBlockerBanner | null => {
  if (!preview.blockers.includes('RETURN_NOT_RECEIVED')) return null;
  const serverLotNos: readonly string[] | undefined = preview.returnNotReceivedLotNos;
  const lotNos = serverLotNos ?? preview.lots.filter(isReturnNotReceived).map((lot) => lot.lotNo);

  return {
    code: 'RETURN_NOT_RECEIVED',
    title: t.reconcileBlockers.returnTitle,
    lines: [t.reconcileBlockers.returnDetail(lotNos.join(', '))],
  };
};

const toIssueCancelBlockerBanner = (
  preview: WorkOrderFinalClosePreview,
): ReconcileBlockerBanner | null => {
  if (!preview.blockers.includes('ISSUE_CANCEL_PENDING')) return null;
  const lotNos: readonly string[] | undefined = preview.issueCancelPendingLotNos;

  return {
    code: 'ISSUE_CANCEL_PENDING',
    title: t.reconcileBlockers.issueCancelTitle,
    lines: [t.reconcileBlockers.issueCancelDetail((lotNos ?? []).join(', '))],
  };
};

export const hasMaterialToSettle = (preview: WorkOrderFinalClosePreview): boolean =>
  !preview.trackingSystem && preview.lots.length > 0;

export const toReconcileBlockerBanners = (
  preview: WorkOrderFinalClosePreview,
  cancelled = false,
): ReconcileBlockerBanner[] => {
  const issueCancelBanner = toIssueCancelBlockerBanner(preview);
  const wipBanner = toWipBlockerBanner(preview);
  const returnBanner = toReturnBlockerBanner(preview);
  if (!preview.reconcileTarget)
    return [issueCancelBanner, returnBanner, wipBanner].filter((banner) => banner !== null);
  const banners: ReconcileBlockerBanner[] = issueCancelBanner === null ? [] : [issueCancelBanner];
  if (preview.blockers.includes('CONSUMPTION_MISMATCH')) {
    banners.push({
      code: 'CONSUMPTION_MISMATCH',
      title: cancelled ? t.cancelled.leftoverTitle : t.reconcileBlockers.mismatchTitle,
      lines: [
        cancelled ? t.cancelled.leftoverDetail : t.reconcileBlockers.mismatchDetail,
        ...preview.materials
          .filter((material) => material.judgement === 'UOM_UNCONVERTIBLE')
          .map((material) => t.reconcileBlockers.unconvertible(material.itemCode)),
      ],
    });
  }
  if (preview.blockers.includes('INPUT_UNCONFIRMED')) {
    const lotNos = preview.lots.filter(needsInputConfirm).map((lot) => lot.lotNo);
    banners.push({
      code: 'INPUT_UNCONFIRMED',
      title: t.reconcileBlockers.inputTitle,
      lines: [t.reconcileBlockers.inputDetail(lotNos.join(', '))],
    });
  }
  if (returnBanner !== null) banners.push(returnBanner);
  if (wipBanner !== null) banners.push(wipBanner);
  return banners;
};

export const toFinalCloseBlockers = (preview: WorkOrderFinalClosePreview): string[] => [
  ...(preview.openSessionCount > 0 ? [t.blockers.openSession(preview.openSessionCount)] : []),
];

export const isFinalCloseBlocked = (preview: WorkOrderFinalClosePreview): boolean =>
  toFinalCloseBlockers(preview).length > 0 || toReconcileBlockerBanners(preview).length > 0;

export const notTargetTextOf = (preview: WorkOrderFinalClosePreview): string | null => {
  if (preview.reconcileTarget) return null;
  return preview.trackingSystem ? t.notTarget.tracking : t.notTarget.legacy;
};

export const toFinalCloseSummary = (preview: WorkOrderFinalClosePreview): string[] => {
  const method = preview.trackingSystem ? t.methods.INPUT : t.methods.ISSUE;
  const tableItemIds = new Set(
    preview.materials
      .filter((material) => material.judgement !== 'NOT_RECONCILED')
      .map((material) => material.itemId),
  );
  const lotCount = preview.lots.filter((lot) => tableItemIds.has(lot.itemId)).length;
  const productionLots = preview.productionLots.map((lot) => lot.lotNo).join('·'); // ui-check-ignore: C-13 승인 시안·화면 노트 문구(017 screens/W-02-05)
  const lines =
    preview.productionLots.length === 0
      ? [t.dialog.noProductionLots]
      : lotCount === 0
        ? [t.dialog.nothingToLink(productionLots)]
        : [t.dialog.summary(method, lotCount, productionLots)];
  for (const material of preview.materials) {
    if (material.judgement === 'NOT_RECONCILED') lines.push(t.dialog.semi(material.itemCode));
  }
  return lines;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const dateValue = (date: string): number => Date.parse(`${date}T00:00:00Z`);

export const autoFinalizeText = (
  closedAt: string | null,
  autoFinalizeOn: string | null,
): string | null => {
  if (autoFinalizeOn === null) return null;
  const shown = autoFinalizeOn.slice(5);
  const closedDate = toPlantDateTimeParts(closedAt)?.date ?? null;
  if (closedDate === null) return t.autoDateOnly(shown);
  const days = Math.round((dateValue(autoFinalizeOn) - dateValue(closedDate)) / DAY_MS) - 1;
  return Number.isInteger(days) && days >= 0 ? t.auto(days, shown) : t.autoDateOnly(shown);
};

export const autoFinalizeBlockedText = (
  autoFinalizeOn: string | null,
  withWip = false,
): string | null =>
  autoFinalizeOn === null
    ? null
    : withWip
      ? t.autoBlockedWip(autoFinalizeOn.slice(5))
      : t.autoBlocked(autoFinalizeOn.slice(5));

export const autoFinalizeBlockedByText = (
  autoFinalizeOn: string | null,
  banners: readonly ReconcileBlockerBanner[],
): string | null =>
  autoFinalizeOn !== null && banners.length === 0
    ? t.autoBlockedSession(autoFinalizeOn.slice(5))
    : autoFinalizeOn !== null && banners.every((banner) => banner.code === 'RETURN_NOT_RECEIVED')
      ? t.autoBlockedReturn(autoFinalizeOn.slice(5))
      : autoFinalizeOn !== null && banners.every((banner) => banner.code === 'ISSUE_CANCEL_PENDING')
        ? t.autoBlockedIssueCancel(autoFinalizeOn.slice(5))
        : autoFinalizeBlockedText(
            autoFinalizeOn,
            banners.some((banner) => banner.code === 'WIP_INPUT_SHORTAGE'),
          );

export const finalizedByText = (fact: WorkOrderCloseFact): string => {
  const method = fact.finalizeMethodCode ?? null;
  const name = fact.finalizedByName ?? null;
  if (name !== null && name.trim() !== '') return name;
  if (method === 'AUTO' || method === 'TRACKING' || method === 'LEGACY') return t.done.by[method];
  return t.done.unknown;
};

const FINALIZE_ERROR_CODES = [
  'ALREADY_FINALIZED',
  'OPEN_SESSION_EXISTS',
  'FINAL_CLOSE_BLOCKED',
] as const;
type FinalizeErrorCode = (typeof FINALIZE_ERROR_CODES)[number];

const isFinalizeErrorCode = (code: string | undefined): code is FinalizeErrorCode =>
  FINALIZE_ERROR_CODES.some((known) => known === code);

export const finalizeErrorCodeOf = (error: ApiError): string | undefined => {
  if (error.kind === 'conflict' || error.kind === 'http') return error.code;
  if (error.kind === 'validation' || error.kind === 'stateLocked') return error.errors[0]?.code;
  return undefined;
};

export const finalizeErrorText = (error: ApiError): string => {
  const server =
    error.kind === 'validation' || error.kind === 'stateLocked'
      ? error.errors
          .map((item) => item.message)
          .filter((message) => message !== '')
          .join(' ')
      : error.kind === 'network'
        ? ''
        : (error.message ?? '');
  if (server.trim() !== '') return server;
  const code = finalizeErrorCodeOf(error);
  return isFinalizeErrorCode(code) ? t.errors[code] : t.errors.failed;
};

export const isFinalizeConflict = (error: ApiError): boolean =>
  isFinalizeErrorCode(finalizeErrorCodeOf(error)) ||
  (error.kind !== 'network' && error.status === 409);

export const adjustmentErrorCodeOf = finalizeErrorCodeOf;

export const isStockUnconfirmed = (error: ApiError): boolean =>
  adjustmentErrorCodeOf(error) === 'STOCK_UNCONFIRMED';

export const adjustmentErrorText = (error: ApiError, fallback: string): string => {
  const server =
    error.kind === 'validation' || error.kind === 'stateLocked'
      ? error.errors
          .map((item) => item.message)
          .filter((message) => message !== '')
          .join(' ')
      : error.kind === 'network'
        ? ''
        : (error.message ?? '');
  return server.trim() === '' ? fallback : server;
};
