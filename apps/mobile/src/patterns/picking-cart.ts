import type { components } from '@omf-mes/api-client';

import type { useApiClient } from './api-context';
import { runRequest } from './request';

export type PickingCart = components['schemas']['PickingCart'];

const LABEL_PREFIX = 'OMF-CART';

export const cartIdOfLabel = (code: string): number | null => {
  const [prefix, id] = code.trim().split('|');
  const parsed = Number(id);

  return prefix === LABEL_PREFIX && Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
};

export const readCart = (
  client: ReturnType<typeof useApiClient>['client'],
  pickingCartId: number,
  signal?: AbortSignal,
): Promise<PickingCart> =>
  runRequest(() =>
    client.GET('/logistics/picking-carts/{pickingCartId}', {
      params: { path: { pickingCartId } },
      signal,
    }),
  );
