import type { StockScope } from '../../patterns/stock-scope';
import { BATCH_FIELDS, filledRows, newRow, withTrailingBlank, type BatchRow } from './batch-rows';

export const DEFAULT_REASON = 'OPENING_STOCK';

export interface BatchDraft {
  rows: BatchRow[];
  reasonCode: string;
  remarks: string;
}

export const emptyDraft = (): BatchDraft => ({
  rows: withTrailingBlank([]),
  reasonCode: DEFAULT_REASON,
  remarks: '',
});

const storageKey = (scope: StockScope, plantId: number | null): string =>
  `omf-mes:stock-direct-registration:batch:v1:${scope}:${plantId === null ? 'none' : String(plantId)}`;

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

export const loadDraft = (scope: StockScope, plantId: number | null): BatchDraft => {
  try {
    const raw = globalThis.localStorage.getItem(storageKey(scope, plantId));
    if (raw === null) return emptyDraft();
    const parsed = JSON.parse(raw) as { rows?: unknown; reasonCode?: unknown; remarks?: unknown };
    const rows = Array.isArray(parsed.rows)
      ? parsed.rows.map((row: unknown) => {
          const source = (typeof row === 'object' && row !== null ? row : {}) as Record<
            string,
            unknown
          >;
          return newRow(
            Object.fromEntries(BATCH_FIELDS.map((field) => [field, text(source[field])])),
          );
        })
      : [];
    return {
      rows: withTrailingBlank(rows),
      reasonCode: text(parsed.reasonCode) === '' ? DEFAULT_REASON : text(parsed.reasonCode),
      remarks: text(parsed.remarks),
    };
  } catch {
    return emptyDraft();
  }
};

export const saveDraft = (scope: StockScope, plantId: number | null, draft: BatchDraft): void => {
  const key = storageKey(scope, plantId);
  try {
    const rows = filledRows(draft.rows).map((row) =>
      Object.fromEntries(BATCH_FIELDS.map((field) => [field, row[field]])),
    );
    if (rows.length === 0 && draft.remarks.trim() === '' && draft.reasonCode === DEFAULT_REASON) {
      globalThis.localStorage.removeItem(key);
      return;
    }
    globalThis.localStorage.setItem(
      key,
      JSON.stringify({ rows, reasonCode: draft.reasonCode, remarks: draft.remarks }),
    );
  } catch {
    return;
  }
};
