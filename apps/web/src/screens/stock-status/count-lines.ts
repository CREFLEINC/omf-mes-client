import type { ApiClient, components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { runRequest } from '../../patterns/request';
import {
  parseCountedQty,
  parseVarianceReason,
  type LineDraftEntry,
  type LineDrafts,
  type QtyParse,
  type ReasonParse,
} from '../stocktaking/line-draft';
import {
  LOCATION_LINE_PAGE_SIZE,
  toBusinessDate,
  toOccurredAt,
} from '../stocktaking/line-replace-request';
import { toCountLineView, type CountLineView } from '../stocktaking/types';
import { isReasonRequired, isVarianceStale } from '../stocktaking/variance-rule';

const t = messages.stocktaking;

type Client = ApiClient['client'];
type InventoryCountLineReplace = components['schemas']['InventoryCountLineReplace'];
type InventoryCountLineUpsert = components['schemas']['InventoryCountLineUpsert'];

export type AdjustmentLockCode = NonNullable<
  components['schemas']['InventoryCountLine']['adjustmentLockCode']
>;

export interface CountLine extends CountLineView {
  countedAt: string | null;
  currentQty: number | null;
  adjustmentLockCode: AdjustmentLockCode | null;
  lotNo?: string | null;
  item?: { code: string; name: string; nameKo: string | null; nameVi: string | null };
}

export type CountLineFilter =
  | { locationId: number }
  | { itemId: number }
  | { locationId: number; itemId: number }
  | { wholeCount: true };

export interface CountLineSet {
  items: CountLine[];
  total: number;
  isComplete: boolean;
}

export const COUNT_LINE_MAX_PAGES = 100;

export const fetchAllCountLines = async (
  client: Client,
  inventoryCountId: number,
  filter: CountLineFilter,
  signal?: AbortSignal,
): Promise<CountLineSet> => {
  const items: CountLine[] = [];
  let total = 0;
  let page = 1;

  for (;;) {
    const data = await runRequest(() =>
      client.GET('/inventory/counts/{inventoryCountId}/lines', {
        params: {
          path: { inventoryCountId },
          query: {
            ...('wholeCount' in filter ? {} : filter),
            withCurrentQty: true,
            page,
            size: LOCATION_LINE_PAGE_SIZE,
          },
        },
        signal,
      }),
    );

    total = data.page.total;
    items.push(
      ...data.items.map((line) => ({
        ...toCountLineView(line),
        countedAt: line.counted ? line.countedAt : null,
        currentQty: line.currentQty ?? null,
        adjustmentLockCode: line.adjustmentLockCode ?? null,
        lotNo: line.lotNo ?? null,
        ...(line.itemCode === undefined || line.itemName === undefined
          ? {}
          : {
              item: {
                code: line.itemCode,
                name: line.itemName,
                nameKo: line.itemNameKo ?? null,
                nameVi: line.itemNameVi ?? null,
              },
            }),
      })),
    );

    if (items.length >= total || data.items.length === 0 || page >= COUNT_LINE_MAX_PAGES) break;

    page += 1;
  }

  return { items, total, isComplete: items.length >= total };
};

export const qtyTextOf = (drafts: LineDrafts, line: CountLine): string =>
  drafts[line.inventoryCountLineId]?.countedQty ?? (line.counted ? String(line.countedQty) : '');

export const patchLineDraft = (
  drafts: LineDrafts,
  line: CountLine,
  patch: { countedQty?: string; varianceReason?: string },
  now: Date = new Date(),
): LineDrafts => {
  const id = line.inventoryCountLineId;
  const base = drafts[id] ?? {
    countedQty: line.counted ? String(line.countedQty) : '',
    varianceReason: line.varianceReasonCode ?? '',
  };

  return {
    ...drafts,
    [id]: {
      ...base,
      ...patch,
      ...(patch.countedQty === undefined
        ? {}
        : { enteredAt: toOccurredAt(now), bookAtEntry: undefined }),
    },
  };
};

export const withBookAtEntry = (
  drafts: LineDrafts,
  lineId: number,
  enteredAt: string,
  bookAtEntry: number,
): LineDrafts => {
  const entry = drafts[lineId];

  return entry?.enteredAt === enteredAt
    ? { ...drafts, [lineId]: { ...entry, bookAtEntry } }
    : drafts;
};

export const reasonCodeOf = (drafts: LineDrafts, line: CountLine): string =>
  drafts[line.inventoryCountLineId]?.varianceReason ?? line.varianceReasonCode ?? '';

export const isLineEdited = (drafts: LineDrafts, line: CountLine): boolean => {
  const entry = drafts[line.inventoryCountLineId];

  if (entry === undefined) return false;

  const qty = parseCountedQty(entry.countedQty);
  const sameQty = line.counted
    ? qty.kind === 'qty' && qty.value === line.countedQty
    : qty.kind === 'empty';
  const sameReason = entry.varianceReason.trim() === (line.varianceReasonCode ?? '');

  return !(sameQty && sameReason);
};

export const isLineToSave = (drafts: LineDrafts, line: CountLine): boolean => {
  if (isLineEdited(drafts, line)) return true;

  const entry = drafts[line.inventoryCountLineId];

  return entry !== undefined && parseCountedQty(entry.countedQty).kind === 'qty';
};

export const hasEditedLine = (drafts: LineDrafts, lines: readonly CountLine[]): boolean =>
  lines.some((line) => isLineEdited(drafts, line));

export const isZeroVariance = ({
  isBlind,
  systemQty,
  qty,
}: {
  isBlind: boolean;
  systemQty: number | null;
  qty: QtyParse;
}): boolean => !isBlind && systemQty !== null && qty.kind === 'qty' && qty.value === systemQty;

export const liveVarianceOf = ({
  isBlind,
  systemQty,
  qty,
}: {
  isBlind: boolean;
  systemQty: number | null;
  qty: QtyParse;
}): number | null => {
  if (isBlind || systemQty === null || qty.kind !== 'qty') return null;

  return Math.round((qty.value - systemQty) * 1e6) / 1e6;
};

export interface CountInputRow {
  line: CountLine;
  qtyText: string;
  qty: QtyParse;
  reasonCode: string;
  reason: ReasonParse;
  isReasonRequired: boolean;
  isReasonNotNeeded: boolean;
  isVarianceStale: boolean;
  liveVariance: number | null;
  book: number | null;
  isEdited: boolean;
  isPrefilled: boolean;
  isLocked: boolean;
  uomCode: string | null;
}

export type CurrentBooks = ReadonlyMap<number, number>;

export const toCurrentBooks = (
  lines: readonly Pick<CountLine, 'inventoryCountLineId' | 'currentQty'>[],
): Map<number, number> =>
  new Map(
    lines.flatMap((line) =>
      line.currentQty === null
        ? []
        : [[line.inventoryCountLineId, Math.round(line.currentQty * 1e6) / 1e6] as const],
    ),
  );

export const judgedBookOf = (
  line: CountLine,
  currentBooks: CurrentBooks | undefined,
): number | null =>
  currentBooks === undefined
    ? line.systemQty
    : (currentBooks.get(line.inventoryCountLineId) ?? null);

const bookToJudge = (
  line: CountLine,
  drafts: LineDrafts,
  currentBooks: CurrentBooks | undefined,
): number | null => {
  const entry = drafts[line.inventoryCountLineId];

  if (line.counted && entry?.enteredAt === undefined) return line.systemQty;

  return entry?.bookAtEntry ?? judgedBookOf(line, currentBooks);
};

export interface InputRowsInput {
  lines: readonly CountLine[];
  drafts: LineDrafts;
  isBlind: boolean;
  lockedLineIds: ReadonlySet<number>;
  currentBooks?: CurrentBooks;
  prefillBook?: boolean;
  uomOf?: UomScaleOf;
}

export type UomScaleOf = (uomId: number) => { code: string; scale: number } | undefined;

const QTY_MAX_SCALE = 6;
const QTY_INT_LIMIT = 1e14;

export const limitCountedQty = (
  qty: QtyParse,
  text: string,
  uom: { code: string; scale: number } | undefined,
): QtyParse => {
  if (qty.kind !== 'qty') return qty;
  if (qty.value >= QTY_INT_LIMIT) return { kind: 'invalid', message: t.errors.qtyTooLarge };

  const decimals = (text.trim().split('.')[1] ?? '').replace(/0+$/, '').length;
  const scale = Math.min(uom?.scale ?? QTY_MAX_SCALE, QTY_MAX_SCALE);

  return decimals > scale
    ? { kind: 'invalid', message: t.errors.qtyTooManyDecimals(uom?.code ?? null, scale) }
    : qty;
};

const isPrefillLine = ({
  line,
  drafts,
  isBlind,
  lockedLineIds,
  prefillBook,
}: {
  line: CountLine;
  drafts: LineDrafts;
  isBlind: boolean;
  lockedLineIds: ReadonlySet<number>;
  prefillBook: boolean;
}): boolean =>
  prefillBook &&
  !isBlind &&
  !line.counted &&
  line.systemQty !== null &&
  drafts[line.inventoryCountLineId] === undefined &&
  !lockedLineIds.has(line.inventoryCountLineId);

export const withPrefillDrafts = (
  rows: readonly CountInputRow[],
  drafts: LineDrafts,
  starts: LineStarts,
): { drafts: LineDrafts; starts: LineStarts } => {
  const prefilled = rows.filter((row) => row.isPrefilled);

  if (prefilled.length === 0) return { drafts, starts };

  const nextDrafts: Record<number, LineDraftEntry> = { ...drafts };
  const nextStarts: Record<number, LineStart> = { ...starts };

  for (const { line, qtyText } of prefilled) {
    nextDrafts[line.inventoryCountLineId] = { countedQty: qtyText, varianceReason: '' };
    nextStarts[line.inventoryCountLineId] ??= lineStartOf(line);
  }

  return { drafts: nextDrafts, starts: nextStarts };
};

export const toInputRows = ({
  lines,
  drafts,
  isBlind,
  lockedLineIds,
  uomOf,
  prefillBook = false,
  currentBooks,
}: InputRowsInput): CountInputRow[] =>
  lines.map((line) => {
    const isPrefilled = isPrefillLine({ line, drafts, isBlind, lockedLineIds, prefillBook });
    const qtyText = isPrefilled
      ? String(currentBooks?.get(line.inventoryCountLineId) ?? line.systemQty)
      : qtyTextOf(drafts, line);
    const reasonCode = reasonCodeOf(drafts, line);
    const uom = uomOf?.(line.uomId);
    const qty = limitCountedQty(parseCountedQty(qtyText), qtyText, uom);
    const isEdited = isPrefilled || isLineToSave(drafts, line);
    const book = isEdited ? bookToJudge(line, drafts, currentBooks) : line.systemQty;

    const isReasonNotNeeded = isZeroVariance({ isBlind, systemQty: book, qty });

    return {
      line,
      qtyText,
      qty,
      reasonCode: isReasonNotNeeded ? '' : reasonCode,
      reason: parseVarianceReason(isReasonNotNeeded ? '' : reasonCode),
      isReasonNotNeeded,
      isReasonRequired: isReasonRequired({ isBlind, systemQty: book, qty }),
      isVarianceStale: isVarianceStale({ savedQty: line.countedQty, counted: line.counted, qty }),
      liveVariance: liveVarianceOf({ isBlind, systemQty: book, qty }),
      book,
      isEdited,
      isPrefilled,
      isLocked: lockedLineIds.has(line.inventoryCountLineId),
      uomCode: uom?.code ?? null,
    };
  });

export const inputBlockReason = (
  rows: readonly CountInputRow[],
  isReasonListPending: boolean,
): string | null => {
  const edited = rows.filter((row) => row.isEdited);

  if (edited.length === 0) return t.actionReasons.saveNothingEdited;

  const invalidQty = edited.filter((row) => row.qty.kind === 'invalid').length;

  if (invalidQty > 0) return t.actionReasons.saveInvalidQty(invalidQty);

  const needsReason = edited.filter(
    (row) => row.isReasonRequired && row.reason.kind !== 'code',
  ).length;

  if (needsReason > 0) {
    return isReasonListPending
      ? t.actionReasons.saveReasonListPending
      : t.actionReasons.saveNeedsReason(needsReason);
  }

  if (edited.some((row) => row.reason.kind === 'invalid')) return t.actionReasons.saveInvalidReason;

  return null;
};

export const editedLocationIds = (rows: readonly CountInputRow[]): number[] => [
  ...new Set(rows.filter((row) => row.isEdited).map((row) => row.line.locationId)),
];

export type LocationSavePlan =
  | { kind: 'ready'; body: InventoryCountLineReplace; savedLineIds: number[] }
  | { kind: 'blocked'; reason: string };

export interface LocationSaveInput {
  locationId: number;
  set: CountLineSet;
  drafts: LineDrafts;
  isBlind: boolean;
  now: Date;
  currentBooks?: CurrentBooks;
}

export const planLocationSave = ({
  locationId,
  set,
  drafts,
  isBlind,
  now,
  currentBooks,
}: LocationSaveInput): LocationSavePlan => {
  if (!set.isComplete) return { kind: 'blocked', reason: t.actionReasons.saveTruncated };

  const countedAt = toOccurredAt(now);
  const lines: InventoryCountLineUpsert[] = [];
  const savedLineIds: number[] = [];

  for (const line of set.items) {
    if (!isLineToSave(drafts, line)) {
      if (line.counted) {
        lines.push({
          inventoryCountLineId: line.inventoryCountLineId,
          locationId: line.locationId,
          itemId: line.itemId,
          lotId: line.lotId,
          countedQty: line.countedQty,
          uomId: line.uomId,
          countedAt: line.countedAt ?? countedAt,
          ...(line.varianceReasonCode === null ||
          isZeroVariance({
            isBlind,
            systemQty: line.systemQty,
            qty: { kind: 'qty', value: line.countedQty },
          })
            ? {}
            : { varianceReasonCode: line.varianceReasonCode }),
        });
      }

      continue;
    }

    savedLineIds.push(line.inventoryCountLineId);

    const qty = parseCountedQty(qtyTextOf(drafts, line));

    if (qty.kind === 'empty') continue;
    if (qty.kind === 'invalid') {
      return { kind: 'blocked', reason: t.actionReasons.saveInvalidQty(1) };
    }

    const book = bookToJudge(line, drafts, currentBooks);
    const reason = isZeroVariance({ isBlind, systemQty: book, qty })
      ? parseVarianceReason('')
      : parseVarianceReason(reasonCodeOf(drafts, line));

    if (reason.kind === 'invalid')
      return { kind: 'blocked', reason: t.actionReasons.saveInvalidReason };
    if (isReasonRequired({ isBlind, systemQty: book, qty }) && reason.kind !== 'code') {
      return { kind: 'blocked', reason: t.actionReasons.saveNeedsReason(1) };
    }

    lines.push({
      inventoryCountLineId: line.inventoryCountLineId,
      locationId: line.locationId,
      itemId: line.itemId,
      lotId: line.lotId,
      countedQty: qty.value,
      uomId: line.uomId,
      countedAt: drafts[line.inventoryCountLineId]?.enteredAt ?? line.countedAt ?? countedAt,
      ...(reason.kind === 'code' ? { varianceReasonCode: reason.value } : {}),
    });
  }

  return {
    kind: 'ready',
    body: {
      locationId,
      businessDate: toBusinessDate(now),
      occurredAt: toOccurredAt(now),
      lines,
    },
    savedLineIds,
  };
};

export interface LineStart {
  counted: boolean;
  countedQty: number;
  varianceReasonCode: string | null;
}

export type LineStarts = Readonly<Record<number, LineStart>>;

export const lineStartOf = (line: CountLine): LineStart => ({
  counted: line.counted,
  countedQty: line.countedQty,
  varianceReasonCode: line.varianceReasonCode,
});

export const hasForeignChange = (
  starts: LineStarts,
  fresh: readonly CountLine[],
  editedLineIds: readonly number[],
): boolean =>
  editedLineIds.some((id) => {
    const before = starts[id];
    const after = fresh.find((line) => line.inventoryCountLineId === id);

    return (
      before === undefined ||
      after === undefined ||
      before.counted !== after.counted ||
      before.countedQty !== after.countedQty ||
      before.varianceReasonCode !== after.varianceReasonCode
    );
  });

export type CountCellStatus =
  | { kind: 'none' }
  | { kind: 'editing' }
  | { kind: 'done' }
  | { kind: 'uncounted' }
  | { kind: 'partial'; counted: number; total: number };

type StockPlace = Pick<CountLine, 'itemId' | 'lotId'>;

const isSameStock = (line: StockPlace, row: StockPlace): boolean =>
  line.itemId === row.itemId && line.lotId === row.lotId;

export const linesOfLocationRow = (
  row: StockPlace,
  locationLines: readonly CountLine[] | undefined,
  itemLines: readonly CountLine[] | undefined,
): CountLine[] | undefined => {
  const here = locationLines?.filter((line) => isSameStock(line, row));

  if (here === undefined || here.length > 0 || row.lotId === null) return here;

  return itemLines?.filter((line) => isSameStock(line, row));
};

export const countCellStatus = (
  lines: readonly CountLine[],
  drafts: LineDrafts,
): CountCellStatus => {
  if (lines.length === 0) return { kind: 'none' };
  if (hasEditedLine(drafts, lines)) return { kind: 'editing' };

  const counted = lines.filter((line) => line.counted).length;

  if (counted === lines.length) return { kind: 'done' };
  if (counted === 0) return { kind: 'uncounted' };

  return { kind: 'partial', counted, total: lines.length };
};

export const OTHER_LINES_PAGE = 100;

export const visibleOtherLines = (
  targetLines: readonly CountLine[],
  otherLines: readonly CountLine[],
  groupKeyOf: (line: CountLine) => string,
  budget: number,
): CountLine[] => {
  const keys = new Set(targetLines.map(groupKeyOf));
  const sizes = new Map<string, number>();

  for (const line of otherLines) {
    const key = groupKeyOf(line);
    sizes.set(key, (sizes.get(key) ?? 0) + 1);
  }

  let used = 0;

  for (const line of otherLines) {
    const key = groupKeyOf(line);

    if (keys.has(key)) continue;
    if (used >= budget) break;
    keys.add(key);
    used += sizes.get(key) ?? 0;
  }

  return otherLines.filter((line) => keys.has(groupKeyOf(line)));
};
