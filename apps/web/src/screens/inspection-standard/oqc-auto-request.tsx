import { Checkbox, useToast } from '@crefle/web-ui';
import { createIdempotencyKey, type components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { InfoTip } from '../../patterns/info-tip';
import { describeLoadError } from '../../patterns/load-error-banner';
import { runRequest, toApiError } from '../../patterns/request';
import type { ItemNameParts } from './queries';
import type { InspectionPlan } from './types';

const t = messages.inspectionStandard.autoRequest;

type ItemOqcSetting = components['schemas']['ItemOqcSetting'];
type ItemOqcSettingList = components['schemas']['ItemOqcSettingList'];
type ItemOqcSettingUpdate = components['schemas']['ItemOqcSettingUpdate'];

const OQC = 'OQC';
const FINISHED_ITEM_TYPE = 'FINISHED';

export type AutoRequestCell =
  { kind: 'none' } | { kind: 'defaultSkip' } | { kind: 'toggle'; itemId: number };

export const autoRequestCellOf = (
  plan: Pick<InspectionPlan, 'inspectionTypeCode' | 'itemId' | 'defaultSkip'>,
  itemTypeCode: string | undefined,
): AutoRequestCell => {
  const itemId = plan.itemId;
  if (plan.inspectionTypeCode !== OQC || typeof itemId !== 'number') return { kind: 'none' };
  if (itemTypeCode !== FINISHED_ITEM_TYPE) return { kind: 'none' };
  return plan.defaultSkip ? { kind: 'defaultSkip' } : { kind: 'toggle', itemId };
};

export const showsAutoRequestColumn = (inspectionTypeCode: string): boolean =>
  inspectionTypeCode === '' || inspectionTypeCode === OQC;

export const itemOqcSettingKeys = {
  all: ['item-oqc-settings'] as const,
  plant: (plantId: number) => ['item-oqc-settings', plantId] as const,
};

const enabledItemIds = (data: ItemOqcSettingList): ReadonlySet<number> =>
  new Set(data.items.filter((setting) => setting.enabled).map((setting) => setting.itemId));

const useItemOqcSettings = (plantId: number | null) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: itemOqcSettingKeys.plant(plantId ?? 0),
    enabled: plantId !== null,
    queryFn: ({ signal }) => {
      if (plantId === null)
        throw new Error('공장을 정하기 전에는 자동 의뢰 지정을 조회하지 않습니다.');
      return runRequest(() =>
        client.GET('/quality/item-oqc-settings', { params: { query: { plantId } }, signal }),
      );
    },
    select: enabledItemIds,
  });
};

const useSaveItemOqcSetting = () => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: ItemOqcSettingUpdate): Promise<ItemOqcSetting> =>
      runRequest(() =>
        client.PUT('/quality/item-oqc-settings', {
          params: { header: { 'Idempotency-Key': createIdempotencyKey() } },
          body,
        }),
      ),
    onSuccess: (saved) => {
      queryClient.setQueryData<ItemOqcSettingList>(
        itemOqcSettingKeys.plant(saved.plantId),
        (current) => ({
          items: [
            ...(current?.items ?? []).filter((setting) => setting.itemId !== saved.itemId),
            saved,
          ],
        }),
      );
    },
  });
};

export const AutoRequestHeader = () => (
  <span className="info-label">
    {t.column}
    <InfoTip text={t.info} />
  </span>
);

export const useAutoRequestCells = (
  plantId: number | null,
  itemPartsOf: (itemId: number | null | undefined) => ItemNameParts | null,
): ((row: InspectionPlan) => ReactNode) => {
  const toast = useToast();
  const settings = useItemOqcSettings(plantId);
  const save = useSaveItemOqcSetting();

  return (row) => {
    const parts = itemPartsOf(row.itemId);
    const cell = autoRequestCellOf(row, parts?.typeCode);
    if (cell.kind === 'none') return '';
    if (cell.kind === 'defaultSkip') return <span className="field-note">{t.defaultSkip}</span>;

    const itemName = parts?.name ?? '';
    const enabled = settings.data?.has(cell.itemId) ?? false;

    return (
      <Checkbox
        checked={enabled}
        disabled={plantId === null || settings.data === undefined || save.isPending}
        aria-label={t.checkLabel(itemName)}
        onChange={(event) => {
          if (plantId === null) return;
          save.mutate(
            { plantId, itemId: cell.itemId, enabled: event.target.checked },
            {
              onSuccess: (saved) => {
                toast.show({
                  variant: 'success',
                  description: saved.enabled ? t.turnedOn(itemName) : t.turnedOff(itemName),
                });
              },
              onError: (error) => {
                toast.show({ variant: 'error', description: describeLoadError(toApiError(error)) });
              },
            },
          );
        }}
      />
    );
  };
};
