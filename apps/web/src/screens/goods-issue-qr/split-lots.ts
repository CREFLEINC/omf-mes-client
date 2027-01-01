import { requestNoOf, demandLineCodes, demandLines, type components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages, fetchNewestPages } from '../../patterns/fetch-all-pages';
import {
  isSmallLabelPaper,
  type IssueSheetFields,
  type RemainingSheetFields,
} from '../../patterns/label/split-sheet';
import type { LabelPaperSize } from '../../patterns/label/sheet';
import { localName } from '../../patterns/master-name';
import type { MaterialLotLabelLot } from '../../patterns/material-lot-label-print';
import { formatPlantDateTime, plantToday, toPlantDateTimeParts } from '../../patterns/plant-time';
import { runRequest } from '../../patterns/request';
import type { Period } from '../pop-work-history/period';

export type SplitMaterialLot = components['schemas']['SplitMaterialLot'];

export type LabelState = 'UNPRINTED' | 'PRINTED';

export type PrintedPeriod = 'today' | 'week' | 'month';

export type LabelRange = PrintedPeriod | Period;

export const PRINTED_PERIODS: readonly PrintedPeriod[] = ['today', 'week', 'month'];

const PERIOD_DAYS: Record<PrintedPeriod, number> = { today: 0, week: 6, month: 29 };

export const PRINT_FAILED = 'FAILED';

export const splitLotKeys = {
  all: ['split-material-lots'] as const,
  list: (plantId: number | null, state: LabelState, period: LabelRange) =>
    ['split-material-lots', plantId, state, state === 'PRINTED' ? period : null] as const,
  unprintedOfLots: (plantId: number | null, lotIds: readonly number[]) =>
    ['split-material-lots', plantId, 'UNPRINTED', 'lots', lotIds] as const,
};

const daysBefore = (date: string, days: number): string => {
  const at = new Date(`${date}T00:00:00Z`);

  at.setUTCDate(at.getUTCDate() - days);

  return at.toISOString().slice(0, 10);
};

export const issuedRangeOf = (
  period: LabelRange,
  now: Date = new Date(),
): { issuedFrom: string; issuedTo: string } => {
  if (typeof period !== 'string') return { issuedFrom: period.from, issuedTo: period.to };

  const today = plantToday(now);

  return { issuedFrom: daysBefore(today, PERIOD_DAYS[period]), issuedTo: today };
};

export interface SplitLotList {
  items: SplitMaterialLot[];
  unprintedCount: number;
  truncated: boolean;
}

export const useSplitMaterialLots = (
  plantId: number | null,
  state: LabelState,
  period: LabelRange,
): UseQueryResult<SplitLotList> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: splitLotKeys.list(plantId, state, period),
    enabled: plantId !== null,
    queryFn: async ({ signal }) => {
      let unprintedCount = 0;
      const range = state === 'PRINTED' ? issuedRangeOf(period) : {};
      const fetchPage = async (page: number, size: number) => {
        const data = await runRequest(() =>
          client.GET('/logistics/split-material-lots', {
            params: {
              query: { plantId: plantId ?? 0, labelState: state, page, size, ...range },
            },
            signal,
          }),
        );

        if (page === 1) unprintedCount = data.unprintedCount;

        return data;
      };
      const all =
        state === 'UNPRINTED'
          ? await fetchNewestPages(fetchPage, listRowKey)
          : await fetchAllPages(fetchPage);

      return { items: all.items, unprintedCount, truncated: all.truncated };
    },
  });
};

const LOTS_PER_REQUEST = 200;

export const useUnprintedSplitLotsOf = (
  plantId: number | null,
  lotIds: readonly number[],
): UseQueryResult<SplitMaterialLot[]> => {
  const { client } = useApiClient();
  const wanted = [...new Set(lotIds)].sort((left, right) => left - right);

  return useQuery({
    queryKey: splitLotKeys.unprintedOfLots(plantId, wanted),
    enabled: plantId !== null,
    queryFn: async ({ signal }) => {
      const groups = Array.from(
        { length: Math.ceil(wanted.length / LOTS_PER_REQUEST) },
        (_, index) => wanted.slice(index * LOTS_PER_REQUEST, (index + 1) * LOTS_PER_REQUEST),
      );
      const found = await Promise.all(
        groups.map((group) =>
          fetchAllPages((page, size) =>
            runRequest(() =>
              client.GET('/logistics/split-material-lots', {
                params: {
                  query: {
                    plantId: plantId ?? 0,
                    labelState: 'UNPRINTED',
                    lotIds: group,
                    page,
                    size,
                  },
                },
                signal,
              }),
            ),
          ),
        ),
      );

      return found.flatMap((each) => each.items);
    },
  });
};

export const isUnprinted = (lot: SplitMaterialLot): boolean =>
  lot.labelIssue === null || lot.labelIssue.lastPrintOutcomeCode === PRINT_FAILED;

export const isRemainingParent = (lot: SplitMaterialLot): boolean =>
  lot.rowKind === 'REMAINING_PARENT';

export const isServerReasoned = (lot: SplitMaterialLot): boolean =>
  isRemainingParent(lot) &&
  lot.labelIssue !== null &&
  Date.parse(lot.labelIssue.lastIssuedAt) < Date.parse(lot.splitAt);

export const needsReissueReason = (lot: SplitMaterialLot): boolean =>
  lot.labelIssue !== null && !isServerReasoned(lot);

export interface SplitSource {
  kind: 'issue' | 'picking';
  no: string;
  lineNo: number;
}

export const sourceOf = (lot: SplitMaterialLot): SplitSource | null =>
  lot.goodsIssue !== null
    ? { kind: 'issue', no: lot.goodsIssue.goodsIssueNo, lineNo: lot.goodsIssue.lineNo }
    : lot.pickingOrder === null || lot.pickingOrder === undefined
      ? null
      : { kind: 'picking', no: requestNoOf(lot.pickingOrder), lineNo: lot.pickingOrder.lineNo };

const sourceKeyOf = (lot: SplitMaterialLot): string =>
  lot.goodsIssue !== null
    ? `issue-${String(lot.goodsIssue.goodsIssueId)}`
    : `picking-${String(lot.pickingOrder?.pickingOrderId ?? 0)}`;

const sourceLineOf = (lot: SplitMaterialLot): number =>
  lot.goodsIssue?.goodsIssueLineId ?? lot.pickingOrder?.pickingLineId ?? 0;

export const familyKey = (lot: SplitMaterialLot): string =>
  `${sourceKeyOf(lot)}:${String(isRemainingParent(lot) ? lot.lotId : (lot.parentLot?.lotId ?? lot.lotId))}`;

const listRowKey = (lot: SplitMaterialLot): string =>
  `${sourceKeyOf(lot)}:${String(sourceLineOf(lot))}:${lot.rowKind}:${String(lot.lotId)}`;

export interface SplitLotGroup {
  key: string;
  parentLotNo: string;
  lots: SplitMaterialLot[];
}

export const groupSplitLots = (lots: readonly SplitMaterialLot[]): SplitLotGroup[] => {
  const groups = new Map<string, SplitMaterialLot[]>();

  for (const lot of lots) {
    const key = familyKey(lot);
    groups.set(key, [...(groups.get(key) ?? []), lot]);
  }

  return [...groups].map(([key, members]) => {
    const ordered = [...members].sort(
      (left, right) =>
        Number(isRemainingParent(left)) - Number(isRemainingParent(right)) ||
        left.lotNo.localeCompare(right.lotNo, 'en-US', { numeric: true }),
    );
    const parentLotNo =
      ordered.find(isRemainingParent)?.lotNo ??
      ordered.find((lot) => lot.parentLot !== null)?.parentLot?.lotNo ??
      '';

    return { key, parentLotNo, lots: ordered };
  });
};

export const siblingIds = (lots: readonly SplitMaterialLot[], lot: SplitMaterialLot): number[] =>
  isRemainingParent(lot)
    ? [lot.lotId]
    : lots
        .filter(
          (each) =>
            each.lotId === lot.lotId ||
            (!isRemainingParent(each) && familyKey(each) === familyKey(lot)),
        )
        .map((each) => each.lotId);

export const packageGroupNotes = (
  lots: readonly SplitMaterialLot[],
  format: (qty: number) => string,
): Map<string, string> => {
  const groups = new Map<string, SplitMaterialLot[]>();
  for (const lot of lots) {
    if (isRemainingParent(lot)) continue;
    const key = familyKey(lot);
    groups.set(key, [...(groups.get(key) ?? []), lot]);
  }
  const notes = new Map<string, string>();
  for (const [key, pieces] of groups) {
    const [first] = pieces;
    if (first === undefined || pieces.length < 2) continue;
    const qtys = pieces.map((piece) => piece.qty);
    const bag = Math.max(...qtys);
    const odd = qtys.filter((qty) => qty !== bag);
    const [rest] = odd;
    if (odd.length > 1 || qtys.length - odd.length < 2) continue;
    const full = qtys.length - odd.length;
    notes.set(
      key,
      messages.packageFit.labelGroup(
        format(bag),
        full,
        rest === undefined ? null : format(rest),
        first.uomCode,
      ),
    );
  }
  return notes;
};

export const comparePrintOrder = (left: SplitMaterialLot, right: SplitMaterialLot): number =>
  left.splitAt.localeCompare(right.splitAt) ||
  sourceLineOf(left) - sourceLineOf(right) ||
  Number(isRemainingParent(left)) - Number(isRemainingParent(right));

export const sortForPrint = (lots: readonly SplitMaterialLot[]): SplitMaterialLot[] => {
  const ordered = [...lots].sort(comparePrintOrder);
  const itemRank = new Map<number, number>();
  for (const lot of ordered) {
    if (!itemRank.has(lot.item.itemId)) itemRank.set(lot.item.itemId, itemRank.size);
  }
  return ordered.sort(
    (left, right) =>
      (itemRank.get(left.item.itemId) ?? 0) - (itemRank.get(right.item.itemId) ?? 0) ||
      comparePrintOrder(left, right),
  );
};

export const nextIssueSeq = (lot: SplitMaterialLot): number =>
  (lot.labelIssue?.lastIssueSeq ?? 0) + 1;

export const matchesSplitLot = (lot: SplitMaterialLot, query: string): boolean => {
  const needle = query.trim().toLocaleLowerCase('en-US');

  if (needle === '') return true;

  return [
    lot.lotNo,
    lot.parentLot?.lotNo ?? '',
    sourceOf(lot)?.no ?? '',
    lot.item.itemCode,
    lot.item.itemName,
  ].some((value) => value.toLocaleLowerCase('en-US').includes(needle));
};

export const usesRemainingSheet = (
  lot: SplitMaterialLot,
  paper: LabelPaperSize | null,
): paper is LabelPaperSize => isRemainingParent(lot) && isSmallLabelPaper(paper);

export const toRemainingFields = (
  lot: SplitMaterialLot,
  issueSeq: number,
  lotNo: string = lot.lotNo,
  now: Date = new Date(),
): RemainingSheetFields => ({
  itemCode: lot.item.itemCode,
  lotNo,
  qty: lot.qty,
  uomCode: lot.uomCode,
  issuedAt: formatPlantDateTime(now.toISOString())?.slice(5) ?? null,
  issueSeq,
  locationCode: lot.location?.locationCode ?? null,
  locationAliasName: lot.location?.aliasName ?? null,
});

export const usesIssueSheet = (
  lot: SplitMaterialLot,
  paper: LabelPaperSize | null,
): paper is LabelPaperSize => !isRemainingParent(lot) && isSmallLabelPaper(paper);

export const toIssueFields = (
  lot: SplitMaterialLot,
  issueSeq: number,
  lotNo: string = lot.lotNo,
): IssueSheetFields => ({
  itemCode: lot.item.itemCode,
  lotNo,
  qty: lot.qty,
  uomCode: lot.uomCode,
  issuedOn: toPlantDateTimeParts(lot.splitAt)?.date ?? null,
  issueSeq,
  lineCodes: demandLineCodes(lot.demandWorkOrders),
});

export const toLabelLot = (lot: SplitMaterialLot): MaterialLotLabelLot => ({
  itemCode: lot.item.itemCode,
  itemName: lot.item.itemName,
  lotNo: lot.lotNo,
  lotQty: lot.qty,
  uomCode: lot.uomCode,
  supplierCode: isRemainingParent(lot) ? (lot.supplier?.supplierCode ?? null) : null,
  supplierName: isRemainingParent(lot) ? (lot.supplier?.supplierName ?? null) : null,
  package: null,
  lineCodes: demandLines(lot.demandWorkOrders).map((line) => localName(line.lineName, line.nameVi)),
});
