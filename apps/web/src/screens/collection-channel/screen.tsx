import { AlertBanner, useToast } from '@crefle/web-ui';
import { createIdempotencyKey } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { useMutation, useQueryClient } from '@tanstack/react-query';

import {
  inPlant,
  useMasterDataPlant,
  useOnMasterDataPlantChange,
} from '../../patterns/master-data-plant';
import { useApiClient } from '../../patterns/api-context';
import { SaveErrorBanner, useMasterWrite } from '../../patterns/master';
import { runRequest, toApiError } from '../../patterns/request';
import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import { channelLimitNote } from './channel-notes';
import { ChannelFormDialog } from './channel-form-dialog';
import { ChannelPane } from './channel-pane';
import { CHANNEL_FORM_FIELDS, validateChannel } from './channel-validation';
import { useEquipmentPane } from './equipment-pane';
import { LoadErrorBanner } from './load-error-banner';
import { ActivationDialog } from './activation-dialog';
import { ImportDialog } from './import-dialog';
import './layout.css';
import { emptyFormValues, formValuesFrom, toChannelCreate, toChannelUpdate } from './mappers';
import {
  retainSelectable,
  summarize,
  toggleSelected,
  type ImportOutcome,
  type ImportSummary,
} from './observation';
import { defaultChannelFilters, defaultEquipmentFilters } from './options';
import {
  CHANNEL_PAGE_SIZE,
  channelDetailPath,
  channelKeys,
  useChannelDetail,
  useChannelList,
  useEquipmentList,
  useInspectionItemSpecs,
  useInspectionPlans,
  useInspectionPlanVersions,
  observationKeys,
  useObservations,
  usePlantLookup,
  useUomCodeById,
  useScopeProcessLookup,
  useUomLookup,
} from './queries';
import type {
  ChannelFilters,
  ChannelFormValues,
  CollectionChannel,
  CollectionChannelObservation,
  Equipment,
  EquipmentFilters,
  ItemPickerPath,
} from './types';

const t = messages.collectionChannel;

const NO_EQUIPMENTS: Equipment[] = [];
const NO_CHANNELS: CollectionChannel[] = [];

type DialogState = { mode: 'create' } | { mode: 'edit'; collectionChannelId: number };

const NO_PICKER_PATH: ItemPickerPath = {
  inspectionPlanId: null,
  inspectionPlanVersionId: null,
};

const NO_OBSERVATIONS: CollectionChannelObservation[] = [];
const NO_SELECTION: string[] = [];

const useObservationImport = (equipmentId: number | null) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (channelKeys: readonly string[]): Promise<ImportOutcome[]> => {
      if (equipmentId === null) {
        throw new Error('설비를 고르기 전에는 채널을 만들지 않습니다.');
      }

      const outcomes: ImportOutcome[] = [];

      for (const channelKey of channelKeys) {
        try {
          await runRequest(() =>
            client.POST('/maintenance/collection-channels', {
              params: { header: { 'Idempotency-Key': createIdempotencyKey() } },
              body: { equipmentId, channelKey, itemId: null, processId: null },
            }),
          );
          outcomes.push({ channelKey, reason: null });
        } catch (caught) {
          outcomes.push({ channelKey, reason: reasonOf(caught, channelKey) });
        }
      }

      return outcomes;
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: channelKeys.all });
      void queryClient.invalidateQueries({ queryKey: observationKeys.all });
    },
  });
};

const reasonOf = (caught: unknown, channelKey: string): string | null => {
  const error = toApiError(caught);

  if (error.kind === 'validation' || error.kind === 'stateLocked') {
    const item = error.errors.find(
      (entry) => entry.code === 'DUPLICATE' || entry.message.trim() !== '',
    );

    if (item === undefined) return null;

    return item.code === 'DUPLICATE' ? t.validation.duplicateScope(channelKey) : item.message;
  }

  return error.kind === 'network' ? messages.httpError.offline : null;
};

export const CollectionChannelScreen = () => {
  const [requestedFilters, setEquipmentFilters] =
    useState<EquipmentFilters>(defaultEquipmentFilters);
  const plant = useMasterDataPlant(requestedFilters.plantId);
  const equipmentFilters = { ...requestedFilters, plantId: plant.picked };
  const [selectedEquipmentId, setSelectedEquipmentId] = useState<number | null>(null);
  const [channelFilters, setChannelFilters] = useState<ChannelFilters>(defaultChannelFilters);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [values, setValues] = useState<ChannelFormValues>(emptyFormValues);
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
  const [pickerPath, setPickerPath] = useState<ItemPickerPath>(NO_PICKER_PATH);
  const [activating, setActivating] = useState<{
    collectionChannelId: number;
    channelKey: string;
    mode: 'deactivate' | 'resume';
  } | null>(null);
  const [importing, setImporting] = useState(false);
  const [importUnmappedOnly, setImportUnmappedOnly] = useState(true);
  const [selectedKeys, setSelectedKeys] = useState<readonly string[]>(NO_SELECTION);
  const [importSummary, setImportSummary] = useState<ImportSummary | null>(null);

  const { client } = useApiClient();
  const toast = useToast();

  const equipments = useEquipmentList(
    { ...equipmentFilters, plantId: plant.plantId },
    !plant.isChecking,
  );
  useOnMasterDataPlantChange(plant, () => setSelectedEquipmentId(null));
  const channels = useChannelList(selectedEquipmentId, channelFilters.includeInactive);
  const plantLookup = usePlantLookup();
  const scopeProcesses = useScopeProcessLookup();
  const uomLookup = useUomLookup();

  const targetId = dialog?.mode === 'edit' ? dialog.collectionChannelId : null;
  const activatingId = activating?.collectionChannelId ?? null;
  const editingId = targetId ?? activatingId;
  const detail = useChannelDetail(editingId);

  const plans = useInspectionPlans(dialog !== null);
  const versions = useInspectionPlanVersions(pickerPath.inspectionPlanId);
  const specs = useInspectionItemSpecs(pickerPath.inspectionPlanVersionId);
  const uomCodeById = useUomCodeById();

  const anyObservations = useObservations(selectedEquipmentId, false);
  const shownObservations = useObservations(
    importing ? selectedEquipmentId : null,
    importUnmappedOnly,
  );

  const equipmentItems = equipments.data?.items ?? NO_EQUIPMENTS;
  const channelItems = channels.data?.items ?? NO_CHANNELS;

  const selectedEquipment =
    equipmentItems.find((item) => item.equipmentId === selectedEquipmentId) ?? null;

  const limitNote =
    selectedEquipment === null
      ? null
      : channelLimitNote(channelItems.length, channels.data?.totalCount ?? null, CHANNEL_PAGE_SIZE);

  const optionsNote = plantLookup.isError
    ? t.optionsLoadFailed
    : plantLookup.truncated
      ? t.optionsTruncated
      : null;

  const limitNoteOf = (lookup: { isError: boolean; truncated: boolean }): string | undefined =>
    lookup.isError ? t.optionsLoadFailed : lookup.truncated ? t.optionsTruncated : undefined;

  const unitNote = limitNoteOf({ isError: uomLookup.isError, truncated: uomLookup.truncated });

  const isCreate = dialog?.mode === 'create';

  const write = useMasterWrite<ChannelFormValues, CollectionChannel>({
    request: (formValues, headers) => {
      if (isCreate) {
        if (selectedEquipment === null) {
          throw new Error('설비를 고르기 전에는 채널을 등록하지 않습니다.');
        }

        return client.POST('/maintenance/collection-channels', {
          params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
          body: toChannelCreate(formValues, selectedEquipment.equipmentId),
        });
      }

      const current = detail.data;

      if (current === undefined) {
        throw new Error('상세를 받기 전에는 저장하지 않습니다.');
      }

      return client.PUT('/maintenance/collection-channels/{collectionChannelId}', {
        params: {
          path: { collectionChannelId: targetId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
        body: toChannelUpdate(formValues, current),
      });
    },
    etagPath: targetId === null ? null : channelDetailPath(targetId),
    invalidateKeys: [channelKeys.all],
    knownFields: CHANNEL_FORM_FIELDS,
    restateFieldError: (item) =>
      item.code === 'DUPLICATE' ? t.validation.duplicateScope(values.channelKey.trim()) : undefined,
    onSuccess: () => {
      setDialog(null);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const resetIfIdle = (target: { isSaving: boolean; reset: () => void }): void => {
    if (target.isSaving) return;

    target.reset();
  };

  const closeDialog = (): void => {
    resetIfIdle(write);
    setLocalErrors({});
    setDialog(null);
  };

  const openCreate = (): void => {
    setValues(emptyFormValues());
    setPickerPath(NO_PICKER_PATH);
    setDialog({ mode: 'create' });
  };

  const openEdit = (channel: CollectionChannel): void => {
    setValues(formValuesFrom(channel));
    setPickerPath(NO_PICKER_PATH);
    setDialog({ mode: 'edit', collectionChannelId: channel.collectionChannelId });
  };

  const changePlan = (inspectionPlanId: number | null): void => {
    setPickerPath({ inspectionPlanId, inspectionPlanVersionId: null });
  };

  const changeVersion = (inspectionPlanVersionId: number | null): void => {
    setPickerPath((prev) => ({ ...prev, inspectionPlanVersionId }));
  };

  const activationWrite = useMasterWrite<boolean, CollectionChannel>({
    request: (nextActive, headers) => {
      const current = detail.data;

      if (activatingId === null || current === undefined) {
        throw new Error('대상의 지금 값을 받기 전에는 사용 여부를 바꾸지 않습니다.');
      }

      return client.PUT('/maintenance/collection-channels/{collectionChannelId}', {
        params: {
          path: { collectionChannelId: activatingId },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
        body: toChannelUpdate(formValuesFrom(current), { isActive: nextActive }),
      });
    },
    etagPath: activatingId === null ? null : channelDetailPath(activatingId),
    invalidateKeys: [channelKeys.all],
    knownFields: [],
    onSuccess: () => {
      setActivating(null);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const importWrite = useObservationImport(selectedEquipmentId);

  const observationItems = shownObservations.data?.items ?? NO_OBSERVATIONS;

  const selected = retainSelectable(selectedKeys, observationItems);

  const openImport = (): void => {
    setImportUnmappedOnly(true);
    setSelectedKeys(NO_SELECTION);
    setImportSummary(null);
    setImporting(true);
  };

  const runImport = (): void => {
    setImportSummary(null);
    importWrite.mutate(selected, {
      onSuccess: (outcomes) => {
        const summary = summarize(outcomes);

        setImportSummary(summary);
        setSelectedKeys(summary.failed.map((outcome) => outcome.channelKey));
      },
    });
  };

  const openActivation = (channel: CollectionChannel): void => {
    setActivating({
      collectionChannelId: channel.collectionChannelId,
      channelKey: channel.channelKey,
      mode: channel.isActive ? 'deactivate' : 'resume',
    });
  };

  const closeActivation = (): void => {
    resetIfIdle(activationWrite);
    setActivating(null);
  };

  const submit = (): void => {
    const errors = validateChannel(values);

    setLocalErrors(errors);

    if (Object.keys(errors).length > 0) return;

    write.write(values);
  };

  const fieldErrors = { ...localErrors, ...write.fieldErrors };

  const equipmentError = equipments.isError ? (
    <LoadErrorBanner
      error={toApiError(equipments.error)}
      onRetry={() => void equipments.refetch()}
    />
  ) : null;

  const channelError = channels.isError ? (
    <LoadErrorBanner error={toApiError(channels.error)} onRetry={() => void channels.refetch()} />
  ) : null;

  const equipmentPane = useEquipmentPane({
    items: equipmentItems,
    isLoading: equipments.isPending,
    total: equipments.data?.page.total ?? null,
    appliedFilters: equipmentFilters,
    onApplyFilters: setEquipmentFilters,
    plantOptions: plantLookup.plants,
    plant,
    selectedEquipmentId,
    onSelect: (equipmentId) => {
      setSelectedEquipmentId((prev) => (prev === equipmentId ? null : equipmentId));
    },
    loadError: equipmentError,
  });

  return (
    <div className="screen">
      {optionsNote !== null && (
        <div className="banner-slot">
          <AlertBanner variant="warning">{optionsNote}</AlertBanner>
        </div>
      )}

      <ListDetailWorkspace
        storageKey="omf-mes:collection-channel"
        filter={{ label: messages.common.paneList.filter, content: equipmentPane.filter }}
        list={{
          label: t.equipment.paneTitle,
          title: t.equipment.paneTitle,
          count: equipments.data?.page.total,
          content: equipmentPane.list,
        }}
        detail={{
          label: t.channels.detailRegion,
          bare: true,
          content: (
            <ChannelPane
              equipment={selectedEquipment}
              channels={channelItems}
              isLoading={channels.isPending}
              filters={channelFilters}
              onChangeFilters={setChannelFilters}
              limitNote={limitNote}
              onAdd={openCreate}
              onEdit={openEdit}
              canImport={(anyObservations.data?.items.length ?? 0) > 0}
              onImport={openImport}
              onChangeActivation={openActivation}
              loadError={channelError}
            />
          ),
        }}
      />

      {dialog !== null && selectedEquipment !== null && (
        <ChannelFormDialog
          mode={dialog.mode}
          equipmentLabel={t.form.equipmentFixed(
            selectedEquipment.equipmentCode,
            selectedEquipment.equipmentName,
          )}
          values={values}
          onChange={(patch) => {
            setValues((prev) => ({ ...prev, ...patch }));

            for (const field of Object.keys(patch)) {
              setLocalErrors((prev) => {
                const { [field]: _removed, ...rest } = prev;

                return rest;
              });
              write.clearFieldError(field);
            }
          }}
          fieldErrors={fieldErrors}
          banner={
            <SaveErrorBanner
              error={write.error}
              onReload={targetId === null ? undefined : () => void detail.refetch()}
            />
          }
          unitOptions={uomLookup.uoms}
          processOptions={scopeProcesses.entries
            .filter(
              (entry) =>
                inPlant(selectedEquipment.plantId)(entry) ||
                entry.value === String(values.processId),
            )
            .map(({ value, label }) => ({ value, label }))}
          unitOptionsNote={unitNote}
          processOptionsNote={limitNoteOf(scopeProcesses)}
          isSaving={write.isSaving}
          inspectionPlanId={pickerPath.inspectionPlanId}
          onChangePlan={changePlan}
          inspectionPlanVersionId={pickerPath.inspectionPlanVersionId}
          onChangeVersion={changeVersion}
          plans={plans}
          versions={versions}
          specs={specs}
          uomCodeById={uomCodeById}
          onClose={closeDialog}
          onSave={submit}
        />
      )}

      {activating !== null && (
        <ActivationDialog
          mode={activating.mode}
          channelKey={activating.channelKey}
          isLoadingTarget={detail.data === undefined}
          isSaving={activationWrite.isSaving}
          banner={
            <SaveErrorBanner error={activationWrite.error} onReload={() => void detail.refetch()} />
          }
          onClose={closeActivation}
          onConfirm={() => activationWrite.write(activating.mode === 'resume')}
        />
      )}

      {importing && (
        <ImportDialog
          observations={observationItems}
          isLoading={shownObservations.isPending}
          isError={shownObservations.isError}
          unmappedOnly={importUnmappedOnly}
          onChangeUnmappedOnly={setImportUnmappedOnly}
          selected={selected}
          onToggle={(observation) => setSelectedKeys((prev) => toggleSelected(prev, observation))}
          summary={importSummary}
          isSaving={importWrite.isPending}
          onClose={() => {
            if (importWrite.isPending) return;

            setImporting(false);
          }}
          onImport={runImport}
        />
      )}
    </div>
  );
};
