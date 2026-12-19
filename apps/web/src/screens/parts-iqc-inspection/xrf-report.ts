import { messages } from '@omf-mes/i18n';
import { createIdempotencyKey, type ApiClient } from '@omf-mes/api-client';
import { useRef } from 'react';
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

export const useXrfReports = (inspectionResultId: number | null) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const pending = useRef(new Map<number, { file: File; uploadedId?: number }>());
  const nextId = useRef(-1);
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
    pending.current.get(attachmentId)?.file.name ??
    files.data?.find((file) => file.attachmentId === attachmentId)?.fileName ??
    null;

  const uploadToResult = async (file: File, resultId: number): Promise<number | null> => {
    const form = new FormData();
    form.append('targetTypeCode', RESULT_TARGET);
    form.append('targetId', String(resultId));
    form.append('file', file);
    try {
      const result = await client.POST('/app/attachments', {
        params: { header: { 'Idempotency-Key': createIdempotencyKey() } },
        body: form as unknown as AttachmentUpload,
      });
      if (result.data === undefined) return null;
      await queryClient.invalidateQueries({ queryKey: xrfReportKeys.list(resultId) });
      return result.data.attachmentId;
    } catch {
      return null;
    }
  };

  const upload = async (file: File): Promise<number | null> => {
    const id = nextId.current--;
    pending.current.set(id, { file });
    return id;
  };

  const resolveAttachments = async (
    resultId: number,
    measurements: import('./queries').SubmitVariables['measurements'],
  ) => {
    const resolved = [];
    for (const measurement of measurements) {
      const id = measurement.xrf?.attachmentId;
      if (id === undefined || id === null || id >= 0) {
        resolved.push(measurement);
        continue;
      }
      const entry = pending.current.get(id);
      if (entry === undefined) throw new Error(messages.partsIqcInspection.xrf.reportFailed);
      const uploadedId = entry.uploadedId ?? (await uploadToResult(entry.file, resultId));
      if (uploadedId === null) throw new Error(messages.partsIqcInspection.xrf.reportFailed);
      entry.uploadedId = uploadedId;
      resolved.push({ ...measurement, xrf: { ...measurement.xrf!, attachmentId: uploadedId } });
    }
    return resolved;
  };

  const open = async (attachmentId: number): Promise<boolean> => {
    try {
      const selected = pending.current.get(attachmentId)?.file;
      const blob =
        selected ??
        ((await runRequest(() =>
          client.GET('/app/attachments/{attachmentId}/content', {
            params: { path: { attachmentId } },
            parseAs: 'blob',
          }),
        )) as Blob);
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

  return { ready: true, fileNameOf, upload, open, resolveAttachments };
};
