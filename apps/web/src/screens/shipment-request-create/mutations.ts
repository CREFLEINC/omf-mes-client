import type { components } from '@omf-mes/api-client';

import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { sourceQueryKeys } from './source-queries';
import { toCreatedShipmentRequestView, type CreatedShipmentRequestView } from './types';
import type { ShipmentRequestCreate } from './types';
import { HEADER_FORM_FIELDS } from './validation';

type ShipmentRequestResponse = components['schemas']['ShipmentRequest'];

export const useShipmentRequestCreateMutation = (options: {
  onSuccess: (data: CreatedShipmentRequestView) => void;
}): MasterWriteResult<ShipmentRequestCreate> => {
  const { client } = useApiClient();

  return useMasterWrite<ShipmentRequestCreate, ShipmentRequestResponse>({
    request: (body, headers) =>
      client.POST('/logistics/shipment-requests', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body,
      }),
    etagPath: null,
    invalidateKeys: [sourceQueryKeys.listAll],
    knownFields: HEADER_FORM_FIELDS,
    keyLifetime: 'until-applied',
    onSuccess: (data) => {
      options.onSuccess(toCreatedShipmentRequestView(data));
    },
  });
};
