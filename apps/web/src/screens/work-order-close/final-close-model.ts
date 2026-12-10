import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { toPlantDateTimeParts } from '../../patterns/plant-time';
import type {
  IssuedLotRow,
  WorkOrderCloseAdjustmentKind,
  WorkOrderCloseFact,
  WorkOrderFinalClosePreview,
  WorkOrderFinalClosePreviewMaterial,
  WorkOrderWipReconcile,
} from './queries';

/**
 * 최종 마감(피처 017 · 020 · screens/W-02-05 노트 · 020 시안 ②) — 화면이 그리는 값을 미리보기·W/O 에서 고르는 순수
 * 함수만 둔다.
 *
 * ⛔ 기대·실제 소모·차이·남은 양·투입 상태를 화면이 다시 계산하지 않는다 — 서버 미리보기 값을 그대로 옮긴다(셈이
 * 서버 한 곳에만 있어야 POP·관리웹·최종 마감 판정이 같은 값을 본다 · plan 「새 GET 출고 LOT 조회」). 화면은 «어느
 * 막힘·단추를 낼지»만 정한다. 대화의 「가능 양」 미리 검사는 서버 거절 전에 알리는 것일 뿐이고 막는 것은 서버다.
 */

const t = messages.workOrderClose.finalClose;

/**
 * 「최종 마감 전」 보기의 선택지 값. 상태 값이 아니라 합성 보기다(「진행 또는 중단」과 같은 방식) — 요청은
 * `statusCode=CLOSED&finalized=false`(계약 §5).
 */
export const NOT_FINALIZED_STATUS_FILTER = 'CLOSED:NOT_FINALIZED';

/**
 * 「최종 마감 대기 · 소모 불일치」 보기(피처 020 FR-018 · 시안 ①). 합성 보기 — 요청은
 * `statusCode=CLOSED&finalized=false&consumptionMismatch=true`(계약 §6).
 */
export const CONSUMPTION_MISMATCH_STATUS_FILTER = 'CLOSED:CONSUMPTION_MISMATCH';

/** 마감된 W/O 를 보는 보기인가 — 「마감」·「최종 마감 전」·「소모 불일치」. 상세가 정정·최종 마감 쪽으로 선다. */
export const isClosedStatusView = (statusCode: string): boolean =>
  statusCode === 'CLOSED' ||
  statusCode === NOT_FINALIZED_STATUS_FILTER ||
  statusCode === CONSUMPTION_MISMATCH_STATUS_FILTER;

/** 고른 마감 상태 → 목록 요청의 상태·최종 마감·소모 불일치 조건. */
export const toStatusQuery = (
  statusCode: string,
): { statusCode: string; finalized?: boolean; consumptionMismatch?: boolean } =>
  statusCode === NOT_FINALIZED_STATUS_FILTER
    ? { statusCode: 'CLOSED', finalized: false }
    : statusCode === CONSUMPTION_MISMATCH_STATUS_FILTER
      ? { statusCode: 'CLOSED', finalized: false, consumptionMismatch: true }
      : { statusCode };

const qtyFormat = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 6 });

/** 수량만(단위 없이) — 표의 숫자 칸은 단위를 자재 칸에 한 번 적는다(시안 ②). */
export const formatQtyNumber = (qty: number): string => qtyFormat.format(qty);

export const formatFinalCloseQty = (qty: number, uomCode: string): string =>
  t.values.qty(qtyFormat.format(qty), uomCode);

export type JudgementTone = 'success' | 'warning' | 'error' | 'idle';

/**
 * 모자라지만 허용량 안인가 — 서버 `toleranceQty`(기대 × 10%, 사용자 결정 2026-12-10). 서버는 이 품목을 막힘에서 빼므로
 * 빨간 「모자람」으로 보이면 막힌 것처럼 읽힌다. 판정 값은 SHORTAGE 그대로라 「채움」은 그대로 둔다. 소수 오차는 1e-9 까지 같게 본다.
 */
export const isWithinTolerance = (material: WorkOrderFinalClosePreviewMaterial): boolean =>
  material.judgement === 'SHORTAGE' &&
  material.diffQty !== null &&
  (material.toleranceQty ?? 0) > 0 &&
  -material.diffQty <= (material.toleranceQty ?? 0) + 1e-9;

/** 차이 칸 — 「일치」(초록) · 「남음 n」(주황) · 「모자람 n」(빨강, 허용량 안이면 회색 「허용 범위 안 · 모자람 n」) · 「환산 불가」(빨강). 반제품 줄은 칸을 합쳐 따로 그린다. */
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

/**
 * 품목의 LOT 줄 — 나중에 나간 LOT 이 위(이야기 2-1). 출고 없는 채움 LOT(`lastIssuedAt` 키 없음)은 맨 위 — 채움은 늘
 * 마지막 출고 뒤에 등록된다. 같은 시각이면 LOT 번호 순.
 */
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

/** 투입 확인 안 된 LOT — 서버의 `inputRequired`(스캔 공정 ∧ 대조 대상 ∧ 남은 양 > 0) ∧ 스캔·확인·채움 없음. */
export const needsInputConfirm = (lot: IssuedLotRow): boolean =>
  lot.inputRequired && lot.inputState === 'NONE';

export type LotRowAction = Extract<
  WorkOrderCloseAdjustmentKind,
  'INPUT_CONFIRM' | 'FIELD_RETURN' | 'SCRAP'
>;

/**
 * LOT 줄 단추(시안 「정한 것」 ① — 줄마다 그 줄에 맞는 것만).
 *
 * - 투입 확인 안 된 LOT → 「투입 확인」 + (안 썼을 수도 있으니) 「현장 반납」「사용 후 폐기」.
 * - 남는 품목(SURPLUS)의 남은 양 > 0 LOT → 「현장 반납」「사용 후 폐기」.
 * - 그 밖(맞는 품목·모자라는 품목·남은 양 0)은 단추가 없다.
 */
export const lotActionsOf = (
  lot: IssuedLotRow,
  material: WorkOrderFinalClosePreviewMaterial,
): LotRowAction[] => {
  const confirm = needsInputConfirm(lot);
  const returnable = lot.remainingQty > 0 && (confirm || material.judgement === 'SURPLUS');
  return [
    ...(confirm ? (['INPUT_CONFIRM'] as const) : []),
    ...(returnable ? (['FIELD_RETURN', 'SCRAP'] as const) : []),
  ];
};

/** 품목 줄 단추 — 모자라는 품목에만 「채움 n」. */
export const fillQtyOf = (material: WorkOrderFinalClosePreviewMaterial): number | null =>
  material.judgement === 'SHORTAGE' && material.diffQty !== null && material.diffQty < 0
    ? -material.diffQty
    : null;

/** 처음 펼칠 품목 — 맞지 않거나 투입 확인 안 된 LOT 이 있는 품목(시안 ② A 는 펼침 · B 는 접힘). */
export const isExpandedByDefault = (
  material: WorkOrderFinalClosePreviewMaterial,
  lots: readonly IssuedLotRow[],
): boolean =>
  material.judgement === 'SURPLUS' ||
  lots.some((lot) => lot.itemId === material.itemId && needsInputConfirm(lot));

/** 현장 반납 가능 양(I-1) = 출고 − 현장 반납 − 폐기 — 창고 반납과는 큰 쪽만 세므로 창고 반납은 빼지 않는다. */
export const fieldReturnAvailableOf = (lot: IssuedLotRow): number =>
  Math.max(0, lot.issuedQty - lot.fieldReturnQty - lot.scrappedQty);

/** 사용 후 폐기 가능 양(I-1) = 출고 − 반영 반납 − 폐기 = 남은 양. */
export const scrapAvailableOf = (lot: IssuedLotRow): number => Math.max(0, lot.remainingQty);

export interface ReconcileBlockerBanner {
  code: 'CONSUMPTION_MISMATCH' | 'INPUT_UNCONFIRMED' | 'WIP_INPUT_SHORTAGE';
  title: string;
  lines: string[];
}

/**
 * 반제품 대조 줄(피처 018 FR-008a · 계약 §4) — 앞 공정이 없으면(첫 공정 · 앞 공정 외주) `null` 이라 표를 그리지 않는다.
 * 칸이 없는 응답(옛 서버)도 `null`.
 */
export const wipReconcileOf = (preview: WorkOrderFinalClosePreview): WorkOrderWipReconcile | null =>
  preview.wipReconcile ?? null;

/**
 * 반제품 대조 줄의 「부족」 칸 — 부족이면 빨강 「부족 n」, 투입이 더 많으면 「일치 (투입 +n)」(막지 않음 · 이야기 2-4 · 시안
 * 가정), 같으면 「일치」. 대상이 아니면 숫자만 보이고 판정하지 않는다(`null`).
 */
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

/**
 * [반제품 투입 확인] 수량 처음 값(시안 ④ 확정) — 「부족」과 「그 LOT 남은 수량」 중 작은 값. 부족이 없으면 남은 수량. 부족을
 * 넘게도 넣을 수 있다(남은 수량까지) — 막는 것은 서버다.
 */
export const wipInputDefaultQty = (shortageQty: number, remainingQty: number): number =>
  shortageQty > 0 ? Math.min(shortageQty, remainingQty) : remainingQty;

/**
 * 반제품 투입 부족 막힘(빨강 · 피처 018 FR-005 · 계약 §5) — 서버 `blockers[]` 의 `WIP_INPUT_SHORTAGE` 가 정본이고 수량은
 * 미리보기 `wipReconcile` 그대로. 자재 대조(020)와 따로 선다.
 */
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

/**
 * 대조 막힘(빨강) — 서버 `blockers[]` 가 정본. 환산 불가 품목과 투입 확인 안 된 LOT 번호를 줄로 덧붙인다. 자재 대조는
 * 대조 대상(020)일 때만, 반제품 투입 부족(018)은 그 판정대로 따로.
 */
export const toReconcileBlockerBanners = (
  preview: WorkOrderFinalClosePreview,
): ReconcileBlockerBanner[] => {
  const wipBanner = toWipBlockerBanner(preview);
  if (!preview.reconcileTarget) return wipBanner === null ? [] : [wipBanner];
  const banners: ReconcileBlockerBanner[] = [];
  if (preview.blockers.includes('CONSUMPTION_MISMATCH')) {
    banners.push({
      code: 'CONSUMPTION_MISMATCH',
      title: t.reconcileBlockers.mismatchTitle,
      lines: [
        t.reconcileBlockers.mismatchDetail,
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
  if (wipBanner !== null) banners.push(wipBanner);
  return banners;
};

/** 막힘(빨강, 단추를 막는다) — 열린 작업 세션(017). 대조 막힘은 `toReconcileBlockerBanners`. */
export const toFinalCloseBlockers = (preview: WorkOrderFinalClosePreview): string[] => [
  ...(preview.openSessionCount > 0 ? [t.blockers.openSession(preview.openSessionCount)] : []),
];

/** 최종 마감 단추를 막는가 — 017 막힘 또는 대조 막힘(대조 대상일 때만). */
export const isFinalCloseBlocked = (preview: WorkOrderFinalClosePreview): boolean =>
  toFinalCloseBlockers(preview).length > 0 || toReconcileBlockerBanners(preview).length > 0;

/** 대조 대상이 아닌 까닭 한 줄 — 연동 · 020 전 배포. 대상이면 `null`. */
export const notTargetTextOf = (preview: WorkOrderFinalClosePreview): string | null => {
  if (preview.reconcileTarget) return null;
  return preview.trackingSystem ? t.notTarget.tracking : t.notTarget.legacy;
};

/**
 * 확인 대화 요약 줄 — 「{방식}으로 자재 LOT n개를 생산 LOT … 에 잇습니다.」 + 앞 공정 반제품 품목. 자재는 출고 순서로
 * 잇는다(연동 W/O 는 백플러시 투입 그대로 — 결정 1). LOT 수 = 대조표 LOT 표의 줄 수(대조하는 품목의 LOT 전부 — 출고
 * 없는 채움 LOT 포함, 반제품 품목 줄은 LOT 표가 없어 뺀다). 남은 양으로 거르면 채움 LOT 이 빠져 실제 계보 줄 수와
 * 어긋난다(020 검증 O2).
 */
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

/**
 * 자동 최종 마감 한 줄. 규칙은 「POP 마감 현지 날짜 + 일수 < 오늘」이라 일수 = 자동 날짜 − 마감 날짜 − 1 이다(계약은
 * 날짜만 준다). 마감 시각을 모르거나 셈이 맞지 않으면 날짜만 말한다.
 */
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

/**
 * 대조가 막혔을 때의 자동 최종 마감 한 줄(이야기 5) — 「소모가 맞지 않으면 … 자동 최종 마감도 건너뜁니다」. 반제품 투입
 * 부족이 끼면 「… 반제품 투입이 모자라면 …」(피처 018 · 시안 ② 시안 가정).
 */
export const autoFinalizeBlockedText = (
  autoFinalizeOn: string | null,
  withWip = false,
): string | null =>
  autoFinalizeOn === null
    ? null
    : withWip
      ? t.autoBlockedWip(autoFinalizeOn.slice(5))
      : t.autoBlocked(autoFinalizeOn.slice(5));

/** 「최종 마감한 사람」 — 한 사람이 없는 최종 마감(자동·연동·배포 전)은 방식 이름으로. */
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

/** 거절의 업무 코드 — 봉투 맨 위 `code` 또는 첫 오류 줄의 `code`. */
export const finalizeErrorCodeOf = (error: ApiError): string | undefined => {
  if (error.kind === 'conflict' || error.kind === 'http') return error.code;
  if (error.kind === 'validation' || error.kind === 'stateLocked') return error.errors[0]?.code;
  return undefined;
};

/**
 * 최종 마감 거절 문구 — 서버 문구를 그대로 보인다(계약 §1 문구가 정본). 서버가 문구를 주지 않을 때만 코드별 문구,
 * 그것도 없으면 일반 문구.
 */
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

/** 다시 읽으면 화면이 바뀌는 거절 — 미리보기·상세를 다시 읽는다(409 세 갈래). */
export const isFinalizeConflict = (error: ApiError): boolean =>
  isFinalizeErrorCode(finalizeErrorCodeOf(error)) ||
  (error.kind !== 'network' && error.status === 409);

/** 기록 등록·취소 거절의 업무 코드(봉투 맨 위 또는 첫 오류 줄). */
export const adjustmentErrorCodeOf = finalizeErrorCodeOf;

/** 채움 409 `STOCK_UNCONFIRMED` — 확인 대화를 띄우고 `stockUnconfirmed: true` 로 다시 보낸다(FR-012). */
export const isStockUnconfirmed = (error: ApiError): boolean =>
  adjustmentErrorCodeOf(error) === 'STOCK_UNCONFIRMED';

/** 기록 거절 문구 — 서버 문구 그대로(계약 §3 이 정본), 없으면 일반 문구. */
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
