import type { components } from '@omf-mes/api-client';
import { activeLocale } from '@omf-mes/i18n';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from './api-context';
import { runRequest } from './request';

type HandoverAlertType = components['schemas']['HandoverAlertType'];

export const HANDOVER_ALERT_ORDER = [
  'IQC_INSPECTION_REQUESTED',
  'IQC_INSPECTION_REJECTED',
  'PUTAWAY_REQUESTED',
  'MATERIAL_PICKING_REQUESTED',
  'STOCK_TRANSFER_ARRIVAL_PENDING',
  'WORK_ORDER_RELEASED',
  'EMERGENCY_WORK_ORDER_RELEASED',
  'REWORK_WORK_ORDER_CREATED',
  'OQC_INSPECTION_REQUESTED',
  'SHIPMENT_PICKING_REQUESTED',
] as const;

export type HandoverAlertCode = (typeof HANDOVER_ALERT_ORDER)[number];

export const handoverAlertTypeKeys = { all: ['handover-alert-types'] as const };

export const sortHandoverTypes = (types: readonly HandoverAlertType[]): HandoverAlertType[] => {
  const rank = (code: string): number => {
    const index = (HANDOVER_ALERT_ORDER as readonly string[]).indexOf(code);
    return index === -1 ? HANDOVER_ALERT_ORDER.length : index;
  };
  return [...types].sort((left, right) => rank(left.alertTypeCode) - rank(right.alertTypeCode));
};

export const useHandoverAlertTypes = (): UseQueryResult<HandoverAlertType[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: handoverAlertTypeKeys.all,
    queryFn: async ({ signal }) =>
      sortHandoverTypes(
        (await runRequest(() => client.GET('/app/handover-alert-types', { signal }))).items,
      ),
  });
};

export const handoverTypeName = (type: HandoverAlertType | undefined, code: string): string => {
  if (type === undefined) return code;
  const name = activeLocale() === 'vi' ? type.nameVi : type.name;
  return name.trim() === '' ? code : name;
};
