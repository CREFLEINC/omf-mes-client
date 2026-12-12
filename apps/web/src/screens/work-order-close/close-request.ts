import type { components } from '@omf-mes/api-client';

import type { WorkOrderCloseRemainderDisposition } from './close-input-draft';

type WorkOrderClose = components['schemas']['WorkOrderClose'];
type WorkOrderCloseCompletionJudgment =
  components['schemas']['WorkOrderProgress']['completionJudgmentCode'];

export interface WorkOrderCloseRequestInput {
  completionJudgmentCode: WorkOrderCloseCompletionJudgment;
  remainderDispositionCode: WorkOrderCloseRemainderDisposition | null;
  reasonCode: string;
  remarks: string;
}

export const toWorkOrderCloseRequest = (
  input: WorkOrderCloseRequestInput,
): WorkOrderClose | null => {
  const reasonCode = input.reasonCode.trim();
  const remarks = input.remarks.trim();

  if (input.completionJudgmentCode === 'UNDER') {
    if (input.remainderDispositionCode === null || reasonCode === '') {
      return null;
    }

    return {
      remainderDispositionCode: input.remainderDispositionCode,
      reasonCode,
      ...(input.remainderDispositionCode === 'WRITE_OFF' && remarks !== '' ? { remarks } : {}),
    };
  }

  if (input.completionJudgmentCode === 'OVER') {
    return reasonCode === '' ? null : { reasonCode };
  }

  return {};
};
