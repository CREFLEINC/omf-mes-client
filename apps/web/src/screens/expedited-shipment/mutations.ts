import type { components } from '@omf-mes/api-client';

import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { expeditedShipmentKeys } from './queries';
import type { ShipmentCreateBody } from './submission';

type Shipment = components['schemas']['Shipment'];

export interface ExpeditedShipmentMutationOptions {
  onSuccess: (data: Shipment) => void;
}

export const useExpeditedShipmentMutation = (
  options: ExpeditedShipmentMutationOptions,
): MasterWriteResult<ShipmentCreateBody> => {
  const { client } = useApiClient();

  return useMasterWrite<ShipmentCreateBody, Shipment>({
    request: (body, headers) =>
      client.POST('/logistics/shipments', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body,
      }),
    etagPath: null,
    invalidateKeys: [expeditedShipmentKeys.all],
    knownFields: [],
    keyLifetime: 'until-applied',
    onSuccess: options.onSuccess,
  });
};
