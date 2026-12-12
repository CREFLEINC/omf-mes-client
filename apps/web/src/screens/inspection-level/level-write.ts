import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite } from '../../patterns/master';
import type { LevelDialogValues } from './level-dialog';
import { inspectionLevelKeys } from './queries';

type ItemInspectionLevel = components['schemas']['ItemInspectionLevel'];

const t = messages.inspectionLevel;

export const useLevelWrite = (onSuccess: () => void) => {
  const { client } = useApiClient();

  return useMasterWrite<LevelDialogValues, ItemInspectionLevel>({
    request: (values, headers) =>
      client.POST('/quality/item-inspection-levels', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body: {
          itemId: values.itemId,
          inspectionLevelCode: values.level,
          reason: values.reason === '' ? undefined : values.reason,
        },
      }),
    etagPath: null,
    invalidateKeys: [inspectionLevelKeys.all],
    knownFields: ['itemId', 'inspectionLevelCode', 'reason'],
    restateFieldError: (item) =>
      item.code === 'UNIQUE_VIOLATION' ? t.dialog.duplicate : undefined,
    onSuccess,
  });
};
