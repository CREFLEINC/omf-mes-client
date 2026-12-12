import type { ApprovalRoute } from './types';

export interface DuplicateProbe {
  items: readonly ApprovalRoute[];
  total: number;
  isLoading: boolean;
  isError: boolean;
}

export interface DuplicateTarget {
  businessUnitId: number | null;
  selfRouteId: number | null;
}

export type DuplicateCheck =
  | { kind: 'clear' }
  | { kind: 'blocked'; existingCount: number; existingRouteId: number }
  | { kind: 'unknown'; reason: 'loading' | 'failed' | 'truncated' };

export const judgeDuplicate = (probe: DuplicateProbe, target: DuplicateTarget): DuplicateCheck => {
  if (probe.isError) return { kind: 'unknown', reason: 'failed' };
  if (probe.isLoading) return { kind: 'unknown', reason: 'loading' };
  if (probe.total > probe.items.length) return { kind: 'unknown', reason: 'truncated' };

  const clashes = probe.items.filter(
    (item) =>
      item.isActive &&
      item.approvalRouteId !== target.selfRouteId &&
      (item.businessUnitId ?? null) === target.businessUnitId,
  );

  const first = clashes[0];

  if (first === undefined) return { kind: 'clear' };

  return { kind: 'blocked', existingCount: clashes.length, existingRouteId: first.approvalRouteId };
};

export const takenApprovalTypeCodes = (
  probe: DuplicateProbe,
  businessUnitId: number | null,
): ReadonlySet<string> => {
  if (probe.isError || probe.isLoading || probe.total > probe.items.length) return new Set();

  return new Set(
    probe.items
      .filter((item) => item.isActive && (item.businessUnitId ?? null) === businessUnitId)
      .map((item) => item.approvalTypeCode),
  );
};
