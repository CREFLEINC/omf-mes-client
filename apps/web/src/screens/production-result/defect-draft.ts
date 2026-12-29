import type { components } from '@omf-mes/api-client';

import { masterName } from '../../patterns/master-name';
import { parseGoodQty } from './quantity-draft';

type ProductionResultDefectInput = components['schemas']['ProductionResultDefectInput'];

export type ProcessDefectCode = components['schemas']['DefectCode'] & {
  parentDefectCode?: string | null;
  parentDefectName?: string | null;
};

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

export const groupDefectCodes = (codes: readonly ProcessDefectCode[]): DefectMajor[] => {
  const majors = new Map<number, DefectMajor>();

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

export const withoutDefectCodes = (
  majors: readonly DefectMajor[],
  hidden: ReadonlySet<number | null>,
): DefectMajor[] =>
  majors
    .map((major) => ({
      ...major,
      minors: major.minors.filter((code) => !hidden.has(code.defectCodeId)),
    }))
    .filter((major) => major.minors.length > 0);

export const PRESET_DEFECT_COUNT = 12;

export const presetDefectCodes = (majors: readonly DefectMajor[]): ProcessDefectCode[] =>
  majors.flatMap((major) => major.minors).slice(0, PRESET_DEFECT_COUNT);

export interface DefectLine extends DefectRowDraft {
  preset: boolean;
}

export const presetRowKey = (defectCodeId: number): string => `preset-${String(defectCodeId)}`;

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
  typeMissing: boolean;
  qtyMissing: boolean;
  duplicate: boolean;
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

export const areDefectRowsReady = (rows: readonly DefectRowDraft[]): boolean =>
  [...checkDefectRows(rows).values()].every((check) => check.complete);

export const toDefectInputs = (rows: readonly DefectRowDraft[]): ProductionResultDefectInput[] =>
  rows.flatMap((row) => {
    const qty = parseGoodQty(row.qty);
    return row.defectCodeId === null || qty === null || qty <= 0
      ? []
      : [{ defectCodeId: row.defectCodeId, qty }];
  });

export const sumDefectQty = (defects: readonly { qty: number }[]): number =>
  Number(defects.reduce((total, defect) => total + defect.qty, 0).toFixed(6));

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
