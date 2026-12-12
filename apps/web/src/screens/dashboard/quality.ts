import type {
  DashboardLotCounts,
  DashboardQuality,
  DashboardQualityTypeBlock,
  DashboardRecentLot,
} from '@omf-mes/api-client';

export type QualityKind = 'IQC' | 'PQC' | 'OQC';

export const QUALITY_KINDS: readonly QualityKind[] = ['IQC', 'PQC', 'OQC'];

export const blockOf = (quality: DashboardQuality, kind: QualityKind): DashboardQualityTypeBlock =>
  kind === 'IQC' ? quality.iqc : kind === 'PQC' ? quality.pqc : quality.oqc;

export const sumLots = (counts: readonly DashboardLotCounts[]): DashboardLotCounts =>
  counts.reduce(
    (sum, entry) => ({
      accepted: sum.accepted + entry.accepted,
      rejected: sum.rejected + entry.rejected,
      held: sum.held + entry.held,
    }),
    { accepted: 0, rejected: 0, held: 0 },
  );

export const lotTotal = (counts: DashboardLotCounts): number =>
  counts.accepted + counts.rejected + counts.held;

export const shortDate = (date: string): string =>
  /^\d{4}-\d{2}-\d{2}$/.test(date) ? date.slice(5) : date;

export interface RecentLotRow extends DashboardRecentLot {
  kind: QualityKind;
}

export const toRecentLotRows = (quality: DashboardQuality, limit = 5): RecentLotRow[] =>
  QUALITY_KINDS.flatMap((kind) =>
    blockOf(quality, kind).recentLots.map((lot) => ({ ...lot, kind })),
  )
    .sort((a, b) => Date.parse(b.inspectedAt) - Date.parse(a.inspectedAt))
    .slice(0, limit);
