import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { toPlantDateTimeParts } from '../../patterns/plant-time';
import type {
  WorkOrderCloseFact,
  WorkOrderFinalClosePreview,
  WorkOrderFinalClosePreviewMaterial,
} from './queries';

/**
 * 최종 마감(피처 017 · screens/W-02-05 노트) — 화면이 그리는 값을 미리보기·W/O 에서 고르는 순수 함수만 둔다.
 *
 * ⛔ 쓴 양·남은 양·스캔 부족을 화면이 다시 계산하지 않는다 — 서버 미리보기 값을 그대로 옮긴다. 화면은 «어느 안내를
 * 낼지»만 정한다(안내는 막지 않고, 막는 것은 승인 대기 정정·열린 세션뿐 — FR-009).
 */

const t = messages.workOrderClose.finalClose;

/**
 * 「최종 마감 전」 보기의 선택지 값. 상태 값이 아니라 합성 보기다(「진행 또는 중단」과 같은 방식) — 요청은
 * `statusCode=CLOSED&finalized=false`(계약 §5).
 */
export const NOT_FINALIZED_STATUS_FILTER = 'CLOSED:NOT_FINALIZED';

/** 마감된 W/O 를 보는 보기인가 — 「마감」·「최종 마감 전」. 상세가 정정·최종 마감 쪽으로 선다. */
export const isClosedStatusView = (statusCode: string): boolean =>
  statusCode === 'CLOSED' || statusCode === NOT_FINALIZED_STATUS_FILTER;

/** 고른 마감 상태 → 목록 요청의 상태·최종 마감 조건. */
export const toStatusQuery = (statusCode: string): { statusCode: string; finalized?: boolean } =>
  statusCode === NOT_FINALIZED_STATUS_FILTER
    ? { statusCode: 'CLOSED', finalized: false }
    : { statusCode };

const qtyFormat = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 6 });

export const formatFinalCloseQty = (qty: number, uomCode: string): string =>
  t.values.qty(qtyFormat.format(qty), uomCode);

export type FinalCloseNoticeKind =
  | 'leftover'
  | 'shortage'
  | 'noSource'
  | 'noInputScan'
  | 'requiredUnconvertible'
  | 'lotUnconvertible';

export interface FinalCloseNotice {
  kind: FinalCloseNoticeKind;
  itemCode: string;
  title: string;
  detail: string;
}

/**
 * BOM 소요량을 재고 단위로 못 바꿨는가 — `requiredQty=null` 이면서 `uomConvertible=false` 일 때만. 그 밖의 `null`
 * (앞 공정 반제품 줄 등 소요량을 셀 수 없는 줄)은 빈 값이지 환산 불가가 아니다(실제 앱 확인 F3).
 */
export const isRequiredUnconvertible = (material: WorkOrderFinalClosePreviewMaterial): boolean =>
  (material.requiredQty ?? null) === null && !material.uomConvertible;

/**
 * 출고는 있는데 투입 스캔이 하나도 없는 자재(스캔 사용 공정) — 매칭에서 빠진다(spec 경계 상황 · T059). 기록 없음
 * (`noSource`)과는 다르다: 출고 기록은 있다.
 */
export const isNoInputScan = (material: WorkOrderFinalClosePreviewMaterial): boolean =>
  material.source === 'INPUT' &&
  !material.noSource &&
  material.issueQty > 0 &&
  material.inputQty === 0;

/**
 * 안내(노랑, 막지 않음) — 품목마다 조건이 맞는 것을 낸다. 「환산 불가」는 두 경우를 나눈다: BOM 소요량을 재고 단위로
 * 못 바꿈(`requiredQty=null` · `uomConvertible=false` — 소요량만 비운다) / 투입 단위를 LOT 재고 단위로 못 바꿈
 * (`unconvertibleLotNos` — 그 LOT 을 매칭에서 뺐다, H1). 기록 없는 품목(`noSource`)은 그 안내 하나만 — 모자란 양은
 * 같은 사실을 두 번 말한다(실제 앱 확인 O7).
 */
export const toFinalCloseNotices = (
  materials: readonly WorkOrderFinalClosePreviewMaterial[],
): FinalCloseNotice[] => {
  const notices: FinalCloseNotice[] = [];
  for (const material of materials) {
    const item = material.itemCode;
    const push = (kind: FinalCloseNoticeKind, title: string, detail: string): void => {
      notices.push({ kind, itemCode: item, title, detail });
    };
    if (material.noSource) {
      push('noSource', t.notices.noSource, t.notices.noSourceDetail(item));
    }
    const noInputScan = isNoInputScan(material);
    if (noInputScan) {
      push('noInputScan', t.notices.noInputScan, t.notices.noInputScanDetail(item));
    }
    if (material.leftoverQty > 0) {
      push(
        'leftover',
        t.notices.leftover,
        t.notices.leftoverDetail(item, formatFinalCloseQty(material.leftoverQty, material.uomCode)),
      );
    }
    /*
     * 스캔 부족은 투입 스캔을 쓰는 공정만 — 스캔하지 않는 공정의 「모자란 스캔」은 뜻이 없다. 투입 스캔이 하나도 없으면
     * 「투입 스캔 없음」이 같은 사실을 말하므로 내지 않는다(T059).
     */
    if (
      !material.noSource &&
      !noInputScan &&
      material.source === 'INPUT' &&
      material.shortageQty > 0
    ) {
      push(
        'shortage',
        t.notices.shortage,
        t.notices.shortageDetail(item, formatFinalCloseQty(material.shortageQty, material.uomCode)),
      );
    }
    if (isRequiredUnconvertible(material)) {
      push(
        'requiredUnconvertible',
        t.notices.unconvertible,
        t.notices.requiredUnconvertibleDetail(item),
      );
    }
    if (material.unconvertibleLotNos.length > 0) {
      push(
        'lotUnconvertible',
        t.notices.unconvertible,
        t.notices.lotUnconvertibleDetail(item, material.unconvertibleLotNos.join(', ')),
      );
    }
  }
  return notices;
};

/** 막힘(빨강, 단추를 막는다) — 승인 대기 실적 정정 · 열린 작업 세션. */
export const toFinalCloseBlockers = (preview: WorkOrderFinalClosePreview): string[] => [
  ...(preview.pendingCorrectionCount > 0
    ? [t.blockers.pendingCorrection(preview.pendingCorrectionCount)]
    : []),
  ...(preview.openSessionCount > 0 ? [t.blockers.openSession(preview.openSessionCount)] : []),
];

export type FinalCloseSource = WorkOrderFinalClosePreviewMaterial['source'];

/** 매칭 방식 — 기록이 있는 품목의 방식이 하나면 그것, 섞였거나 없으면 `null`. */
export const finalCloseSourceOf = (
  materials: readonly WorkOrderFinalClosePreviewMaterial[],
): FinalCloseSource | null => {
  const sources = new Set(
    materials.filter((material) => !material.noSource).map((material) => material.source),
  );
  const [only] = sources;
  return sources.size === 1 && only !== undefined ? only : null;
};

/** 구역 첫 줄·확인 대화 본문 — 방식이 하나면 그 방식대로, 섞였거나 모르면(미리보기 전 포함) 방식 중립. */
export const finalCloseLeadOf = (
  materials: readonly WorkOrderFinalClosePreviewMaterial[] | null,
): string => {
  const source = materials === null ? null : finalCloseSourceOf(materials);
  return source === null ? t.lead : t.leadBy[source];
};

/** 확인 대화 요약 줄 — 「{방식}으로 자재 LOT n개를 생산 LOT … 에 잇습니다.」 + 기록 없는 품목. */
export const toFinalCloseSummary = (preview: WorkOrderFinalClosePreview): string[] => {
  const source = finalCloseSourceOf(preview.materials);
  const method = source === null ? t.dialog.mixedMethod : t.methods[source];
  const lotCount = preview.materials.reduce((sum, material) => sum + material.lotCount, 0);
  const productionLots = preview.productionLots.map((lot) => lot.lotNo).join('·'); // ui-check-ignore: C-13 승인 시안·화면 노트 문구(017 screens/W-02-05)
  const lines =
    preview.productionLots.length === 0
      ? [t.dialog.noProductionLots]
      : lotCount === 0
        ? [t.dialog.nothingToLink(productionLots)]
        : [
            (source === 'WIP_CHAIN' ? t.dialog.summaryWip : t.dialog.summary)(
              method,
              lotCount,
              productionLots,
            ),
          ];
  for (const material of preview.materials) {
    if (material.noSource) lines.push(t.dialog.noSource(material.itemCode));
    else if (isNoInputScan(material)) lines.push(t.dialog.noInputScan(material.itemCode));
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
  'APPROVAL_IN_PROGRESS',
  'OPEN_SESSION_EXISTS',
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
