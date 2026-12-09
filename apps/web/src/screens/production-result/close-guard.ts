/**
 * 작업지시 마감 안내가 값 하나에 매이지 않게 하는 방어(2026-12-09 버그: 지시 1000 을 첫 LOT 에 다 넣었는데
 * 남은 LOT 을 다 쓸 때까지 [작업지시 마감]이 서지 않았다).
 *
 * ⭐ 마감 버튼을 일찍 보여도 위험하지 않다 — 창을 열면 판정과 잠금 값을 서버에서 다시 읽고 서버가 마감을 가른다
 *    (`useCloseTarget`). 반대로 잘못 숨기면 작업자가 남은 LOT 을 계속 채워 초과 생산이 된다. 그래서 달성 여부는
 *    두 출처(작업지시 진척 · 실적 목록) 중 하나라도 말하면 달성으로 본다.
 */

/** 실적 목록 한 쪽 — 정정 체인의 끝만 담긴다(`latestOnly`). */
export interface ResultPage {
  items: readonly { goodQty: number }[];
  truncated: boolean;
}

/**
 * 실적 목록으로 센 양품 합. 목록이 정정 체인의 끝만 담으므로 서버 진척의 양품 누계와 같은 정의다.
 * 못 받았거나 한 쪽을 넘겼으면 모른다(`null`) — 일부만 더한 값으로 달성을 말하지 않는다.
 */
export const resultsGoodQty = (page: ResultPage | undefined): number | null => {
  if (page === undefined || page.truncated) return null;

  return page.items.reduce((sum, result) => sum + result.goodQty, 0);
};

/**
 * 작업지시 수량에 이르렀는가. 서버 판정이 정상·초과면 이르렀다. 판정이 낡았거나 비어도, 실적 목록 합이 지시
 * 수량 이상이면 이르렀다(서버 판정의 정상 폭이 0 이라 같은 경계다).
 */
export const isPlanReached = ({
  judgment,
  orderQty,
  resultsGood,
}: {
  judgment: string | null | undefined;
  orderQty: number | null | undefined;
  resultsGood: number | null;
}): boolean => {
  if (judgment === 'NORMAL' || judgment === 'OVER') return true;
  if (resultsGood === null || orderQty === null || orderQty === undefined || orderQty <= 0) {
    return false;
  }

  return resultsGood >= orderQty;
};

/** 이 LOT 의 기준 수량보다 얼마나 많이 쳤는가. 넘지 않았거나 모르면 `null`. */
export const lotExcessQty = (
  enteredQty: number | null,
  lotPlannedQty: number | null | undefined,
): number | null => {
  if (enteredQty === null || lotPlannedQty === null || lotPlannedQty === undefined) return null;
  if (lotPlannedQty <= 0 || enteredQty <= lotPlannedQty) return null;

  return enteredQty - lotPlannedQty;
};

export interface FlowDiagFacts {
  workOrderId: number | null;
  lotId: number | null;
  statusCode: string | null;
  orderQty: number | null;
  serverGoodQty: number | null;
  judgment: string | null;
  resultsGood: number | null;
  step: string | null;
  closeMode: boolean;
  closeEarly: boolean;
}

/** 진단 한 줄(시각 없이) — 사람이 파일을 열어 바로 읽게 `이름=값` 을 늘어놓는다. 같은 값인지 견주는 열쇠도 된다. */
export const formatFlowDiag = (facts: FlowDiagFacts): string =>
  [
    'production-flow',
    ...Object.entries(facts).map(
      ([key, value]) => `${key}=${value === null ? '-' : String(value)}`,
    ),
  ].join(' ');

const DIAG_STORAGE_KEY = 'pop.production-flow.diag';
const DIAG_KEEP = 50;

interface DiagCarrier {
  pop?: { diag?: { append?: (line: string) => Promise<void> } };
}

/**
 * 진단 한 줄을 남긴다 — 셸이 있으면 단말 파일(`logs/flow.log`), 없으면(브라우저 · 옛 설치본) 이 단말 저장소에 최근
 * 50줄만. 남기지 못해도 작업을 막지 않는다.
 */
export const appendFlowDiag = (text: string, at: Date = new Date()): void => {
  const line = `${at.toISOString()} ${text}`;
  const append = (globalThis as unknown as DiagCarrier).pop?.diag?.append;
  if (typeof append === 'function') {
    void append(line).catch(() => undefined);
    return;
  }
  try {
    const stored = globalThis.localStorage.getItem(DIAG_STORAGE_KEY);
    const lines = stored === null ? [] : (JSON.parse(stored) as unknown);
    const kept = Array.isArray(lines) ? lines.filter((one) => typeof one === 'string') : [];
    globalThis.localStorage.setItem(
      DIAG_STORAGE_KEY,
      JSON.stringify([...kept, line].slice(-DIAG_KEEP)),
    );
  } catch {
    /* 저장소를 못 쓰면 남기지 않는다. */
  }
};
