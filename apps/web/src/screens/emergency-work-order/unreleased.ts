import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { emergencyWorkOrderKeys } from './queries';
import type { WorkOrderListResponse } from './types';
import { EMERGENCY_WORK_ORDER_TYPE_CODE, isEmergencyTypeCodeKnown } from './work-order-type';

export const UNRELEASED_SIZE = 20;

export const useUnreleasedEmergencyWorkOrders = (): UseQueryResult<WorkOrderListResponse> => {
  const { client } = useApiClient();
  const isKnown = isEmergencyTypeCodeKnown();

  return useQuery({
    queryKey: emergencyWorkOrderKeys.unreleased(),
    enabled: isKnown,
    queryFn: ({ signal }) => {
      if (!isKnown) throw new Error('긴급 유형 값을 모르는 채로는 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/production/work-orders', {
          params: {
            query: {
              workOrderTypeCode: EMERGENCY_WORK_ORDER_TYPE_CODE,
              released: false,
              size: UNRELEASED_SIZE,
            },
          },
          signal,
        }),
      );
    },
  });
};
