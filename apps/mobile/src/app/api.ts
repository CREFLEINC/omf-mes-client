import { createApiClient, type ApiClient } from '@omf-mes/api-client';

import { currentDeviceToken } from '../patterns/device-token';

export const createAppApiClient = (baseUrl: string): ApiClient =>
  createApiClient({
    baseUrl,
    authToken: currentDeviceToken,
  });
