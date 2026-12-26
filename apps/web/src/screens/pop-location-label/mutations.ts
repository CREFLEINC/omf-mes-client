import { createIdempotencyKey } from '@omf-mes/api-client';
import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest } from '../../patterns/request';
import { readLabelPaper } from '../../patterns/label/label-paper';
import { LabelOverflowError } from '../../patterns/label/sheet';
import { hasPrintBridge, sendToPrinter, type PrintAttempt } from '../../patterns/pop-print';
import { buildLocationLabelBytes, type LocationLabelFields } from './label-tspl';
import { popLocationLabelKeys } from './queries';
import { type DocumentIssue, type DocumentIssueCreate } from './types';

export interface LocationLabelWriteOptions {
  workerNo: string;
  onSuccess: (issued: DocumentIssue[]) => void;
}

const KNOWN_FIELDS = ['reissueReasonCode', 'printerName'] as const;

export const useLocationLabelWrite = ({
  workerNo,
  onSuccess,
}: LocationLabelWriteOptions): MasterWriteResult<DocumentIssueCreate> => {
  const { client } = useApiClient();

  return useMasterWrite<DocumentIssueCreate, { items: DocumentIssue[]; issuedCount: number }>({
    request: (body, headers) =>
      client.POST('/app/document-issues', {
        params: {
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'X-Worker-No': workerNo,
          },
        },
        body,
      }),
    etagPath: null,
    invalidateKeys: [popLocationLabelKeys.summaries, popLocationLabelKeys.allTargets],
    knownFields: KNOWN_FIELDS,
    keyLifetime: 'until-applied',
    onSuccess: (data) => {
      onSuccess(data.items);
    },
  });
};

export interface PrintReport {
  documentIssueLogId: number;
  targetId: number;
  attempt: PrintAttempt;
  reported: boolean;
}

export interface PrintFlowResult {
  reports: PrintReport[];
}

export const usePrintFlow = (
  workerNo: string | null,
  fieldsOf: (record: DocumentIssue) => LocationLabelFields | null,
): UseMutationResult<PrintFlowResult, Error, DocumentIssue[]> => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (issued: DocumentIssue[]): Promise<PrintFlowResult> => {
      const reports: PrintReport[] = [];

      for (const record of issued) {
        const attempt = await printOne(record, fieldsOf(record));
        const reported =
          attempt.kind === 'noBridge' || workerNo === null
            ? false
            : await reportOne(client, workerNo, record.documentIssueLogId, attempt);

        reports.push({
          documentIssueLogId: record.documentIssueLogId,
          targetId: record.target.targetId,
          attempt,
          reported,
        });
      }

      return { reports };
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: popLocationLabelKeys.summaries });
      void queryClient.invalidateQueries({ queryKey: popLocationLabelKeys.allTargets });
    },
  });
};

type Client = ReturnType<typeof useApiClient>['client'];

const printLabel = (record: DocumentIssue): string =>
  `${record.documentTypeCode}-${String(record.target.targetId)}-${String(record.issueSeq)}`;

const printOne = async (
  record: DocumentIssue,
  fields: LocationLabelFields | null,
): Promise<PrintAttempt> => {
  if (!hasPrintBridge()) return { kind: 'noBridge' };

  if (fields === null) return { kind: 'failed', reason: '위치 정보를 찾지 못했습니다' };

  let bytes: Uint8Array;

  try {
    bytes = buildLocationLabelBytes(fields, await readLabelPaper());
  } catch (cause) {
    if (cause instanceof LabelOverflowError) return { kind: 'failed', reason: cause.message };
    throw cause;
  }

  return sendToPrinter(bytes, printLabel(record), 'tspl');
};

type ReportableAttempt = Exclude<PrintAttempt, { kind: 'noBridge' }>;

const reportOne = async (
  client: Client,
  workerNo: string,
  documentIssueLogId: number,
  attempt: ReportableAttempt,
): Promise<boolean> => {
  try {
    await runRequest(() =>
      client.POST('/app/document-issues/{documentIssueLogId}:report-print', {
        params: {
          path: { documentIssueLogId },
          header: { 'Idempotency-Key': createIdempotencyKey(), 'X-Worker-No': workerNo },
        },
        body:
          attempt.kind === 'printed'
            ? { outcome: 'SUCCEEDED' }
            : { outcome: 'FAILED', failureReason: attempt.reason },
      }),
    );

    return true;
  } catch {
    return false;
  }
};
