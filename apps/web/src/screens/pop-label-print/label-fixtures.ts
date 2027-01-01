import type { PickingCart, PrintLabelRow } from '@omf-mes/api-client';

import { jsonResponse } from '../../test/api-harness';
import { cartQrContent } from '../goods-issue-qr/carts';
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

export const cartRow = (cart: Partial<PickingCart> = {}): LotRow => {
  const labelIssue = cart.labelIssue ?? null;

  return {
    kind: 'CART',
    labelState: labelIssue === null ? 'UNPRINTED' : 'PRINTED',
    cart: {
      pickingCartId: 1001,
      cartNo: 1,
      pickingOrderId: 61,
      pickingOrderNo: 'PK-20261231-0001',
      issueRequestNo: 'MIR-20261230-0007',
      statusCode: 'READY',
      closed: false,
      printable: true,
      item: { itemId: 5, itemCode: 'SYN-CART-01', itemName: 'SYN CART ITEM' },
      qty: 18,
      cartLoadQty: 18,
      uomCode: 'EA',
      lots: [
        { lotId: 21, lotNo: 'SYN-CART-LOT-1', qty: 10 },
        { lotId: 22, lotNo: 'SYN-CART-LOT-2', qty: 8 },
      ],
      destination: { warehouseCode: 'S530', locationCode: 'S530-A', systemRoleCode: null },
      goodsIssueNo: null,
      demandWorkOrders: [],
      ...cart,
      labelIssue,
    },
  };
};

const lotOf = (row: LotRow) =>
  row.kind === 'SPLIT'
    ? row.split
    : row.kind === 'DIRECT'
      ? row.direct
      : { ...row.cart, lotNo: cartQrContent(row.cart) };

const dateOf = (row: LotRow): string =>
  (row.labelState === 'PRINTED'
    ? (lotOf(row).labelIssue?.lastIssuedAt ?? '')
    : row.kind === 'SPLIT'
      ? row.split.splitAt
      : row.kind === 'DIRECT'
        ? row.direct.postedAt
        : ''
  ).slice(0, 10);

const groupedRows = (rows: readonly LotRow[]): LotRow[] => {
  const seen = new Set<number>();

  return rows.flatMap((row): LotRow[] => {
    if (row.kind !== 'SPLIT') return [row];
    if (seen.has(row.split.lotId)) return [];

    const packs = rows.flatMap((each) =>
      each.kind === 'SPLIT' && row.siblingLotIds.includes(each.split.lotId) ? [each.split] : [],
    );

    for (const { lotId } of packs) seen.add(lotId);

    return [
      {
        ...row,
        splitNo: packs.length > 1 ? null : row.splitNo,
        siblingLotIds: packs.map(({ lotId }) => lotId),
        groupQty: packs.reduce((sum, { qty }) => sum + qty, 0),
      },
    ];
  });
};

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
    const hits =
      lotIds !== undefined
        ? rows.filter((row) => row.kind === 'SPLIT' && lotIds.includes(String(row.split.lotId)))
        : code !== null
          ? rows.filter((row) => lotOf(row).lotNo === code)
          : matching.filter(
              (row) => isHere(row) && isIn(row, search.get('dateFrom'), search.get('dateTo')),
            );
    const found = search.get('groupSplits') === 'true' ? groupedRows(hits) : hits;
    const elsewhere = matching.filter(
      (row) => !isHere(row) && isIn(row, search.get('otherDateFrom'), search.get('otherDateTo')),
    );

    if (size > 1) await onCall(search);

    return jsonResponse({
      items: found.slice((page - 1) * size, page * size),
      page: { page, size, total: found.length },
      kindCounts: { split: found.length, bundle: 0, direct: 0 },
      otherStateTotal: q === null ? null : elsewhere.length,
    });
  },
});
