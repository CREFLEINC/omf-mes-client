import {
  applyWarehouseHeader,
  createApiClient,
  observeRequests,
  wasWarehouseRefused,
  type ApiClient,
} from '@omf-mes/api-client';
import { activeLocale } from '@omf-mes/i18n';

import { currentDeviceToken } from '../patterns/device-token';
import { workWarehouse } from '../patterns/work-warehouse';

const observedFetch = observeRequests((request) => fetch(request));

const fetchInChosenLanguage = async (request: Request): Promise<Response> => {
  request.headers.set('Accept-Language', activeLocale());
  applyWarehouseHeader(request, workWarehouse.current());

  const response = await observedFetch(request);

  if (await wasWarehouseRefused(request, response, workWarehouse.current())) workWarehouse.revoke();

  return response;
};

export const createAppApiClient = (baseUrl: string): ApiClient =>
  createApiClient({
    baseUrl,
    authToken: currentDeviceToken,
    fetch: fetchInChosenLanguage,
  });
