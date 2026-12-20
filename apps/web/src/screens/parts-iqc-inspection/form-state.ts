import type { ItemJudgment } from './judgment';
import { xrfKeyOf, type XrfForm } from './xrf';

export interface MeasurementEdit { itemId: number; sample: number | null; text: string }

export const withMeasurementEdits = (form: PartsIqcForm, edits: readonly MeasurementEdit[]): PartsIqcForm =>
  edits.reduce((next, edit) => edit.sample === null
    ? { ...next, texts: { ...next.texts, [edit.itemId]: edit.text } }
    : withValue(next, edit.itemId, edit.sample, edit.text), form);

export interface PartsIqcForm {
  inspectedAt: string;
  values: Record<number, string[]>;
  checks: Record<number, ItemJudgment>;
  texts: Record<number, string>;
  defects: Record<number, string>;
  visualInspectedQty: string;
  remarks: string;
  xrf: XrfForm;
}

export const emptyForm = (inspectedAt: string): PartsIqcForm => ({
  inspectedAt,
  values: {},
  checks: {},
  texts: {},
  defects: {},
  visualInspectedQty: '',
  remarks: '',
  xrf: {},
});

export interface FormHistory<T = PartsIqcForm> {
  past: T[];
  present: T;
  future: T[];
}

export interface FormSnapshot {
  form: PartsIqcForm;
  lots: readonly number[];
}

const LIMIT = 200;

export type FormAction<T = PartsIqcForm> =
  { type: 'change'; next: T } | { type: 'undo' } | { type: 'redo' } | { type: 'reset'; form: T };

export const startHistory = <T>(form: T): FormHistory<T> => ({
  past: [],
  present: form,
  future: [],
});

export const historyReducer = <T>(state: FormHistory<T>, action: FormAction<T>): FormHistory<T> => {
  switch (action.type) {
    case 'change':
      if (action.next === state.present) return state;
      return {
        past: [...state.past, state.present].slice(-LIMIT),
        present: action.next,
        future: [],
      };
    case 'undo': {
      const previous = state.past.at(-1);
      if (previous === undefined) return state;
      return {
        past: state.past.slice(0, -1),
        present: previous,
        future: [state.present, ...state.future],
      };
    }
    case 'redo': {
      const [next, ...rest] = state.future;
      if (next === undefined) return state;
      return { past: [...state.past, state.present], present: next, future: rest };
    }
    case 'reset':
      return startHistory(action.form);
  }
};

export const stepTarget = <T>(state: FormHistory<T>, type: 'undo' | 'redo'): T | undefined =>
  type === 'undo' ? state.past.at(-1) : state.future[0];

export const withLeadingZero = (text: string): string => (text === '.' ? '0.' : text);

export const denseRow = (
  row: readonly (string | undefined)[] | undefined,
  length: number,
): string[] => Array.from({ length: Math.max(length, row?.length ?? 0) }, (_, i) => row?.[i] ?? '');

export const withValue = (
  form: PartsIqcForm,
  itemId: number,
  index: number,
  text: string,
): PartsIqcForm => {
  const row = denseRow(form.values[itemId], index + 1);
  row[index] = withLeadingZero(text);
  return { ...form, values: { ...form.values, [itemId]: row } };
};

export const numberOf = (text: string | undefined): number | null => {
  const trimmed = (text ?? '').trim();
  if (trimmed === '' || !/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(trimmed)) return null;
  return Number(trimmed);
};

export const countOf = (text: string): number | null => {
  const trimmed = text.trim();
  return /^\d+$/.test(trimmed) ? Number(trimmed) : null;
};

export const sameForm = (a: PartsIqcForm, b: PartsIqcForm): boolean => {
  const key = (form: PartsIqcForm) =>
    JSON.stringify({
      ...form,
      values: Object.fromEntries(
        Object.entries(form.values)
          .map(([id, row]) => [id, Array.from(row, (text) => (text ?? '').trim())] as const)
          .filter(([, row]) => row.some((text) => text !== ''))
          .map(([id, row]) => [id, row.join('|').replace(/\|+$/, '')]),
      ),
      checks: Object.fromEntries(Object.entries(form.checks).filter(([, j]) => j != null)),
      texts: Object.fromEntries(
        Object.entries(form.texts)
          .map(([id, text]) => [id, text.trim()] as const)
          .filter(([, text]) => text !== ''),
      ),
      defects: Object.fromEntries(
        Object.entries(form.defects)
          .map(([id, text]) => [id, text.trim()] as const)
          .filter(([id, text]) => text !== '' && form.checks[Number(id)] === 'REJECTED'),
      ),
      visualInspectedQty: form.visualInspectedQty.trim(),
      remarks: form.remarks.trim(),
      xrf: xrfKeyOf(form.xrf),
    });
  return key(a) === key(b);
};

export const checkRowCount = (
  judgment: ItemJudgment,
  defects: number | null,
  isAql: boolean,
): number => (judgment === 'REJECTED' && isAql ? (defects ?? 1) : 1);

export const defectsFromMeasured = (
  measured: readonly { inspectionItemSpecId: number; judgmentCode?: string | null }[],
  itemId: number,
): string | undefined => {
  const rows = measured.filter(
    (m) => m.inspectionItemSpecId === itemId && m.judgmentCode === 'REJECTED',
  ).length;
  return rows === 0 ? undefined : String(rows);
};
