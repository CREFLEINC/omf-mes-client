import { createIdempotencyKey, isForbidden, type components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useMutation } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import type { PuTone } from '../../patterns/pop-uniform';
import { runRequest, toApiError } from '../../patterns/request';
import type { PrintState } from '../production-result/flow-print';

type DocumentIssue = components['schemas']['DocumentIssue'];

const t = messages.reworkResultRegister.sourceLabel;

export interface SourceLabelInput {
  lotId: number;
  reasonCode: string;
  printerName: string | null;
  workerNo: string;
}

export const useIssueSourceLotLabel = () => {
  const { client } = useApiClient();

  return useMutation({
    mutationFn: async (input: SourceLabelInput): Promise<DocumentIssue> => {
      const data = await runRequest(() =>
        client.POST('/app/document-issues', {
          params: {
            header: { 'Idempotency-Key': createIdempotencyKey(), 'X-Worker-No': input.workerNo },
          },
          body: {
            documentTypeCode: 'PRODUCTION_LOT_LABEL',
            targets: [{ targetTypeCode: 'LOT', targetId: input.lotId, lotId: input.lotId }],
            reissueReasonCode: input.reasonCode,
            ...(input.printerName === null ? {} : { printerName: input.printerName }),
          },
        }),
      );
      const issue = data.items[0];

      if (issue === undefined) throw new Error('발행 기록을 받지 못했습니다.');

      return issue;
    },
  });
};

export interface SourceLabelNote {
  tone: PuTone;
  text: string;
  canRetryReport: boolean;
}

export const issueFailureNoteOf = (cause: unknown): SourceLabelNote => ({
  tone: 'bad',
  text: isForbidden(toApiError(cause)) ? t.forbidden : t.issueFailed,
  canRetryReport: false,
});

export const printNoteOf = (state: PrintState): SourceLabelNote | null => {
  switch (state.phase) {
    case 'succeeded':
      return { tone: 'ok', text: t.printed, canRetryReport: false };
    case 'renditionFailed':
    case 'printFailed':
      return { tone: 'bad', text: t.printFailed, canRetryReport: false };
    case 'shellUnavailable':
      return { tone: 'bad', text: t.shellUnavailable, canRetryReport: false };
    case 'reportFailed':
      return { tone: 'warn', text: t.reportFailed, canRetryReport: true };
    case 'sending':
      return { tone: 'info', text: t.printing, canRetryReport: false };
    case 'idle':
      return null;
  }
};
