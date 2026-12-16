import { createApiClient, type ApiClient } from '@omf-mes/api-client';
import { activeLocale } from '@omf-mes/i18n';

import { fetchNotingServerReach } from '../patterns/pop-online';
import { noteTerminalRevocation } from '../patterns/pop-terminal-revoked';
import { currentTerminalToken } from '../patterns/pop-terminal-token';
import { withViMasterNames } from '../patterns/vi-master-names';

const DEFAULT_BASE_URL = 'http://127.0.0.1:4010';

const resolveBaseUrl = (): string => {
  const configured: unknown = import.meta.env.VITE_API_BASE_URL;
  return typeof configured === 'string' && configured !== '' ? configured : DEFAULT_BASE_URL;
};

export const fetchInChosenLanguage = async (request: Request): Promise<Response> => {
  request.headers.set('Accept-Language', activeLocale());
  const response = await fetchNotingServerReach(request);
  await noteTerminalRevocation(request, response);
  return withViMasterNames(request, response);
};

export const apiClient: ApiClient = createApiClient({
  baseUrl: resolveBaseUrl(),
  credentials: 'include',
  authToken: currentTerminalToken,
  fetch: fetchInChosenLanguage,
});
