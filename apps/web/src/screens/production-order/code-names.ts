import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { codeValueName } from '../../patterns/master-name';
import { runRequest } from '../../patterns/request';

export const PRODUCTION_ORDER_CODE_GROUPS = {
  productionOrderStatus: 'PRODUCTION_ORDER_STATUS',
  productionPlanStatus: 'PRODUCTION_PLAN_STATUS',
  workOrderStatus: 'WORK_ORDER_STATUS',
  workOrderType: 'WORK_ORDER_TYPE',
  masterVersionStatus: 'MASTER_VERSION_STATUS',
} as const;

type CodeGroupKey = keyof typeof PRODUCTION_ORDER_CODE_GROUPS;

export type CodeNameOf = (code: string) => string;
export type ProductionOrderCodeNames = Record<CodeGroupKey, CodeNameOf>;

const CODE_PAGE_SIZE = 100;
const EMPTY_NAMES = new Map<string, string>();

const useCodeNameOf = (groupCode: string): CodeNameOf => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: ['production-order-code-names', groupCode] as const,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/mdm/code-values', {
          params: {
            query: { codeGroupCode: groupCode, includeInactive: true, size: CODE_PAGE_SIZE },
          },
          signal,
        }),
      );

      return new Map(data.items.map((value) => [value.code, codeValueName(groupCode, value)]));
    },
  });
  const names = query.data ?? EMPTY_NAMES;

  return (code) => names.get(code) ?? code;
};

export const useItemTypeNameOf = (): CodeNameOf => useCodeNameOf('ITEM_TYPE');

export const useProductionOrderCodeNames = (): ProductionOrderCodeNames => ({
  productionOrderStatus: useCodeNameOf(PRODUCTION_ORDER_CODE_GROUPS.productionOrderStatus),
  productionPlanStatus: useCodeNameOf(PRODUCTION_ORDER_CODE_GROUPS.productionPlanStatus),
  workOrderStatus: useCodeNameOf(PRODUCTION_ORDER_CODE_GROUPS.workOrderStatus),
  workOrderType: useCodeNameOf(PRODUCTION_ORDER_CODE_GROUPS.workOrderType),
  masterVersionStatus: useCodeNameOf(PRODUCTION_ORDER_CODE_GROUPS.masterVersionStatus),
});
