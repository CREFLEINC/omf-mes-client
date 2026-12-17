import { createIdempotencyKey, type ApiClient } from '@omf-mes/api-client';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';

type Client = ApiClient['client'];
type AttachmentUpload = NonNullable<Parameters<Client['POST']>[1]>['body'];

const RESULT_TARGET = 'INSPECTION_RESULT';

export const xrfReportKeys = {
  list: (inspectionResultId: number) =>
    ['inspection-documents', RESULT_TARGET, inspectionResultId] as const,
};

export interface XrfReports {
  ready: boolean;
  fileNameOf: (attachmentId: number) => string | null;
  upload: (file: File) => Promise<number | null>;
  open: (attachmentId: number) => Promise<boolean>;
}

export const useXrfReports = (inspectionResultId: number | null): XrfReports => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const files = useQuery({
    queryKey: xrfReportKeys.list(inspectionResultId ?? 0),
    enabled: inspectionResultId !== null,
    queryFn: () =>
      runRequest(() =>
        client.GET('/app/attachments', {
          params: {
            query: { targetTypeCode: RESULT_TARGET, targetId: inspectionResultId as number },
          },
        }),
      ).then((response) => response.items),
  });

  const fileNameOf = (attachmentId: number): string | null =>
    files.data?.find((file) => file.attachmentId === attachmentId)?.fileName ?? null;

  const upload = async (file: File): Promise<number | null> => {
    if (inspectionResultId === null) return null;
    const form = new FormData();
    form.append('targetTypeCode', RESULT_TARGET);
    form.append('targetId', String(inspectionResultId));
    form.append('file', file);
    try {
      const result = await client.POST('/app/attachments', {
        params: { header: { 'Idempotency-Key': createIdempotencyKey() } },
        body: form as unknown as AttachmentUpload,
      });
      if (result.data === undefined) return null;
      await queryClient.invalidateQueries({ queryKey: xrfReportKeys.list(inspectionResultId) });
      return result.data.attachmentId;
    } catch {
      return null;
    }
  };

  const open = async (attachmentId: number): Promise<boolean> => {
    try {
      const blob = (await runRequest(() =>
        client.GET('/app/attachments/{attachmentId}/content', {
          params: { path: { attachmentId } },
          parseAs: 'blob',
        }),
      )) as Blob;
      const url = URL.createObjectURL(blob);
      if (window.open(url, '_blank') === null) {
        const link = document.createElement('a');
        link.href = url;
        link.download = fileNameOf(attachmentId) ?? String(attachmentId);
        link.click();
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      return true;
    } catch {
      return false;
    }
  };

  return { ready: inspectionResultId !== null, fileNameOf, upload, open };
};
