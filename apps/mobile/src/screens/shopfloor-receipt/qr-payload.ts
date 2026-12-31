import { cartIdOfLabel } from '../../patterns/picking-cart';

const KIND_BY_PREFIX = { 'OMF-GIL': 'issueLine', 'OMF-GIB': 'issueBundle' } as const;
const SEPARATOR = '|';

export type ScannedCode =
  | {
      kind: 'issueLine' | 'issueBundle';
      goodsIssueLineId: number;
      goodsIssueNo: string;
      lineNo: number | null;
    }
  | { kind: 'cart'; pickingCartId: number }
  | { kind: 'issueNo'; goodsIssueNo: string };

const toPositiveInt = (value: string | undefined): number | null => {
  if (value === undefined || value.trim() === '') return null;

  const parsed = Number(value);

  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
};

export const parseScannedCode = (raw: string): ScannedCode => {
  const trimmed = raw.trim();

  const pickingCartId = cartIdOfLabel(trimmed);
  if (pickingCartId !== null) return { kind: 'cart', pickingCartId };

  const [prefix, lineId, issueNo, lineNo] = trimmed.split(SEPARATOR);

  if (lineId === undefined || (prefix !== 'OMF-GIL' && prefix !== 'OMF-GIB')) {
    return { kind: 'issueNo', goodsIssueNo: trimmed };
  }

  const goodsIssueLineId = toPositiveInt(lineId);
  const goodsIssueNo = issueNo?.trim() ?? '';

  if (goodsIssueLineId === null) return { kind: 'issueNo', goodsIssueNo };

  return {
    kind: KIND_BY_PREFIX[prefix],
    goodsIssueLineId,
    goodsIssueNo,
    lineNo: toPositiveInt(lineNo),
  };
};
