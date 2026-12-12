import type { components } from '@omf-mes/api-client';

export type DefectCode = components['schemas']['DefectCode'];

export interface DefectCodeDraft {
  majorId: string;
  minorId: string;
}

export const EMPTY_DEFECT_CODE: DefectCodeDraft = { majorId: '', minorId: '' };

export const majorsOf = (codes: readonly DefectCode[]): DefectCode[] =>
  codes.filter((code) => code.parentDefectCodeId == null && code.isActive !== false);

export const minorsOf = (codes: readonly DefectCode[], majorId: string): DefectCode[] =>
  majorId === ''
    ? []
    : codes.filter(
        (code) => String(code.parentDefectCodeId ?? '') === majorId && code.isActive !== false,
      );

export const optionOf = (code: DefectCode): { value: string; label: string } => ({
  value: String(code.defectCodeId),
  label: `${code.defectCode} · ${code.defectName}`,
});

export const resolveDefectCodeId = (
  codes: readonly DefectCode[],
  draft: DefectCodeDraft,
): number | null => {
  if (draft.majorId === '') return null;
  if (minorsOf(codes, draft.majorId).length > 0 && draft.minorId === '') return null;
  return Number(draft.minorId === '' ? draft.majorId : draft.minorId);
};
