import { useApiClient } from '../../patterns/api-context';
import { requireIfMatch, useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import type { AcknowledgeBody } from './decision';
import { poChangeKeys, productionOrderPath } from './queries';

export interface AcknowledgeOptions {
  productionOrderId: number | null;
  onSuccess: () => void;
}

export const useAcknowledgeMutation = (
  options: AcknowledgeOptions,
): MasterWriteResult<AcknowledgeBody> => {
  const { client } = useApiClient();
  const { productionOrderId } = options;

  return useMasterWrite<AcknowledgeBody, unknown>({
    request: (body, headers) => {
      if (productionOrderId === null) {
        throw new Error('P/O를 고르기 전에는 확인 처리를 보내지 않습니다.');
      }

      return client.POST('/planning/production-orders/{productionOrderId}:acknowledge', {
        params: {
          path: { productionOrderId },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': requireIfMatch(headers),
          },
        },
        body,
      });
    },
    etagPath: productionOrderId === null ? null : productionOrderPath(productionOrderId),
    invalidateKeys: [poChangeKeys.all],
    knownFields: ['reason'],
    keyLifetime: 'until-applied',
    onSuccess: options.onSuccess,
  });
};
