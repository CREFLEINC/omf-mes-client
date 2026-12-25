export const distinctLotIds = (consumptions: readonly { lotId: number }[]): number[] => [
  ...new Set(consumptions.map((row) => row.lotId)),
];

export const hasShortage = (
  requests: readonly { dynamicShortageQtyTotal?: number; shortageQtyTotal?: number }[],
): boolean =>
  requests.some(
    (request) => (request.dynamicShortageQtyTotal ?? request.shortageQtyTotal ?? 0) > 0,
  );
