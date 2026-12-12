import { isForbidden } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { forbiddenLines } from '../../patterns/forbidden-lines';
import { toApiError } from '../../patterns/request';
import { serverReasonOf } from '../../patterns/server-reason';

const WIP_QTY_EXCEEDED = 'WIP_QTY_EXCEEDED';

export const describeRecordError = (error: unknown, uom = ''): string => {
  const apiError = toApiError(error);

  if (
    apiError.kind === 'validation' &&
    apiError.wipQty !== undefined &&
    apiError.errors.some((item) => item.code === WIP_QTY_EXCEEDED)
  ) {
    const { remainingQty, producedQty, chainedQty = 0, adjustedQty = 0 } = apiError.wipQty;

    return messages.materialInputScan.wip.exceeded(
      uom === '' ? String(remainingQty) : `${String(remainingQty)} ${uom}`,
      String(producedQty),
      String(Number((producedQty - remainingQty - chainedQty + adjustedQty).toFixed(6))),
    );
  }

  if (isForbidden(apiError)) return forbiddenLines(apiError).join(' ');
  switch (apiError.kind) {
    case 'network':
      return messages.httpError.offline;
    case 'http':
      return serverReasonOf(apiError) ?? messages.httpError.description;
    case 'conflict':
      return apiError.message === '' ? messages.httpError.description : apiError.message;
    case 'stateLocked':
    case 'validation': {
      const lines = apiError.errors.map((item) => item.message).join(' ');
      return lines === '' ? messages.httpError.description : lines;
    }
  }
};
