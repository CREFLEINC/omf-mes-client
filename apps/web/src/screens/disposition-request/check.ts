import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import type { DecisionRow, TargetRow } from './types';

/**
 * 바닥 점검 줄 — 「지금 의뢰할 수 있는가, 없으면 무엇이 남았는가」를 한 곳에서 판정한다(사용자 결정 2026-12-09 안 A).
 * [판정 의뢰] 바로 옆 한 줄이라 한 번에 하나만 말한다 — 위에서부터 먼저 걸리는 것이 이긴다.
 *
 * | 색 | 뜻 |
 * | --- | --- |
 * | `idle`(회색) | 아직 적을 것이 남았다 · 불러오는 중 |
 * | `error`(빨강) | 적은 값이 틀렸다 · 앞선 의뢰의 결과를 모른다 |
 * | `warning`(노랑) | 의뢰할 수 있지만 내용이 짧다(막지 않는다) |
 * | `ready`(파랑) | 의뢰할 수 있다 |
 * | `pending`(회색) | 의뢰를 마쳤다 — 품질 화면의 판정을 기다린다 |
 * | `done`(초록) | 판정이 끝났다 |
 */
export type CheckTone = 'idle' | 'error' | 'warning' | 'ready' | 'pending' | 'done';

export interface Check {
  tone: CheckTone;
  /** 줄 머리 — 굵게 적는 한마디 */
  text: string;
  /** 머리 뒤에 세로선으로 갈라 적는 덧말 */
  items: string[];
  canSubmit: boolean;
  /**
   * ⭐ 적용 여부를 모르는 저장이 남아 있다 — 잠그되 빠져나갈 길(결과 확인)을 함께 낸다. 길이 없으면
   * 사용자는 새로고침으로 나가고, 그 순간 멱등 키가 사라져 이중 등록 위험이 되살아난다.
   */
  isUncertain: boolean;
}

/** 통신이 끊기거나 5xx 로 끝난 쓰기 — 서버에 적용됐는지 모른다. */
export const isUncertainOutcome = (error: ApiError | null): boolean =>
  error !== null && (error.kind === 'network' || (error.kind === 'http' && error.status >= 500));

export interface CheckInput {
  row: TargetRow;
  /** 부적합 상세 조회 상태 — 잠금 토큰이 여기서 오므로 상세가 오기 전에는 의뢰할 수 없다 */
  detail: { isPending: boolean; isError: boolean };
  /** 심각도 선택지가 있는가(G-2) — 비면 지어내지 않고 의뢰를 막는다 */
  severityReady: boolean;
  /** 고른 심각도의 이름 — 아직 안 골랐으면 `null` */
  severityName: string | null;
  hasDescription: boolean;
  /** 내용이 짧다(A-12) — 막지 않고 노랗게 알린다 */
  isDescriptionShort: boolean;
  /** 의뢰 수량 칸이 비었는가 · 틀렸으면 그 까닭 */
  isQtyEmpty: boolean;
  qtyError: string | undefined;
  /** 적은 의뢰 수량 「1,200」과 단위 이름 */
  qtyText: string;
  uomLabel: string;
  /** 처분별 수량 합 「재작업 240 EA」 — 판정 완료 줄에 적는다 */
  decisionTotals: readonly string[];
  isSaving: boolean;
  writeError: ApiError | null;
}

const line = (tone: CheckTone, text: string, items: string[] = []): Check => ({
  tone,
  text,
  items,
  canSubmit: false,
  isUncertain: false,
});

export const toCheck = (input: CheckInput): Check => {
  const t = messages.dispositionRequest.check;
  const { row } = input;

  if (isUncertainOutcome(input.writeError)) {
    return { ...line('error', t.uncertain), isUncertain: true };
  }
  if (input.isSaving) return line('idle', t.saving);

  if (row.stage === 'PENDING_DECISION') return line('pending', t.pending, [t.pendingWhere]);
  if (row.stage === 'DECIDED') return line('done', t.decided, [...input.decisionTotals]);
  /* 모르는 상태 코드 — 이름을 지어내지 않고 코드를 들어 막는다(G-9). */
  if (row.stage === null) return line('error', t.unknownStage(row.stageCodeText));

  const isNew = row.nonconformanceId === null;
  if (isNew) {
    /* 부적합 목록에서 온 여러 LOT 줄은 LOT 을 특정할 수 없다 — 여기까지 오지 않지만 타입이 요구한다. */
    if (row.lotId === null) return line('idle', t.noLot);
    if (!input.severityReady) return line('error', t.severityPending);
    if (input.severityName === null) return line('idle', t.noSeverity);
    if (!input.hasDescription) return line('idle', t.noDescription);
  } else {
    if (input.detail.isError) return line('error', t.detailFailed);
    if (input.detail.isPending) return line('idle', t.detailLoading);
  }
  if (input.isQtyEmpty) return line('idle', t.noQty);
  if (input.qtyError !== undefined) return line('error', t.qtyError, [input.qtyError]);

  const short = isNew && input.isDescriptionShort;
  return {
    tone: short ? 'warning' : 'ready',
    text: t.ready(input.qtyText, input.uomLabel),
    items: [
      ...(isNew && input.severityName !== null ? [t.severity(input.severityName)] : []),
      ...(short ? [t.shortDescription] : []),
      t.handoff,
    ],
    canSubmit: true,
    isUncertain: false,
  };
};

/**
 * 처분별 수량 합 — 「재작업 240 EA」「폐기 60 EA」. 부분 처분이 정상이라 여러 건일 수 있다(§5-5).
 * 단위가 섞인 처분은 단위마다 따로 적는다.
 */
export const toDecisionTotals = (
  decisions: readonly DecisionRow[],
  typeLabel: (code: string) => string,
  uomLabel: (uomId: number) => string,
  formatQty: (value: number) => string,
): string[] => {
  const t = messages.dispositionRequest.check;
  const totals = new Map<string, { typeCode: string; uomId: number; qty: number }>();
  for (const decision of decisions) {
    const key = `${decision.dispositionTypeCode}:${String(decision.uomId)}`;
    const found = totals.get(key);
    if (found === undefined) {
      totals.set(key, {
        typeCode: decision.dispositionTypeCode,
        uomId: decision.uomId,
        qty: decision.decisionQty,
      });
    } else {
      found.qty += decision.decisionQty;
    }
  }

  return [...totals.values()].map((total) =>
    t.decisionQty(typeLabel(total.typeCode), formatQty(total.qty), uomLabel(total.uomId)),
  );
};

/** 정상 처분이 있는가 — [재고 재등록]은 그때만 보인다(스펙 §5-7). */
export const hasNormalDecision = (decisions: readonly DecisionRow[]): boolean =>
  decisions.some((decision) => decision.dispositionTypeCode === 'NORMAL');
