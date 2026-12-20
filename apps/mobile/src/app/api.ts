import { createApiClient, type ApiClient } from '@omf-mes/api-client';
import { activeLocale } from '@omf-mes/i18n';

import { currentDeviceToken } from '../patterns/device-token';

const fetchInChosenLanguage = (request: Request): Promise<Response> => {
  request.headers.set('Accept-Language', activeLocale());
  return fetch(request);
};

export const createAppApiClient = (baseUrl: string): ApiClient =>
  createApiClient({
    baseUrl,
    authToken: currentDeviceToken,
    fetch: fetchInChosenLanguage,
  });
