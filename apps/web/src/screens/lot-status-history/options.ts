import type { ApiClient } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { codeValueName } from '../../patterns/master-name';
import { fetchCodeValueList } from '../../patterns/code-value-list';
import type { SharedMasterReader } from '../../patterns/shared-master-list';

export const LOT_TYPE_GROUP_CODE = 'LOT_TYPE';
export const LOT_STATUS_GROUP_CODE = 'LOT_STATUS';
export const LOT_HOLD_REASON_GROUP_CODE = 'LOT_HOLD_REASON';
export const LOT_HOLD_RELEASE_REASON_GROUP_CODE = 'LOT_HOLD_RELEASE_REASON';
export const WIP_ADJUST_REASON_GROUP_CODE = 'WIP_ADJUST_REASON';
export type LotCodeGroupCode =
  | typeof LOT_TYPE_GROUP_CODE
  | typeof LOT_STATUS_GROUP_CODE
  | typeof LOT_HOLD_REASON_GROUP_CODE
  | typeof LOT_HOLD_RELEASE_REASON_GROUP_CODE
  | typeof WIP_ADJUST_REASON_GROUP_CODE;

export interface LotCodeOption {
  code: string;
  label: string;
  displayOrder: number;
  isActive: boolean;
}

export interface LotCodeOptionsResult {
  items: readonly LotCodeOption[];
  isSeeded: boolean;
  isTruncated: boolean;
}

export const lotCodeKeys = {
  values: (codeGroupCode: LotCodeGroupCode) =>
    ['lot-status-history', 'code-values', codeGroupCode] as const,
};

type Client = ApiClient['client'];

const fetchLotCodeOptions = async (
  reader: SharedMasterReader,
  client: Client,
  codeGroupCode: LotCodeGroupCode,
): Promise<LotCodeOptionsResult> => {
  const data = await fetchCodeValueList(reader, client, {
    codeGroupCode,
    includeInactive:
      codeGroupCode === LOT_HOLD_REASON_GROUP_CODE ||
      codeGroupCode === LOT_HOLD_RELEASE_REASON_GROUP_CODE ||
      codeGroupCode === WIP_ADJUST_REASON_GROUP_CODE,
  });

  return {
    items: data.items.map((item) => ({
      code: item.code,
      label: codeValueName(codeGroupCode, item),
      displayOrder: item.displayOrder,
      isActive: item.isActive,
    })),
    isSeeded: data.items.length > 0,
    isTruncated: data.page.total > data.items.length,
  };
};

export const useLotCodeOptions = (
  codeGroupCode: LotCodeGroupCode,
): UseQueryResult<LotCodeOptionsResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: lotCodeKeys.values(codeGroupCode),
    queryFn: (context) => fetchLotCodeOptions(context, client, codeGroupCode),
  });
};

export const useLotTypeOptions = (): UseQueryResult<LotCodeOptionsResult> =>
  useLotCodeOptions(LOT_TYPE_GROUP_CODE);

export const useLotStatusOptions = (): UseQueryResult<LotCodeOptionsResult> =>
  useLotCodeOptions(LOT_STATUS_GROUP_CODE);

export const useLotHoldReasonOptions = (): UseQueryResult<LotCodeOptionsResult> =>
  useLotCodeOptions(LOT_HOLD_REASON_GROUP_CODE);

export const useLotHoldReleaseReasonOptions = (): UseQueryResult<LotCodeOptionsResult> =>
  useLotCodeOptions(LOT_HOLD_RELEASE_REASON_GROUP_CODE);

export const useWipAdjustReasonOptions = (): UseQueryResult<LotCodeOptionsResult> =>
  useLotCodeOptions(WIP_ADJUST_REASON_GROUP_CODE);

export const codeName = (
  options: readonly Pick<LotCodeOption, 'code' | 'label'>[] | undefined,
  code: string,
): string => options?.find((option) => option.code === code)?.label ?? code;

export const lotStatusTone = (statusCode: string): 'success' | 'warning' | 'error' | undefined => {
  if (statusCode === 'NORMAL') return 'success';
  if (statusCode === 'INSPECTION_PENDING') return 'warning';
  if (statusCode === 'DEFECTIVE') return 'error';
  return undefined;
};
