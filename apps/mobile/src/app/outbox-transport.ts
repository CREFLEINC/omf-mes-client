import { WAREHOUSE_HEADER, warehouseHeaderOf, type ApiClient } from '@omf-mes/api-client';

import type { OutboxEntry, OutboxFile, OutboxTransport } from '../patterns/outbox';
import { runRequest, type ApiCallResult } from '../patterns/request';

type Call = (path: string, init: Record<string, unknown>) => Promise<ApiCallResult<unknown>>;

const toFormData = (file: OutboxFile): FormData => {
  const binary = atob(file.data);
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  const form = new FormData();
  form.append('file', new Blob([bytes], { type: file.mimeType }), file.fileName);

  return form;
};

export const createOutboxTransport = (api: ApiClient): OutboxTransport => {
  return async (entry: OutboxEntry) => {
    const call = (api.client as unknown as Record<string, Call>)[entry.method];

    if (call === undefined) {
      throw new Error(`보낼 수 없는 방식입니다: ${entry.method}`);
    }

    const body = entry.file === undefined ? entry.body : toFormData(entry.file);

    const headers: Record<string, string> = {
      'Idempotency-Key': entry.idempotencyKey,
      [WAREHOUSE_HEADER]: warehouseHeaderOf(entry.warehouseId),
    };

    if (entry.workerNo !== undefined) {
      headers['X-Worker-No'] = entry.workerNo;
    }

    return runRequest(() => call(entry.path, { body, headers }));
  };
};
