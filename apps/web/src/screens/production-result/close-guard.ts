
export interface ResultPage {
  items: readonly { goodQty: number }[];
  truncated: boolean;
}

export const resultsGoodQty = (page: ResultPage | undefined): number | null => {
  if (page === undefined || page.truncated) return null;

  return page.items.reduce((sum, result) => sum + result.goodQty, 0);
};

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
  }
};
