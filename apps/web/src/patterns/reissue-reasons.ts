export const SYSTEM_REISSUE_REASON_CODES: ReadonlySet<string> = new Set(['LOT_SPLIT', 'STOCK_ADJUSTMENT']);

export const withoutSystemReissueReasons = <T extends { code: string }>(
  reasons: readonly T[],
): T[] => reasons.filter((reason) => !SYSTEM_REISSUE_REASON_CODES.has(reason.code));
