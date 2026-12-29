import { readLocal, writeLocal } from '../../patterns/local-store';
import type { GoodsIssueLineUpsert } from './picking';

export const ISSUED_KEY = 'material-picking-issued';

export interface IssuedRecord {
  idempotencyKey: string;
  pickingOrderId: number;
  lines: GoodsIssueLineUpsert[];
}

const isRecord = (value: unknown): value is IssuedRecord => {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const record = value as Partial<IssuedRecord>;

  return (
    typeof record.idempotencyKey === 'string' &&
    typeof record.pickingOrderId === 'number' &&
    Array.isArray(record.lines)
  );
};

const KEEP = 200;

export const readIssued = async (): Promise<IssuedRecord[]> => {
  const raw = await readLocal(ISSUED_KEY);

  if (raw === null) {
    return [];
  }

  try {
    const parsed: unknown = JSON.parse(raw);

    return Array.isArray(parsed) ? parsed.filter(isRecord) : [];
  } catch {
    return [];
  }
};

export const appendIssued = async (record: IssuedRecord): Promise<IssuedRecord[]> => {
  const next = [...(await readIssued()), record].slice(-KEEP);

  await writeLocal(ISSUED_KEY, JSON.stringify(next));

  return next;
};

export const issuedQtyByLine = (
  records: IssuedRecord[],
  pickingOrderId: number,
  isRejected: (idempotencyKey: string) => boolean,
): Map<number, number> => {
  const byLine = new Map<number, number>();

  for (const record of records) {
    if (record.pickingOrderId !== pickingOrderId || isRejected(record.idempotencyKey)) {
      continue;
    }

    for (const line of record.lines) {
      const lineId = line.pickingLineId;

      if (lineId !== null && lineId !== undefined) {
        byLine.set(lineId, (byLine.get(lineId) ?? 0) + line.issueQty);
      }
    }
  }

  return byLine;
};

export const goodsIssueNoOf = (response: unknown): string | null => {
  if (typeof response !== 'object' || response === null) return null;

  const value = (response as { goodsIssue?: { goodsIssueNo?: unknown } }).goodsIssue?.goodsIssueNo;

  return typeof value === 'string' && value.trim() !== '' ? value : null;
};

export interface SplitIssuedLine {
  pickingLineId: number | null;
  itemId: number | null;
  lotNo: string;
  splitFromLotNo: string;
  issueQty: number;
  uomId: number | null;
}

const isText = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '';

export const splitLinesOf = (response: unknown): SplitIssuedLine[] => {
  if (typeof response !== 'object' || response === null) return [];

  const lines = (response as { lines?: unknown }).lines;

  if (!Array.isArray(lines)) return [];

  return lines.flatMap((each: unknown) => {
    if (typeof each !== 'object' || each === null) return [];

    const line = each as Record<string, unknown>;

    if (!isText(line.splitFromLotNo) || !isText(line.lotNo) || typeof line.issueQty !== 'number') {
      return [];
    }

    return [
      {
        pickingLineId: typeof line.pickingLineId === 'number' ? line.pickingLineId : null,
        itemId: typeof line.itemId === 'number' ? line.itemId : null,
        lotNo: line.lotNo,
        splitFromLotNo: line.splitFromLotNo,
        issueQty: line.issueQty,
        uomId: typeof line.uomId === 'number' ? line.uomId : null,
      },
    ];
  });
};
