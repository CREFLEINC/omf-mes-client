
const PREFIX = 'OMF-GIL';
const SEPARATOR = '|';

export type ScannedCode =
  | { kind: 'issueLine'; goodsIssueLineId: number; goodsIssueNo: string; lineNo: number | null }
  | { kind: 'issueNo'; goodsIssueNo: string };

const toPositiveInt = (value: string | undefined): number | null => {
  if (value === undefined || value.trim() === '') return null;

  const parsed = Number(value);

  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
};

export const parseScannedCode = (raw: string): ScannedCode => {
  const trimmed = raw.trim();

  if (!trimmed.startsWith(`${PREFIX}${SEPARATOR}`)) {
    return { kind: 'issueNo', goodsIssueNo: trimmed };
  }

  const [, lineId, issueNo, lineNo] = trimmed.split(SEPARATOR);
  const goodsIssueLineId = toPositiveInt(lineId);
  const goodsIssueNo = issueNo?.trim() ?? '';

  if (goodsIssueLineId === null) return { kind: 'issueNo', goodsIssueNo };

  return { kind: 'issueLine', goodsIssueLineId, goodsIssueNo, lineNo: toPositiveInt(lineNo) };
};
