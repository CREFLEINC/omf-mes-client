import type { PrintLabelRow } from '@omf-mes/api-client';

import { jsonResponse } from '../../test/api-harness';
import { isUnprinted, type SplitMaterialLot } from '../goods-issue-qr/split-lots';
import { PRINT_FAILED, type DirectRegistrationLot } from '../pop-direct-lot-label/direct-lots';

type LotRow = Exclude<PrintLabelRow, { kind: 'BUNDLE' }>;

export const splitRow = (lot: SplitMaterialLot, siblingLotIds: number[] = [lot.lotId]): LotRow => ({
  kind: 'SPLIT',
  labelState: isUnprinted(lot) ? 'UNPRINTED' : 'PRINTED',
  split: lot,
  splitNo: 1,
  siblingLotIds,
});

export const directRow = (lot: DirectRegistrationLot): LotRow => ({
  kind: 'DIRECT',
  labelState:
    lot.labelIssue === null || lot.labelIssue.lastPrintOutcomeCode === PRINT_FAILED
      ? 'UNPRINTED'
      : 'PRINTED',
  direct: lot,
});

const lotOf = (row: LotRow) => (row.kind === 'SPLIT' ? row.split : row.direct);

const dateOf = (row: LotRow): string =>
  (row.labelState === 'PRINTED'
    ? (lotOf(row).labelIssue?.lastIssuedAt ?? '')
    : row.kind === 'SPLIT'
      ? row.split.splitAt
      : row.direct.postedAt
  ).slice(0, 10);

export const printLabelStub = (
  rows: readonly LotRow[],
  onCall: (search: URLSearchParams) => Promise<void> | void,
) => ({
  match: (request: Request): boolean => new URL(request.url).pathname === '/logistics/print-labels',
  respond: async (request: Request): Promise<Response> => {
    const search = new URL(request.url).searchParams;
    const q = search.get('q');
    const code = search.get('code');
    const kind = search.get('kind');
    const lotIds = search.get('lotIds')?.split(',');
    const page = Number(search.get('page') ?? 1);
    const size = Number(search.get('size') ?? 50);
    const isIn = (row: LotRow, from: string | null, to: string | null): boolean =>
      (from === null || from <= dateOf(row)) && (to === null || dateOf(row) <= to);
    const matching = rows.filter(
      (row) =>
        (kind === null || row.kind === kind) &&
        (q === null || [lotOf(row).lotNo, lotOf(row).item.itemCode].some((at) => at.includes(q))),
    );
    const isHere = (row: LotRow): boolean => row.labelState === search.get('labelState');
    const found =
      lotIds !== undefined
        ? rows.filter((row) => row.kind === 'SPLIT' && lotIds.includes(String(row.split.lotId)))
        : code !== null
          ? rows.filter((row) => lotOf(row).lotNo === code)
          : matching.filter(
              (row) => isHere(row) && isIn(row, search.get('dateFrom'), search.get('dateTo')),
            );
    const elsewhere = matching.filter(
      (row) => !isHere(row) && isIn(row, search.get('otherDateFrom'), search.get('otherDateTo')),
    );

    await onCall(search);

    return jsonResponse({
      items: found.slice((page - 1) * size, page * size),
      page: { page, size, total: found.length },
      kindCounts: { split: found.length, bundle: 0, direct: 0 },
      otherStateTotal: q === null ? null : elsewhere.length,
    });
  },
});
