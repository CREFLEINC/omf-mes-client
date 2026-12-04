import { createApiClient, type ApiClient } from '@omf-mes/api-client';

import { currentDeviceToken } from '../patterns/device-token';

/**
 * 앱의 요청 클라이언트. 기준 주소는 띄울 때 정한다(`loadServerAddress`) - 단말 설정에서 바꾼
 * 주소가 있으면 그것, 없으면 빌드 주소다. 주소를 바꾸면 앱을 다시 띄워 여기서 새로 만든다.
 */
export const createAppApiClient = (baseUrl: string): ApiClient =>
  createApiClient({
    baseUrl,
    authToken: currentDeviceToken,
  });
