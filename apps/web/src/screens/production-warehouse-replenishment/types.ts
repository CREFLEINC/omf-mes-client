import type { ApiError, components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import type { PackageFitNote } from '../../patterns/package-fit-tip';
import { toPlantDateTimeParts } from '../../patterns/plant-time';
import { destinationLocationLabel } from '../../patterns/system-location';
import type {
  MaterialIssueRequest,
  MaterialIssueRequestDetail,
  ReplenishmentGoodsIssue,
  ReplenishmentQtySummary,
  ReplenishmentStatusCode,
} from './api-types';

const t = messages.productionWarehouseReplenishment;

type Line = components['schemas']['MaterialIssueRequestLine'];

/**
 * 화면 표시 상태(screens/W-02-12.md 「상태 표시」) — 서버 `replenishmentStatus` 를 화면 이름으로 옮긴 것.
 * `WAITING` 은 배포 실패(대기 + 실패 글)에만 쓴다.
 */
export type ReplenishmentStatus =
  'WAITING' | 'RELEASED' | 'IN_PROGRESS' | 'DONE' | 'CLOSED' | 'CANCELLED';

/** 진행 보기 상태 조건 5종(시안 순서). */
export const FILTER_STATUSES: readonly ReplenishmentStatus[] = [
  'RELEASED',
  'IN_PROGRESS',
  'DONE',
  'CLOSED',
  'CANCELLED',
];

export const STATUS_TONE: Record<
  ReplenishmentStatus,
  'info' | 'success' | 'warning' | 'idle' | 'error'
> = {
  /* 표시 색(사용자 지시 2026-12-08 · #472) — 요청 대기 · 잔량 마감 · 요청 취소 회색, 출고 대기 · 보충 진행 중 파랑, 보충 완료 초록. */
  WAITING: 'idle',
  RELEASED: 'info',
  IN_PROGRESS: 'info',
  DONE: 'success',
  CLOSED: 'idle',
  CANCELLED: 'idle',
};

export const REMAINDER_CLOSED = 'REMAINDER_CLOSED';

/** 화면 상태 ↔ 서버 `replenishmentStatus`(계약 §1). */
export const SERVER_STATUS: Record<
  Exclude<ReplenishmentStatus, 'WAITING'>,
  ReplenishmentStatusCode
> = {
  RELEASED: 'DISPATCHED',
  IN_PROGRESS: 'IN_PROGRESS',
  DONE: 'COMPLETED',
  CLOSED: 'REMAINDER_CLOSED',
  CANCELLED: 'CANCELLED',
};

const FROM_SERVER: Record<ReplenishmentStatusCode, ReplenishmentStatus> = {
  DISPATCHED: 'RELEASED',
  IN_PROGRESS: 'IN_PROGRESS',
  COMPLETED: 'DONE',
  REMAINDER_CLOSED: 'CLOSED',
  CANCELLED: 'CANCELLED',
};

/** 창고 보충 요청 한 건(화면 모양). W/O 칸은 읽지 않는다. */
export interface ReplenishmentRequestView {
  id: number;
  no: string;
  origin: string | null;
  productionWarehouseId: number | null;
  productionWarehouseName: string;
  sourceWarehouseName: string;
  destinationName: string;
  lineCount: number;
  shortage: number;
  status: ReplenishmentStatus;
  releaseFailed: boolean;
  releaseErrorText: string | null;
  /** 닫힘 사유 — 창고 보충 잔량 마감은 `REMAINDER_CLOSED`. */
  closeReasonCode: NonNullable<MaterialIssueRequest['closeReasonCode']> | null;
  closeReasonDetailCode: string | null;
  closeRemark: string | null;
  closedAt: string | null;
  remarks: string | null;
  requestedAt: string | null;
  receipt: { issuedCount: number; receivedCount: number } | null;
  /** 한 품목 요청의 요청 · 출고 · 마감 수량. 두 품목 이상이면 null. */
  qty: ReplenishmentQtySummary | null;
  goodsIssues: ReplenishmentGoodsIssue[];
  versionNo: number;
}

export interface ReplenishmentLineView {
  id: number;
  itemCode: string;
  itemName: string;
  uomCode: string;
  requested: number;
  /** 소포장 단위로 맞추기 전 필요 수량 — 맞추지 않은 줄은 null. */
  required: number | null;
  /** 요청을 맞출 때 쓴 소포장 크기 — 맞추지 않은 줄은 null. */
  packageQty: number | null;
  picked: number;
  issued: number;
  shortage: number;
}

export interface ReplenishmentDetailView {
  request: ReplenishmentRequestView;
  lines: ReplenishmentLineView[];
}

/** 대기(배포 실패)만 `displayStatus` 로 보고, 나머지는 서버 `replenishmentStatus` 를 그대로 옮긴다. */
const statusOf = (raw: MaterialIssueRequest): ReplenishmentStatus => {
  if (raw.displayStatus === 'WAITING') return 'WAITING';
  if (raw.replenishmentStatus !== null && raw.replenishmentStatus !== undefined) {
    return FROM_SERVER[raw.replenishmentStatus];
  }
  return raw.displayStatus ?? 'WAITING';
};

export const toRequestView = (raw: MaterialIssueRequest): ReplenishmentRequestView => {
  const status = statusOf(raw);
  const releaseErrorText = raw.releaseErrorText ?? null;
  return {
    id: raw.materialIssueRequestId,
    no: raw.issueRequestNo,
    origin: raw.replenishmentOriginCode ?? null,
    productionWarehouseId: raw.destinationWarehouseId ?? null,
    productionWarehouseName:
      raw.destinationWarehouseName ?? String(raw.destinationWarehouseId ?? ''),
    sourceWarehouseName: raw.sourceWarehouseName ?? String(raw.sourceWarehouseId ?? ''),
    destinationName: destinationLocationLabel(raw),
    lineCount: raw.lineCount ?? 0,
    shortage: (raw.shortageQtyTotal ?? 0) + (raw.dynamicShortageQtyTotal ?? 0),
    status,
    releaseFailed: status === 'WAITING' && releaseErrorText !== null && releaseErrorText !== '',
    releaseErrorText,
    closeReasonCode: raw.closeReasonCode ?? null,
    closeReasonDetailCode: raw.closeReasonDetailCode ?? null,
    closeRemark: raw.closeRemark ?? null,
    closedAt: raw.closedAt ?? null,
    remarks: raw.remarks ?? null,
    requestedAt: raw.releasedAt ?? null,
    receipt: raw.receiptSummary ?? null,
    qty: raw.qtySummary ?? null,
    goodsIssues: raw.goodsIssues ?? [],
    versionNo: raw.versionNo ?? 0,
  };
};

const toLineView = (raw: Line): ReplenishmentLineView => ({
  id: raw.materialIssueRequestLineId,
  itemCode: raw.itemCode ?? String(raw.itemId),
  itemName: raw.itemName ?? '',
  uomCode: raw.uomCode ?? '',
  requested: raw.requestedQty,
  required: raw.requiredQty ?? null,
  packageQty: raw.packageQty ?? null,
  picked: raw.pickedQty ?? 0,
  issued: raw.issuedQty,
  shortage: (raw.shortageQty ?? 0) + (raw.dynamicShortageQty ?? 0),
});

export const toDetailView = (raw: MaterialIssueRequestDetail): ReplenishmentDetailView => ({
  request: toRequestView(raw.materialIssueRequest),
  lines: raw.lines.map(toLineView),
});

/** 줄의 마감 양 — 잔량 마감한 요청은 미출고분이 닫혔다(요청 − 출고). */
export const lineClosedQty = (request: ReplenishmentRequestView, line: ReplenishmentLineView) =>
  request.status === 'CLOSED' ? Math.max(0, line.requested - line.issued) : 0;

/** 집었지만 출고하지 않은 양 — 있으면 잔량 마감을 잠근다(R-5, plan 확인할 것 5). */
export const pickedNotIssued = (lines: readonly ReplenishmentLineView[]): number =>
  lines.reduce((sum, line) => sum + Math.max(0, line.picked - line.issued), 0);

/** 진행이 있는가 — 출고나 피킹이 하나라도 있으면 취소 대신 잔량 마감이다. */
export const hasProgress = (
  request: ReplenishmentRequestView,
  lines: readonly ReplenishmentLineView[],
): boolean =>
  request.status === 'IN_PROGRESS' || lines.some((line) => line.issued > 0 || line.picked > 0);

/** 상세 버튼 — 진행 없음은 취소, 진행 있음은 잔량 마감, 닫힌 요청은 보기만. */
export type DetailAction = 'cancel' | 'close' | 'none';

export const detailAction = (
  request: ReplenishmentRequestView,
  lines: readonly ReplenishmentLineView[],
): DetailAction => {
  if (!['WAITING', 'RELEASED', 'IN_PROGRESS'].includes(request.status)) return 'none';
  return hasProgress(request, lines) ? 'close' : 'cancel';
};

export const statusLabel = (request: Pick<ReplenishmentRequestView, 'status'>): string =>
  t.status[request.status];

export const formatQty = (value: number): string => value.toLocaleString('ko-KR');

/**
 * 창고 표시 — 「코드 이름」(출고 창고와 같은 꼴). 생산 창고는 이름이 같은 것이 있어(S220 · S420) 코드로 가른다
 * (omf-all-around#483).
 */
export const warehouseText = (code: string | null | undefined, name: string): string =>
  code === null || code === undefined || code === '' ? name : `${code} ${name}`;

/** 코드가 없는 응답(요청 · 도착 대기)은 설정의 생산 창고 목록에서 코드를 찾는다. */
export const productionWarehouseText = (
  warehouses: readonly { warehouseId: number; warehouseCode: string }[],
  warehouseId: number | null | undefined,
  name: string,
): string =>
  warehouseText(warehouses.find((row) => row.warehouseId === warehouseId)?.warehouseCode, name);

export const qtyWithUom = (value: number, uom: string): string =>
  uom === '' ? formatQty(value) : `${formatQty(value)} ${uom}`;

/** `YYYY-MM-DD` → `MM-DD(요일)`. 요일 글자는 W-CO-15 와 같은 문구를 쓴다. */
export const formatDay = (iso: string | null | undefined): string => {
  if (iso === null || iso === undefined || iso === '') return t.common.none;
  const day = new Date(`${iso.slice(0, 10)}T12:00:00Z`).getUTCDay();
  return `${iso.slice(5, 10)}(${messages.plantWorkingDays.weekdays[day] ?? ''})`;
};

/** `MM-DD HH:mm`(공장 시각) — 응답 시각은 UTC 로 올 수 있다. */
export const plantMinute = (value: string | null | undefined): string => {
  if (value === null || value === undefined || value === '') return t.common.none;
  const parts = toPlantDateTimeParts(value);
  return parts === null ? value : `${parts.date.slice(5)} ${parts.time}`;
};

/** 오류 응답에 이 업무 코드가 있는가. */
export const hasErrorCode = (error: ApiError | null, code: string): boolean => {
  if (error === null) return false;
  switch (error.kind) {
    case 'validation':
    case 'stateLocked':
      return error.errors.some((item) => item.code === code);
    case 'conflict':
    case 'http':
      return error.code === code;
    default:
      return false;
  }
};

/** 수량 칸 글을 수로 — 비었거나 수가 아니면 null. */
export const parseQty = (text: string): number | null => {
  const trimmed = text.replaceAll(',', '').trim();
  if (trimmed === '') return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
};

/** 상세 줄의 소포장 안내 — 서버가 소포장 단위로 맞춘 줄만. */
export const packageFitDetailOf = (line: ReplenishmentLineView): string | null =>
  line.required === null || line.packageQty === null
    ? null
    : messages.packageFit.detail(
        formatQty(line.required),
        formatQty(line.requested),
        formatQty(line.packageQty),
        line.uomCode,
      );

/** 요청 결과의 소포장 안내 — 맞춘 품목마다 이름과 ⓘ 문장. */
export const packageFitNotesOf = (lines: readonly ReplenishmentLineView[]): PackageFitNote[] =>
  lines.flatMap((line) => {
    if (line.required === null || line.packageQty === null) return [];
    const item = line.itemName === '' ? line.itemCode : line.itemName;
    return [
      {
        item,
        note: messages.packageFit.requested(
          item,
          formatQty(line.requested),
          formatQty(line.required),
          formatQty(line.packageQty),
          line.uomCode,
        ),
      },
    ];
  });
