import {
  applyWarehouseHeader,
  createApiClient,
  observeRequests,
  wasWarehouseRefused,
  type ApiClient,
} from '@omf-mes/api-client';
import { activeLocale } from '@omf-mes/i18n';

import { fetchNotingServerReach } from '../patterns/pop-online';
import { timedFetch } from '../patterns/pop-request-diag';
import { noteTerminalRevocation } from '../patterns/pop-terminal-revoked';
import { currentTerminalToken } from '../patterns/pop-terminal-token';
import { popWorkWarehouse } from '../patterns/pop-work-warehouse';
import { withViMasterNames } from '../patterns/vi-master-names';

const DEFAULT_BASE_URL = 'http://127.0.0.1:4010';

const resolveBaseUrl = (): string => {
  const configured: unknown = import.meta.env.VITE_API_BASE_URL;
  return typeof configured === 'string' && configured !== '' ? configured : DEFAULT_BASE_URL;
};

/** 느린·실패 요청은 POP flow.log 에 남는다(#2673) — POP 셸이 아니면 아무것도 쓰지 않는다. */
const fetchTimed = timedFetch(observeRequests(fetchNotingServerReach));

export const fetchInChosenLanguage = async (request: Request): Promise<Response> => {
  request.headers.set('Accept-Language', activeLocale());
  const warehouseId = currentTerminalToken() === null ? null : popWorkWarehouse.current();
  applyWarehouseHeader(request, warehouseId);
  const response = await fetchTimed(request);
  await noteTerminalRevocation(request, response);
  if (await wasWarehouseRefused(request, response, warehouseId)) popWorkWarehouse.revoke();
  return withViMasterNames(request, response);
};

export const apiClient: ApiClient = createApiClient({
  baseUrl: resolveBaseUrl(),
  credentials: 'include',
  authToken: currentTerminalToken,
  fetch: fetchInChosenLanguage,
});
