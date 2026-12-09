import type { DefectRowDraft } from './defect-draft';

/**
 * 생산 작업에서 **아직 보내지 않은 입력**(양품 수량 · 불량 줄)을 단말이 붙들어 둔다(사용자 지시 2026-12-10).
 *
 * 입력 중에 공통 이동 메뉴 · 작업 단계 줄을 잘못 눌러 다른 화면에 다녀오면 화면이 새로 서면서 입력이 지워졌다.
 * 다시 들어오면 떠날 때의 값을 그대로 되살린다. 떠날 때 묻지는 않는다(공유계약 G-34) — 값이 남으니 물을 까닭이 없다.
 *
 * - 작업자 · 작업지시마다 하나다. 다른 작업자는 앞사람이 치다 만 값을 보지 않는다.
 * - 어느 LOT 의 입력인지 함께 적는다. 다녀온 사이에 LOT 이 바뀌었으면 수량은 새 LOT 의 계획 수량으로 선다.
 * - 보냈거나(큐에 넣음) 칸이 처음 값 그대로면 지운다.
 * - 세션 저장소에 둔다 — 단말 프로그램을 끄면 사라진다. 그래도 오래 켜 둔 단말에서 지난 교대의 값이 살아나지
 *   않게 `MAX_AGE_MS` 가 지나면 버린다.
 *
 * ⚠ 저장소 읽기·쓰기를 감싼다 — 저장이 막힌 환경에서 닿는 것만으로 던지는 브라우저가 있다(`sent-defects` 와 같은
 *   사정). 못 쓰면 종전처럼 다녀오면 비어 있다.
 */
export const INPUT_DRAFT_STORAGE_KEY = 'omf-mes.production-result.input-draft';

/** 되살리는 기한 — 한 교대(12시간)를 넘긴 입력은 버린다. */
export const MAX_AGE_MS = 12 * 60 * 60 * 1000;

/** 붙들어 두는 작업지시 수 — 오래된 것부터 버린다. */
const MAX_DRAFTS = 20;

export interface InputDraft {
  /** 입력하던 때의 현재 LOT. LOT 이 없을 때(불량만 적기)는 `null`. */
  lotId: number | null;
  /** 양품 수량 칸 — 키패드 버퍼 그대로. */
  goodQty: string;
  defectRows: DefectRowDraft[];
}

interface StoredDraft extends InputDraft {
  /** 적은 때(ms). */
  at: number;
}

type Stored = Record<string, StoredDraft>;

const keyOf = (workerNo: string, workOrderId: number): string =>
  `${workerNo}|${String(workOrderId)}`;

const readAll = (): Stored => {
  try {
    const raw = globalThis.sessionStorage.getItem(INPUT_DRAFT_STORAGE_KEY);
    if (raw === null) return {};
    const parsed: unknown = JSON.parse(raw);

    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Stored)
      : {};
  } catch {
    return {};
  }
};

const writeAll = (stored: Stored): void => {
  try {
    if (Object.keys(stored).length === 0) {
      globalThis.sessionStorage.removeItem(INPUT_DRAFT_STORAGE_KEY);
      return;
    }
    globalThis.sessionStorage.setItem(INPUT_DRAFT_STORAGE_KEY, JSON.stringify(stored));
  } catch {
    /* 저장이 막혔다 — 되살리지 못할 뿐이다. */
  }
};

const isDefectRow = (value: unknown): value is DefectRowDraft => {
  if (typeof value !== 'object' || value === null) return false;
  const row = value as DefectRowDraft;

  return (
    typeof row.key === 'string' &&
    typeof row.qty === 'string' &&
    (row.defectCodeId === null || typeof row.defectCodeId === 'number')
  );
};

const isStoredDraft = (value: unknown): value is StoredDraft => {
  if (typeof value !== 'object' || value === null) return false;
  const draft = value as StoredDraft;

  return (
    (draft.lotId === null || typeof draft.lotId === 'number') &&
    typeof draft.goodQty === 'string' &&
    Array.isArray(draft.defectRows) &&
    draft.defectRows.every(isDefectRow) &&
    typeof draft.at === 'number'
  );
};

/** 이 작업자 · 작업지시의 보내지 않은 입력. 없거나 기한이 지났으면 `null`. */
export const readInputDraft = (
  workerNo: string,
  workOrderId: number,
  now: number = Date.now(),
): InputDraft | null => {
  const draft = readAll()[keyOf(workerNo, workOrderId)];
  if (!isStoredDraft(draft) || now - draft.at > MAX_AGE_MS) return null;

  return { lotId: draft.lotId, goodQty: draft.goodQty, defectRows: draft.defectRows };
};

/** 입력을 적는다. `null` 이면 지운다(보냈거나 처음 값 그대로). */
export const keepInputDraft = (
  workerNo: string,
  workOrderId: number,
  draft: InputDraft | null,
  now: number = Date.now(),
): void => {
  const stored = readAll();
  const key = keyOf(workerNo, workOrderId);
  if (draft === null) {
    if (!(key in stored)) return;
    delete stored[key];
    writeAll(stored);
    return;
  }
  /* 지금 적는 것을 맨 뒤로 — 넘치면 앞(오래된 것)부터 버린다. */
  delete stored[key];
  stored[key] = { ...draft, at: now };
  const keys = Object.keys(stored);
  for (const old of keys.slice(0, Math.max(0, keys.length - MAX_DRAFTS))) delete stored[old];
  writeAll(stored);
};

/**
 * 되살린 줄 다음에 쓸 줄 번호 — [불량 추가]가 만드는 열쇠(`defect-N`)가 되살린 줄과 겹치지 않게 한다.
 */
export const nextDefectKeyAfter = (rows: readonly DefectRowDraft[]): number =>
  rows.reduce((max, row) => {
    const match = /^defect-(\d+)$/.exec(row.key);

    return match === null ? max : Math.max(max, Number(match[1]) + 1);
  }, 1);
