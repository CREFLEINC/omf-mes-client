import type { ApiClient } from '@omf-mes/api-client';

import type { WriteHeaders } from '../../patterns/master';
import type { ApiCallResult } from '../../patterns/request';
import type { BatchResult, IntegrationMessageRow } from './types';

type Client = ApiClient['client'];

export const retryMessage = (
  client: Client,
  id: number,
  headers: WriteHeaders,
): Promise<ApiCallResult<IntegrationMessageRow>> =>
  client.POST('/integration/messages/{integrationMessageId}:retry', {
    params: {
      path: { integrationMessageId: id },
      header: { 'Idempotency-Key': headers['Idempotency-Key'] },
    },
  });

export const retryMessagesBatch = (
  client: Client,
  ids: number[],
  headers: WriteHeaders,
): Promise<ApiCallResult<BatchResult>> =>
  client.POST('/integration/messages:retry-batch', {
    params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
    body: { integrationMessageIds: ids },
  });
