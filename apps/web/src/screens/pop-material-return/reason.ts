import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { formatBaseQty } from '../../patterns/package-qty';
import { serverReasonOf } from '../../patterns/server-reason';

interface ErrorLine {
  code: string;
  field: string | undefined;
  message: string;
}

const linesOf = (error: ApiError): ErrorLine[] =>
  error.kind === 'validation' || error.kind === 'stateLocked'
    ? error.errors.map((item) => ({ code: item.code, field: item.field, message: item.message }))
    : error.kind === 'network' || error.code === undefined
      ? []
      : [{ code: error.code, field: undefined, message: error.message ?? '' }];

const RETURNABLE_IN_MESSAGE = /\(\D*?([\d.,]+)\s*\)\s*$/u;

const lineIndexOf = (field: string | undefined): number | null => {
  const matched = field === undefined ? null : /^lines\[(\d+)\]/u.exec(field);

  return matched === null ? null : Number(matched[1]);
};

const reasonOfLine = (line: ErrorLine, uomOf: (index: number | null) => string): string | null => {
  const r = messages.materialReturn.reason;

  switch (line.code) {
    case 'NOT_RETURNABLE':
    case 'NOTHING_TO_RETURN':
    case 'WORK_ORDER_MISMATCH':
      return r[line.code];
    case 'INVALID':
      return line.field?.endsWith('.lotId') === true ? r.lotMissing : null;
    case 'RANGE': {
      const found = RETURNABLE_IN_MESSAGE.exec(line.message)?.[1];
      if (line.field?.endsWith('.returnQty') !== true || found === undefined) return null;
      const qty = Number(found.replace(/,/g, ''));

      return r.overReturnable(
        Number.isFinite(qty) ? formatBaseQty(qty, uomOf(lineIndexOf(line.field))) : found,
      );
    }
    default:
      return null;
  }
};

export const returnReasonOf = (
  error: ApiError,
  uomOf: (index: number | null) => string = () => '',
): string | null => {
  const known = linesOf(error)
    .map((line) => reasonOfLine(line, uomOf))
    .filter((text): text is string => text !== null);

  return known.length > 0 ? [...new Set(known)].join(' ') : serverReasonOf(error);
};
