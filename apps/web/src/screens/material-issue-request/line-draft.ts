import type { MaterialIssueLineDraft, ShortageLineView } from './types';

let draftSequence = 0;

const nextKey = (prefix: 'shortage' | 'manual'): string => {
  draftSequence += 1;

  return `${prefix}:${String(draftSequence)}`;
};

export const lineDraftsFromShortage = (
  lines: readonly ShortageLineView[],
): MaterialIssueLineDraft[] =>
  lines.map((line) => ({
    key: nextKey('shortage'),
    origin: 'shortage' as const,
    bomComponentId: line.bomComponentId,
    itemId: String(line.itemId),
    uomId: String(line.uomId),
    requiredQty: line.requiredQty,
    issuedQty: line.issuedQty,
    shortageQty: line.shortageQty,
    requestedQty: line.conversionSource === 'NONE' ? '0' : String(line.shortageQty),
    ...(line.conversionSource === 'NONE' ? { conversionUnavailable: true } : {}),
  }));

export const emptyLineDraft = (): MaterialIssueLineDraft => ({
  key: nextKey('manual'),
  origin: 'manual',
  bomComponentId: null,
  itemId: '',
  uomId: '',
  requiredQty: null,
  issuedQty: null,
  shortageQty: null,
  requestedQty: '',
});

export const addLineDraft = (
  lines: readonly MaterialIssueLineDraft[],
): MaterialIssueLineDraft[] => [...lines, emptyLineDraft()];

export const removeLineDraft = (
  lines: readonly MaterialIssueLineDraft[],
  key: string,
): MaterialIssueLineDraft[] => lines.filter((line) => line.key !== key);

export const patchLineDraft = (
  lines: readonly MaterialIssueLineDraft[],
  key: string,
  patch: Partial<Omit<MaterialIssueLineDraft, 'key'>>,
): MaterialIssueLineDraft[] =>
  lines.map((line) => {
    if (line.key !== key) return line;

    const changesItem =
      (patch.itemId !== undefined && patch.itemId !== line.itemId) ||
      (patch.uomId !== undefined && patch.uomId !== line.uomId);

    return changesItem ? { ...line, ...patch, bomComponentId: null } : { ...line, ...patch };
  });

export const replaceShortageDrafts = (
  lines: readonly MaterialIssueLineDraft[],
  shortage: readonly ShortageLineView[],
): MaterialIssueLineDraft[] => [
  ...lineDraftsFromShortage(shortage),
  ...lines.filter((line) => line.origin === 'manual'),
];
