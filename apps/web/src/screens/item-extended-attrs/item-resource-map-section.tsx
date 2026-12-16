import { AlertBanner, useToast } from '@crefle/web-ui';
import type { components, ItemResourceMap } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { SaveErrorBanner, useMasterWrite } from '../../patterns/master';
import {
  createItemResourceMapFormValues,
  ITEM_RESOURCE_MAP_FORM_FIELDS,
  toItemResourceMapCreate,
  toItemResourceMapFormValues,
  toItemResourceMapUpdate,
  type ItemResourceMapFormValues,
} from './item-resource-map-draft';
import { ItemResourceMapFormDialog } from './item-resource-map-form-dialog';
import { ItemResourceMapPane } from './item-resource-map-pane';
import {
  restateItemResourceMapApiError,
  restateItemResourceMapError,
} from './item-resource-map-validation';
import { LoadErrorBanner } from '../../patterns/load-error-banner';
import { inPlant } from '../../patterns/master-data-plant';
import { usePlantOptions, useProcessOptions, type LookupResult } from './lookups';
import { lookupLabel, selectableOptions } from './options';
import { subsidiaryKeys, useItemResourceMaps } from './subsidiary-queries';

type ItemResourceMapUpdate = components['schemas']['ItemResourceMapUpdate'];

const t = messages.itemExtendedAttrs;

interface ItemResourceMapWriteVariables {
  row: ItemResourceMap | null;
  values: ItemResourceMapFormValues;
  plantId: number;
  itemId: number;
}

interface ItemResourceMapRowActionVariables {
  row: ItemResourceMap;
  body: ItemResourceMapUpdate;
}

const optionsNoticeOf = (lookups: LookupResult[]): ReactNode => {
  const text = lookups.some((lookup) => lookup.isError)
    ? t.optionsLoadFailed
    : lookups.some((lookup) => lookup.truncated)
      ? t.optionsTruncated
      : null;

  return text === null ? null : (
    <div className="banner-slot">
      <AlertBanner variant="warning">{text}</AlertBanner>
    </div>
  );
};

export interface ItemResourceMapSectionProps {
  itemId: number;
}

export const ItemResourceMapSection = ({ itemId }: ItemResourceMapSectionProps) => {
  const { client } = useApiClient();
  const toast = useToast();

  const plantOptions = usePlantOptions(true);

  const [chosenPlantId, setChosenPlantId] = useState('');
  const plantId =
    chosenPlantId !== ''
      ? chosenPlantId
      : (plantOptions.entries.find((entry) => entry.isActive)?.value ?? '');
  const plantNumber = plantId === '' ? null : Number(plantId);

  const list = useItemResourceMaps(itemId, plantNumber, true);
  const rows = [...(list.data?.items ?? [])].sort(
    (a, b) => a.priorityNo - b.priorityNo || a.itemResourceMapId - b.itemResourceMapId,
  );

  const [editing, setEditing] = useState<{ row: ItemResourceMap | null } | null>(null);

  const processOptions = useProcessOptions(editing !== null);

  const invalidateKeys = [subsidiaryKeys.itemResourceMapsOfItem(itemId)];

  const formWrite = useMasterWrite<ItemResourceMapWriteVariables, ItemResourceMap>({
    request: ({ row, values, plantId: targetPlantId, itemId: targetItemId }, headers) =>
      row === null
        ? client.POST('/mdm/item-resource-maps', {
            params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
            body: toItemResourceMapCreate(values, targetPlantId, targetItemId),
          })
        : client.PUT('/mdm/item-resource-maps/{itemResourceMapId}', {
            params: {
              path: { itemResourceMapId: row.itemResourceMapId },
              header: {
                'Idempotency-Key': headers['Idempotency-Key'],
                'If-Match': String(row.versionNo),
              },
            },
            body: toItemResourceMapUpdate(values),
          }),
    etagPath: null,
    invalidateKeys,
    knownFields: ITEM_RESOURCE_MAP_FORM_FIELDS,
    restateFieldError: restateItemResourceMapError,
    onSuccess: () => {
      setEditing(null);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const rowWrite = useMasterWrite<ItemResourceMapRowActionVariables, ItemResourceMap>({
    request: ({ row, body }, headers) =>
      client.PUT('/mdm/item-resource-maps/{itemResourceMapId}', {
        params: {
          path: { itemResourceMapId: row.itemResourceMapId },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': String(row.versionNo),
          },
        },
        body,
      }),
    etagPath: null,
    invalidateKeys,
    knownFields: [],
    onSuccess: () => {
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const openDialog = (row: ItemResourceMap | null) => {
    formWrite.reset();
    setEditing({ row });
  };

  const closeDialog = () => {
    formWrite.reset();
    setEditing(null);
  };

  return (
    <>
      <ItemResourceMapPane
        rows={rows}
        isLoading={list.isPending}
        plantOptions={selectableOptions(plantOptions, plantId)}
        plantId={plantId}
        onChangePlant={(next) => {
          rowWrite.reset();
          setChosenPlantId(next);
        }}
        optionsNotice={optionsNoticeOf([plantOptions])}
        loadError={
          list.isError ? (
            <LoadErrorBanner error={list.error} onRetry={() => void list.refetch()} />
          ) : null
        }
        banner={
          <SaveErrorBanner
            error={rowWrite.error}
            onReload={() => {
              rowWrite.reset();
              void list.refetch();
            }}
          />
        }
        rowActionsLocked={rowWrite.isSaving || list.isFetching}
        onAdd={() => openDialog(null)}
        onEdit={(row) => openDialog(row)}
        onSetDefault={(row) => rowWrite.write({ row, body: { isDefault: true } })}
        onToggleActive={(row) => rowWrite.write({ row, body: { isActive: !row.isActive } })}
      />

      {editing !== null && plantNumber !== null && (
        <ItemResourceMapFormDialog
          row={editing.row}
          initialValues={
            editing.row === null
              ? createItemResourceMapFormValues()
              : toItemResourceMapFormValues(editing.row)
          }
          plantId={plantNumber}
          plantLabel={lookupLabel(
            plantOptions.entries,
            plantNumber,
            plantOptions.isLoading,
            plantOptions.isError,
          )}
          rows={rows}
          processOptions={(selected) =>
            selectableOptions(processOptions, selected, inPlant(plantNumber))
          }
          fieldErrors={formWrite.fieldErrors}
          banner={
            <>
              {optionsNoticeOf([processOptions])}
              <SaveErrorBanner
                error={restateItemResourceMapApiError(formWrite.error)}
                onReload={() => {
                  closeDialog();
                  void list.refetch();
                }}
              />
            </>
          }
          isSaving={formWrite.isSaving}
          onClose={closeDialog}
          onSave={(values) => {
            formWrite.write({ row: editing.row, values, plantId: plantNumber, itemId });
          }}
        />
      )}
    </>
  );
};
