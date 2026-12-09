import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

/**
 * 바닥 점검 줄 — 「지금 등록할 수 있는가, 없으면 무엇이 남았는가」를 한 곳에서 판정한다(사용자 결정 2026-12-09 안 A).
 * 등록 단추 바로 옆 한 줄이라 한 번에 하나만 말한다 — 위에서부터 먼저 걸리는 것이 이긴다.
 *
 * | 색 | 뜻 |
 * | --- | --- |
 * | `idle`(회색) | 아직 적을 것이 남았다 |
 * | `error`(빨강) | 적은 값이 틀렸다 · 앞선 등록의 결과를 모른다 |
 * | `warning`(노랑) | 등록할 수 있지만 불량창고가 아니다(막지 않는다) |
 * | `ready`(파랑) | 등록할 수 있다 |
 */
export type CheckTone = 'idle' | 'error' | 'warning' | 'ready';

export interface Check {
  tone: CheckTone;
  /** 줄 머리 — 굵게 적는 한마디 */
  text: string;
  /** 머리 뒤에 세로선으로 갈라 적는 덧말 */
  items: string[];
  canSubmit: boolean;
  /**
   * ⭐ 적용 여부를 모르는 저장이 남아 있다 — 잠그되 빠져나갈 길(결과 확인)을 함께 낸다. 길이 없으면
   * 사용자는 새로고침으로 나가고, 그 순간 멱등 키가 사라져 이중 입고 위험이 되살아난다.
   */
  isUncertain: boolean;
}

/** 통신이 끊기거나 5xx 로 끝난 쓰기 — 서버에 적용됐는지 모른다. */
export const isUncertainOutcome = (error: ApiError | null): boolean =>
  error !== null && (error.kind === 'network' || (error.kind === 'http' && error.status >= 500));

export interface CheckInput {
  /** 원 출하 없이 등록하는 중 — 줄이 없을 때 말이 다르다 */
  isDirect: boolean;
  /** 취소된 출하를 골랐다 — 등록하지 않는다 */
  isCancelled: boolean;
  lineCount: number;
  activeLineCount: number;
  /** 반품 수량의 합 「1,391 EA」 — 단위가 섞이면 `null` */
  totalText: string | null;
  /** 수량이 틀린 줄 — 줄 번호(1부터)와 까닭. 줄 차례대로 */
  lineErrors: readonly { lineNo: number; reason: string }[];
  /** 고른 입고 창고 */
  warehouse: { code: string; isDefect: boolean } | null;
  locationCode: string | null;
  /** 반품 사유를 골라야 하는가(선택지가 있을 때만) · 골랐는가 */
  needsReason: boolean;
  isSaving: boolean;
  writeError: ApiError | null;
}

const blocked = (tone: CheckTone, text: string, items: string[] = []): Check => ({
  tone,
  text,
  items,
  canSubmit: false,
  isUncertain: false,
});

export const toCheck = (input: CheckInput): Check => {
  const t = messages.returnReceipt;

  if (isUncertainOutcome(input.writeError)) {
    return { ...blocked('error', t.check.uncertain), isUncertain: true };
  }
  if (input.isSaving) return blocked('idle', t.check.saving);
  if (input.isCancelled) return blocked('error', t.target.cancelled);
  if (input.lineCount === 0) {
    return blocked('idle', input.isDirect ? t.check.noLotYet : t.check.noLines);
  }
  const firstError = input.lineErrors[0];
  if (firstError !== undefined) {
    return blocked('error', t.check.lineErrors(input.lineErrors.length), [
      t.check.lineError(firstError.lineNo, firstError.reason),
    ]);
  }
  if (input.activeLineCount === 0) return blocked('idle', t.check.noQty);
  if (input.warehouse === null) return blocked('idle', t.check.noWarehouse);
  if (input.locationCode === null) return blocked('idle', t.check.noLocation);
  if (input.needsReason) return blocked('idle', t.check.noReason);

  return {
    tone: input.warehouse.isDefect ? 'ready' : 'warning',
    text: t.check.ready(input.activeLineCount),
    items: [
      ...(input.totalText === null ? [] : [input.totalText]),
      `${input.warehouse.code} › ${input.locationCode}`,
      ...(input.warehouse.isDefect ? [] : [t.check.notDefect]),
      t.check.hold,
    ],
    canSubmit: true,
    isUncertain: false,
  };
};
