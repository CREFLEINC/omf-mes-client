import type { components } from '@omf-mes/api-client';

import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { shipmentProcessingKeys } from './queries';

type ShipmentCreate = components['schemas']['ShipmentCreate'];
type Shipment = components['schemas']['Shipment'];

export interface ShipmentProcessingMutationOptions {
  onSuccess: (data: Shipment) => void;
}

export const useShipmentProcessingMutation = (
  options: ShipmentProcessingMutationOptions,
): MasterWriteResult<ShipmentCreate> => {
  const { client } = useApiClient();

  return useMasterWrite<ShipmentCreate, Shipment>({
    request: (body, headers) =>
      client.POST('/logistics/shipments', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body,
      }),
    etagPath: null,
    invalidateKeys: [shipmentProcessingKeys.all],
    knownFields: [],
    keyLifetime: 'until-applied',
    onSuccess: options.onSuccess,
  });
};
