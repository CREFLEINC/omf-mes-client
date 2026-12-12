
export interface CoverageDraft {
  from: string;
  to: string;
}

export const EMPTY_COVERAGE_DRAFT: CoverageDraft = { from: '', to: '' };

export const toCoverageDraft = (from: string | null, to: string | null): CoverageDraft => ({
  from: from ?? '',
  to: to ?? '',
});

export const fillCoverage = (draft: CoverageDraft, inspectedAt: string): CoverageDraft => ({
  from: draft.from === '' ? inspectedAt : draft.from,
  to: draft.to === '' ? inspectedAt : draft.to,
});

export const isCoverageOutOfOrder = (draft: CoverageDraft): boolean => {
  if (draft.from === '' || draft.to === '') return false;

  const fromOffset = offsetOf(draft.from);
  const toOffset = offsetOf(draft.to);

  if (fromOffset === null || toOffset === null || fromOffset !== toOffset) return false;

  return draft.to < draft.from;
};

const OFFSET_PATTERN = /(Z|[+-]\d{2}:\d{2})$/;

const offsetOf = (value: string): string | null => OFFSET_PATTERN.exec(value)?.[1] ?? null;

export const toCoverageBody = (
  draft: CoverageDraft,
): { coverageFromAt?: string; coverageToAt?: string } => ({
  ...(draft.from === '' ? {} : { coverageFromAt: draft.from }),
  ...(draft.to === '' ? {} : { coverageToAt: draft.to }),
});

export interface CoverageParts {
  date: string;
  time: string;
}

export const EMPTY_COVERAGE_PARTS: CoverageParts = { date: '', time: '' };

const pad = (value: number): string => String(value).padStart(2, '0');

export const toCoverageParts = (value: string): CoverageParts => {
  if (value === '') return EMPTY_COVERAGE_PARTS;

  const at = new Date(value);

  if (Number.isNaN(at.getTime())) return EMPTY_COVERAGE_PARTS;

  return {
    date: `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`,
    time: `${pad(at.getHours())}:${pad(at.getMinutes())}`,
  };
};

export const fromCoverageParts = (parts: CoverageParts): string => {
  if (parts.date === '' || parts.time === '') return '';

  const at = new Date(`${parts.date}T${parts.time}`);

  return Number.isNaN(at.getTime()) ? '' : at.toISOString();
};
