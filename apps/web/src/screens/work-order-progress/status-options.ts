import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { masterName } from '../../patterns/master-name';
import { runRequest } from '../../patterns/request';

export const WORK_ORDER_STATUS_GROUP_CODE = 'WORK_ORDER_STATUS';

export const STATUS_OPTION_SIZE = 100;

export interface StatusOptions {
  options: { value: string; label: string }[];
  labelOf: (code: string | undefined) => string;
  isPending: boolean;
  isError: boolean;
  isUnavailable: boolean;
}

export const useWorkOrderStatusOptions = (): StatusOptions => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: ['work-order-progress', 'status-options'] as const,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/code-values', {
          params: {
            query: {
              codeGroupCode: WORK_ORDER_STATUS_GROUP_CODE,
              includeInactive: true,
              size: STATUS_OPTION_SIZE,
            },
          },
        }),
      );

      return (
        [...data.items]
          .sort((left, right) => left.displayOrder - right.displayOrder)
          .map((value) => ({
            value: value.code,
            label: masterName(value, value.codeName),
          }))
      );
    },
  });

  const options = query.data ?? [];
  const byCode = new Map(options.map((option) => [option.value, option.label]));

  return {
    options,
    labelOf: (code) => (code === undefined ? '' : (byCode.get(code) ?? code)),
    isPending: query.isPending,
    isError: query.isError,
    isUnavailable: !query.isPending && options.length === 0,
  };
};
