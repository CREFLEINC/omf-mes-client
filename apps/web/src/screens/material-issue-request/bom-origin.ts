import type { MaterialIssueLineDraft, ShortageLineView } from './types';

export const resolveBomComponentId = (
  itemId: number,
  shortage: readonly ShortageLineView[],
  uomId?: number,
): number | null =>
  shortage.find((line) => line.itemId === itemId && (uomId === undefined || line.uomId === uomId))
    ?.bomComponentId ?? null;

export const resolveLineOrigins = (
  lines: readonly MaterialIssueLineDraft[],
  shortage: readonly ShortageLineView[],
): MaterialIssueLineDraft[] =>
  lines.map((line) => {
    if (line.bomComponentId !== null) return line;

    const itemId = Number(line.itemId);

    if (!Number.isInteger(itemId) || itemId <= 0) return line;

    const bomComponentId = resolveBomComponentId(
      itemId,
      shortage,
      Number(line.uomId) > 0 ? Number(line.uomId) : undefined,
    );

    return bomComponentId === null ? line : { ...line, bomComponentId };
  });

export const isOutsideBom = (draft: MaterialIssueLineDraft): boolean =>
  draft.bomComponentId === null;

export const countOutsideBomLines = (lines: readonly MaterialIssueLineDraft[]): number =>
  lines.filter((line) => line.itemId !== '' && isOutsideBom(line)).length;
