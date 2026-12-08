import type { components } from '@omf-mes/api-client';

import { masterName } from '../../patterns/master-name';
import { parseGoodQty } from './quantity-draft';

type ProductionResultDefectInput = components['schemas']['ProductionResultDefectInput'];

/**
 * 공정에 매핑된 불량 코드. 서버가 상세의 대분류 이름을 함께 싣거나 대분류 줄을 함께 내리는
 * 두 경우를 다 받는다.
 */
export type ProcessDefectCode = components['schemas']['DefectCode'] & {
  parentDefectCode?: string | null;
  parentDefectName?: string | null;
};

/** 불량 한 줄. 수량은 키패드 버퍼(문자열)다. */
export interface DefectRowDraft {
  key: string;
  defectCodeId: number | null;
  qty: string;
}

export interface DefectMajor {
  majorId: number;
  name: string;
  minors: ProcessDefectCode[];
}

/**
 * 고를 수 있는 코드를 대분류 → 상세 두 단으로 묶는다.
 *
 * ⚠ 저장은 상세만 받는다 — 대분류는 묶음 이름일 뿐이라, 상세가 없는 대분류는 내지 않는다.
 */
export const groupDefectCodes = (codes: readonly ProcessDefectCode[]): DefectMajor[] => {
  const majors = new Map<number, DefectMajor>();

  /* 대분류는 묶음 머리라 쓰지 않는 대분류여도 이름을 빌린다 — 고르는 것은 상세다. */
  for (const code of codes) {
    if (code.parentDefectCodeId == null && !majors.has(code.defectCodeId)) {
      majors.set(code.defectCodeId, {
        majorId: code.defectCodeId,
        name: masterName(code, code.defectName),
        minors: [],
      });
    }
  }
  for (const code of codes) {
    const parentId = code.parentDefectCodeId;
    if (parentId == null || !code.isActive) continue;
    const major = majors.get(parentId) ?? {
      majorId: parentId,
      name: code.parentDefectName ?? code.parentDefectCode ?? code.defectName,
      minors: [],
    };
    major.minors.push(code);
    majors.set(parentId, major);
  }

  return [...majors.values()].filter((major) => major.minors.length > 0);
};

/**
 * 처음부터 펼쳐 두는 불량 유형 수(dx-vina 생산실적 입력과 같은 판). 공정에 매핑된 상세 유형의 앞쪽부터다 —
 * 나머지는 [불량 추가]로 그때그때 줄을 더한다. 화면 높이를 넘으면 쪽 넘김이 받는다.
 */
export const PRESET_DEFECT_COUNT = 6;

/** 미리 펼쳐 둘 상세 유형 — 대분류 차례 그대로 앞에서부터. */
export const presetDefectCodes = (majors: readonly DefectMajor[]): ProcessDefectCode[] =>
  majors.flatMap((major) => major.minors).slice(0, PRESET_DEFECT_COUNT);

/** 화면에 서는 불량 줄 — 미리 펼친 유형 줄(빼기 없음)과 [불량 추가]로 더한 줄. */
export interface DefectLine extends DefectRowDraft {
  preset: boolean;
}

/** 미리 펼친 유형 줄의 열쇠 — 수량을 넣기 전에는 `rows` 에 없고 화면에만 선다. */
export const presetRowKey = (defectCodeId: number): string => `preset-${String(defectCodeId)}`;

/**
 * 미리 펼친 유형 줄을 앞에, 더한 줄을 뒤에 둔다. 미리 펼친 유형에 수량을 넣은 줄은 `rows` 에 있고 그 값을 쓴다.
 * 수량이 빈 줄은 보내지 않는다(`toDefectInputs`) — 「안 적었다」와 「불량 없음」이 같은 뜻이다.
 */
export const withPresetLines = (
  presets: readonly ProcessDefectCode[],
  rows: readonly DefectRowDraft[],
): DefectLine[] => {
  const presetIds = new Set(presets.map((code) => code.defectCodeId));
  const presetLines = presets.map((code): DefectLine => {
    const row = rows.find((candidate) => candidate.defectCodeId === code.defectCodeId);
    return row === undefined
      ? {
          key: presetRowKey(code.defectCodeId),
          defectCodeId: code.defectCodeId,
          qty: '',
          preset: true,
        }
      : { ...row, preset: true };
  });
  const added = rows
    .filter((row) => row.defectCodeId === null || !presetIds.has(row.defectCodeId))
    .map((row): DefectLine => ({ ...row, preset: false }));

  return [...presetLines, ...added];
};

/** 유형 이름을 대분류와 상세로 — 줄에서 대분류를 흐리게 앞에 두거나 뺄 때 쓴다. 모르면 둘 다 `null`. */
export const defectNameParts = (
  majors: readonly DefectMajor[],
  defectCodeId: number | null,
): { major: string | null; minor: string | null } => {
  if (defectCodeId === null) return { major: null, minor: null };
  for (const major of majors) {
    const minor = major.minors.find((code) => code.defectCodeId === defectCodeId);
    if (minor !== undefined)
      return { major: major.name, minor: masterName(minor, minor.defectName) };
  }
  return { major: null, minor: null };
};

/** 줄에 보일 유형 이름 — 상세면 「대분류 › 상세」. */
export const defectLabelOf = (
  majors: readonly DefectMajor[],
  defectCodeId: number | null,
): string | null => {
  if (defectCodeId === null) return null;
  for (const major of majors) {
    const minor = major.minors.find((code) => code.defectCodeId === defectCodeId);
    if (minor !== undefined) return `${major.name} › ${masterName(minor, minor.defectName)}`;
  }
  return null;
};

export interface DefectRowCheck {
  /** 유형을 아직 고르지 않았다 */
  typeMissing: boolean;
  /** 수량을 아직 치지 않았다 */
  qtyMissing: boolean;
  /** 같은 유형이 앞 줄에 이미 있다 */
  duplicate: boolean;
  /** 수량을 쳤는데 0 이하거나 숫자가 아니다 */
  qtyInvalid: boolean;
  complete: boolean;
}

export const checkDefectRows = (rows: readonly DefectRowDraft[]): Map<string, DefectRowCheck> => {
  const seen = new Set<number>();
  const checks = new Map<string, DefectRowCheck>();

  for (const row of rows) {
    const qty = parseGoodQty(row.qty);
    const duplicate = row.defectCodeId !== null && seen.has(row.defectCodeId);
    if (row.defectCodeId !== null) seen.add(row.defectCodeId);
    const qtyInvalid = row.qty !== '' && (qty === null || qty <= 0);
    checks.set(row.key, {
      typeMissing: row.defectCodeId === null,
      qtyMissing: row.qty === '',
      duplicate,
      qtyInvalid,
      complete: row.defectCodeId !== null && qty !== null && qty > 0 && !duplicate,
    });
  }

  return checks;
};

/** 모든 줄이 다 찼는가. 줄이 없으면 참이다 — 불량이 없는 실적이다. */
export const areDefectRowsReady = (rows: readonly DefectRowDraft[]): boolean =>
  [...checkDefectRows(rows).values()].every((check) => check.complete);

export const toDefectInputs = (rows: readonly DefectRowDraft[]): ProductionResultDefectInput[] =>
  rows.flatMap((row) => {
    const qty = parseGoodQty(row.qty);
    return row.defectCodeId === null || qty === null || qty <= 0
      ? []
      : [{ defectCodeId: row.defectCodeId, qty }];
  });

/**
 * 작업지시 실적(정정 체인의 끝만)에 실린 불량을 유형별로 더한다 — 칸마다 보이는 「누적」.
 * 정정본은 유형별 내역 전체를 다시 싣으므로 체인의 끝만 더하면 지금 값이다.
 */
export const sumDefectsByCode = (
  results: readonly { defects?: readonly { defectCodeId: number; qty: number }[] }[],
): Map<number, number> => {
  const totals = new Map<number, number>();
  for (const result of results) {
    for (const defect of result.defects ?? []) {
      totals.set(defect.defectCodeId, (totals.get(defect.defectCodeId) ?? 0) + defect.qty);
    }
  }
  return totals;
};
