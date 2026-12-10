import type { ItemJudgment } from './judgment';

/** 입력 칸 글자 그대로 둔다 — 「1.」처럼 쓰는 중인 값을 숫자로 바꾸면 커서 앞 글자가 사라진다. */
export interface PartsIqcForm {
  inspectedAt: string;
  /** 항목 id → 시료 순서대로 입력 글자 */
  values: Record<number, string[]>;
  /** 기타 합격/불합격 항목 id → 판정 */
  checks: Record<number, ItemJudgment>;
  /** 기타 항목 중 텍스트 항목 id → 적은 글(#247 · 사용자 지시 2026-11-10) */
  texts: Record<number, string>;
  /** AQL 기준에서 NG 인 기타 항목 id → 찾은 불량 수 글자(omf-all-around#264) */
  defects: Record<number, string>;
  visualInspectedQty: string;
  remarks: string;
}

export const emptyForm = (inspectedAt: string): PartsIqcForm => ({
  inspectedAt,
  values: {},
  checks: {},
  texts: {},
  defects: {},
  visualInspectedQty: '',
  remarks: '',
});

/**
 * 되돌리기·다시 실행(레퍼런스 화면 아래 줄) — 바뀐 값마다 한 칸씩 쌓는다. 되돌린 뒤 새로 고치면 앞으로 갈 칸을 버린다.
 * 결과 드로어는 양식과 LOT 매칭을 한 칸에 함께 쌓는다(`FormSnapshot` · omf-all-around#356).
 */
export interface FormHistory<T = PartsIqcForm> {
  past: T[];
  present: T;
  future: T[];
}

/** 결과 드로어의 되돌리기 한 칸 — 양식과 고른 자재 관리 LOT. 드로어가 아니면 LOT 은 빈 목록이다. */
export interface FormSnapshot {
  form: PartsIqcForm;
  lots: readonly number[];
}

/** 되돌리기 칸 수 — 측정값 수십 칸을 다 적어도 넘지 않을 만큼. */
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

/** 되돌리기 · 다시 실행이 옮겨 갈 칸 — 없으면 `undefined`. */
export const stepTarget = <T>(state: FormHistory<T>, type: 'undo' | 'redo'): T | undefined =>
  type === 'undo' ? state.past.at(-1) : state.future[0];

/** 빈 칸에서 「.」부터 치면 「0.」으로 채운다(omf-all-around#476). */
export const withLeadingZero = (text: string): string => (text === '.' ? '0.' : text);

/**
 * 시료 줄을 빈자리 없이 `length` 칸 이상으로 — 비운 칸은 ''. 앞 시료를 비운 채 뒤 시료부터 적으면 줄에 빈자리가 생기고, 다음
 * 복사에서 그 자리가 `undefined` 가 되어 「고친 것」 비교가 터지며 입력이 다 날아갔다(현장 오류 2026-12-11).
 */
export const denseRow = (
  row: readonly (string | undefined)[] | undefined,
  length: number,
): string[] => Array.from({ length: Math.max(length, row?.length ?? 0) }, (_, i) => row?.[i] ?? '');

/** 측정값 칸 하나를 바꾼다. */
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

/** 숫자로 읽을 수 있는 글자만 값이다. 빈칸·「-」·「1.2.3」은 아직 값이 아니다. */
export const numberOf = (text: string | undefined): number | null => {
  const trimmed = (text ?? '').trim();
  if (trimmed === '' || !/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(trimmed)) return null;
  return Number(trimmed);
};

/** 수량 칸 — 0 이상 정수만 받는다. */
export const countOf = (text: string): number | null => {
  const trimmed = text.trim();
  return /^\d+$/.test(trimmed) ? Number(trimmed) : null;
};

/**
 * 두 입력이 같은 내용인가 — 빈 칸 · 고르지 않은 판정은 없는 것과 같다. OK 를 눌렀다 풀거나 적었다 지우면 처음과 같다
 * (임시 저장 · 떠날 때 묻기의 기준 · #247 사용자 지시 2026-11-10).
 */
export const sameForm = (a: PartsIqcForm, b: PartsIqcForm): boolean => {
  const key = (form: PartsIqcForm) =>
    JSON.stringify({
      ...form,
      values: Object.fromEntries(
        Object.entries(form.values)
          /* 빈자리 · undefined 가 남은 줄이 와도 빈 칸으로 본다(현장 오류 2026-12-11). */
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
    });
  return key(a) === key(b);
};

/**
 * 기타 항목 하나가 싣는 측정 줄 수 — AQL 기준에서 NG 면 찾은 불량 수만큼 불량 시료 줄을 싣는다(omf-all-around#264).
 * 불량 수를 아직 적지 않았으면 한 줄(저장 · 제출은 따로 막는다).
 */
export const checkRowCount = (
  judgment: ItemJudgment,
  defects: number | null,
  isAql: boolean,
): number => (judgment === 'REJECTED' && isAql ? (defects ?? 1) : 1);

/** 임시 저장한 회차를 다시 열 때 — AQL 기준이면 그 항목의 불량 시료 줄 수가 불량 수다. 없으면 `undefined`. */
export const defectsFromMeasured = (
  measured: readonly { inspectionItemSpecId: number; judgmentCode?: string | null }[],
  itemId: number,
): string | undefined => {
  const rows = measured.filter(
    (m) => m.inspectionItemSpecId === itemId && m.judgmentCode === 'REJECTED',
  ).length;
  return rows === 0 ? undefined : String(rows);
};
