import { AlertBanner, useToast } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useMemo, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import type { LookupSource } from '../../patterns/lookup-display';
import { SaveErrorBanner, codeLockMessage, useMasterWrite } from '../../patterns/master';
import { useMasterDataPlant, useOnMasterDataPlantChange } from '../../patterns/master-data-plant';
import { toApiError } from '../../patterns/request';
import {
  CODE_GROUPS,
  defaultGaugeFilters,
  ensureOption,
  selectableOptions,
  toCodeLabels,
} from './code-options';
import {
  deactivateAvailability,
  disposeAvailability,
  editAvailability,
  recordAvailability,
} from './asset-actions';
import { CalibrationHistoryPane } from './calibration-history-pane';
import {
  CALIBRATION_HISTORY_TYPE,
  type CalibrationRecordDraft,
  FAIL_RESULT_CODE,
  type RecordErrors,
  addCycle,
  emptyRecordDraft,
  toRecordBody,
  validateRecord,
} from './calibration-record';
import { CalibrationRecordDialog } from './calibration-record-dialog';
import { GaugeDetailPane } from './gauge-detail-pane';
import { GaugeFormDialog } from './gauge-form-dialog';
import { useGaugeListPane } from './gauge-list-pane';
import { GAUGE_FORM_FIELDS, hasRequiredValues, validateGauge } from './gauge-validation';
import { LoadErrorBanner } from './load-error-banner';
import { RetireConfirmDialog } from './retire-confirm-dialog';
import {
  carriedFrom,
  emptyCarriedValues,
  emptyFormValues,
  formValuesFrom,
  toGaugeCreate,
  toGaugeUpdate,
} from './mappers';
import {
  CALIBRATION_PAGE_SIZE,
  gaugeDetailPath,
  gaugeKeys,
  isTruncated,
  useCalibrationHistory,
  useCodeValues,
  useGaugeDetail,
  useGaugeList,
  usePlantLookup,
  useUomLookup,
} from './queries';
import { todayIso } from './today';
import type { CarriedGaugeValues, Equipment, GaugeFilters, GaugeFormValues } from './types';
import { ListAddButton } from '../../patterns/po-board';

const t = messages.gaugeMaster;

const NO_ITEMS: never[] = [];

type CalibrationCreate = components['schemas']['CalibrationCreate'];
type Calibration = components['schemas']['Calibration'];

const RECORD_FIELDS = [
  'performedOn',
  'historyTypeCode',
  'resultCode',
  'nextDueOn',
  'agencyName',
  'certificateNo',
  'remarks',
] as const;

const useRecordWrite = (onDone: (saved: Calibration) => void) => {
  const { client } = useApiClient();

  return useMasterWrite<CalibrationCreate, Calibration>({
    request: (body, headers) =>
      client.POST('/maintenance/calibrations', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body,
      }),
    etagPath: null,
    invalidateKeys: [gaugeKeys.all, ['calibrations']],
    knownFields: RECORD_FIELDS,
    keyLifetime: 'until-applied',
    onSuccess: onDone,
  });
};

export interface GaugeMasterScreenProps {
  today?: string;
}

type DialogState = { mode: 'create' } | { mode: 'edit'; equipmentId: number };

const useRetireWrite = (
  action: 'deactivate' | 'dispose',
  equipmentId: number | null,
  onDone: () => void,
) => {
  const { client } = useApiClient();

  return useMasterWrite<void, Equipment>({
    request: (_variables, headers) => {
      const params = {
        path: { equipmentId: equipmentId ?? 0 },
        header: {
          'Idempotency-Key': headers['Idempotency-Key'],
          'If-Match': headers['If-Match'] ?? '',
        },
      };

      return action === 'deactivate'
        ? client.POST('/mdm/equipments/{equipmentId}:deactivate', { params })
        : client.POST('/mdm/equipments/{equipmentId}:dispose', { params });
    },
    etagPath: equipmentId === null ? null : gaugeDetailPath(equipmentId),
    invalidateKeys: [gaugeKeys.all],
    knownFields: [],
    onSuccess: onDone,
  });
};

export const GaugeMasterScreen = ({ today = todayIso() }: GaugeMasterScreenProps = {}) => {
  const { client } = useApiClient();
  const toast = useToast();
  const [requestedFilters, setFilters] = useState<GaugeFilters>(defaultGaugeFilters);
  const plant = useMasterDataPlant(requestedFilters.plantId);
  const filters = { ...requestedFilters, plantId: plant.picked };
  const plantFixed = plant.options !== null && plant.options.length === 0;
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  useOnMasterDataPlantChange(plant, () => setSelectedId(null));
  const [values, setValues] = useState<GaugeFormValues>(() => emptyFormValues(''));
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
  const [record, setRecord] = useState<CalibrationRecordDraft | null>(null);
  const [recordErrors, setRecordErrors] = useState<RecordErrors>({});
  const [retiring, setRetiring] = useState<'deactivate' | 'dispose' | null>(null);

  const plants = usePlantLookup();
  const uoms = useUomLookup();
  const statusValues = useCodeValues(CODE_GROUPS.equipmentStatus);
  const typeValues = useCodeValues(CODE_GROUPS.instrumentType);
  const instrumentTypeCodes = useMemo(
    () => (typeValues.data ?? NO_ITEMS).map((value) => value.code),
    [typeValues.data],
  );

  const gauges = useGaugeList(
    { ...filters, plantId: plant.plantId },
    instrumentTypeCodes,
    typeValues.data !== undefined && !plant.isChecking,
  );
  const cycleValues = useCodeValues(CODE_GROUPS.cycleType);
  const historyTypeValues = useCodeValues(CODE_GROUPS.calibrationHistoryType);
  const resultValues = useCodeValues(CODE_GROUPS.calibrationResult);
  const historyTypeOptions = toCodeLabels(historyTypeValues.data ?? NO_ITEMS);
  const resultOptions = toCodeLabels(resultValues.data ?? NO_ITEMS);

  const editingId = dialog?.mode === 'edit' ? dialog.equipmentId : null;
  const detail = useGaugeDetail(editingId);
  const selectedDetail = useGaugeDetail(selectedId);
  const selectedHistory = useCalibrationHistory(selectedId);

  const items = gauges.data?.items ?? NO_ITEMS;
  const listTruncated = gauges.data !== undefined && isTruncated(gauges.data.page, items.length);

  const plantSource: LookupSource = {
    entries: plants.plants,
    isError: plants.isError,
    isLoading: plants.isLoading,
  };
  const uomSource: LookupSource = {
    entries: uoms.uoms,
    isError: uoms.isError,
    isLoading: uoms.isLoading,
  };
  const plantOptions = plant.options ?? selectableOptions(plantSource, values.plantId);
  const uomOptions = selectableOptions(uomSource, values.precisionUomId);
  const statusOptions = toCodeLabels(statusValues.data ?? NO_ITEMS);
  const typeOptions = ensureOption(
    toCodeLabels(typeValues.data ?? NO_ITEMS),
    values.equipmentTypeCode,
  );
  const typeOptionsNote = typeValues.isError ? t.optionsLoadFailed : undefined;

  const cycleOptions = ensureOption(
    toCodeLabels(cycleValues.data ?? NO_ITEMS),
    values.calibrationCycleTypeCode,
  );

  const lookupNote = (lookup: { isError: boolean; truncated: boolean }): string | undefined =>
    lookup.isError ? t.optionsLoadFailed : lookup.truncated ? t.optionsTruncated : undefined;

  const optionsNote = lookupNote(plants) ?? lookupNote(uoms);

  const carried: CarriedGaugeValues =
    detail.data === undefined ? emptyCarriedValues() : carriedFrom(detail.data.equipment);

  const isCreate = dialog?.mode === 'create';

  const decimalScale =
    uoms.uoms.find((uom) => uom.value === values.precisionUomId)?.decimalScale ?? null;

  const write = useMasterWrite<GaugeFormValues, Equipment>({
    request: (formValues, headers) =>
      isCreate
        ?
          client.POST('/mdm/equipments', {
            params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
            body: toGaugeCreate(formValues, carried),
          })
        : client.PUT('/mdm/equipments/{equipmentId}', {
            params: {
              path: { equipmentId: editingId ?? 0 },
              header: {
                'Idempotency-Key': headers['Idempotency-Key'],
                'If-Match': headers['If-Match'] ?? '',
              },
            },
            body: toGaugeUpdate(
              formValues,
              carried,
              detail.data?.editability.codeEditable ?? false,
            ),
          }),
    etagPath: editingId === null ? null : gaugeDetailPath(editingId),
    invalidateKeys: [gaugeKeys.all],
    knownFields: GAUGE_FORM_FIELDS,
    onSuccess: () => {
      setDialog(null);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const deactivateWrite = useRetireWrite('deactivate', selectedId, () => {
    void selectedDetail.refetch();
    setRetiring(null);
    toast.show({ variant: 'success', description: messages.common.saved });
  });

  const disposeWrite = useRetireWrite('dispose', selectedId, () => {
    setRetiring(null);
    setSelectedId(null);
    toast.show({ variant: 'success', description: messages.common.saved });
  });

  const resetIfIdle = (target: { isSaving: boolean; reset: () => void }): void => {
    if (target.isSaving) return;

    target.reset();
  };

  const resetEditing = (): void => {
    resetIfIdle(write);
    resetIfIdle(deactivateWrite);
    resetIfIdle(disposeWrite);
  };

  const openCreate = (): void => {
    resetEditing();
    setLocalErrors({});
    setValues(emptyFormValues(plant.plantId));
    setDialog({ mode: 'create' });
  };

  const openEdit = (gauge: Equipment): void => {
    resetEditing();
    setLocalErrors({});
    setValues(formValuesFrom(gauge));
    setDialog({ mode: 'edit', equipmentId: gauge.equipmentId });
  };

  const closeDialog = (): void => {
    resetEditing();
    setDialog(null);
  };

  const changeValues = (patch: Partial<GaugeFormValues>): void => {
    setValues((current) => ({ ...current, ...patch }));

    for (const field of Object.keys(patch)) {
      setLocalErrors((current) => {
        if (!(field in current)) return current;
        const next = { ...current };
        delete next[field];
        return next;
      });
      write.clearFieldError(field);
    }
  };

  const save = (): void => {
    const errors = validateGauge(values, { isCreate, decimalScale });
    setLocalErrors(errors);

    if (Object.keys(errors).length > 0) return;

    write.write(values);
  };

  const listPane = useGaugeListPane({
    items,
    isLoading: gauges.isLoading || typeValues.isPending,
    appliedFilters: filters,
    onApplyFilters: setFilters,
    plantOptions: selectableOptions(plantSource, filters.plantId),
    plant,
    today,
    typeOptions,
    typeOptionsNote,
    isTruncated: listTruncated,
    selectedId,
    onSelect: setSelectedId,
    loadError: typeValues.isError ? (
      <LoadErrorBanner
        error={toApiError(typeValues.error)}
        onRetry={() => void typeValues.refetch()}
      />
    ) : gauges.isError ? (
      <LoadErrorBanner error={toApiError(gauges.error)} onRetry={() => void gauges.refetch()} />
    ) : null,
  });

  const gauge = selectedDetail.data?.equipment ?? null;
  const deactivate = deactivateAvailability(gauge);
  const dispose = disposeAvailability(gauge, statusOptions);
  const retireWriteInFlight = retiring === 'dispose' ? disposeWrite : deactivateWrite;

  const recordWrite = useRecordWrite((saved) => {
    setRecord(null);
    toast.show(
      saved.resultCode === FAIL_RESULT_CODE
        ? { variant: 'warning', description: t.record.savedFail }
        : { variant: 'success', description: t.record.saved },
    );
  });

  const dueFrom = (performedOn: string): string =>
    addCycle(performedOn, gauge?.calibrationCycleInterval, gauge?.calibrationCycleTypeCode);

  const openRecord = (): void => {
    resetIfIdle(recordWrite);
    setRecordErrors({});
    const draft = emptyRecordDraft(today);
    setRecord({ ...draft, nextDueOn: dueFrom(draft.performedOn) });
  };

  const changeRecord = (patch: Partial<CalibrationRecordDraft>): void => {
    setRecord((current) => {
      if (current === null) return current;
      const next = { ...current, ...patch };
      if (patch.performedOn !== undefined && next.historyTypeCode === CALIBRATION_HISTORY_TYPE) {
        next.nextDueOn = dueFrom(patch.performedOn);
      }
      return next;
    });
    for (const field of Object.keys(patch)) {
      setRecordErrors((current) => {
        if (!(field in current)) return current;
        const next = { ...current };
        delete next[field as keyof RecordErrors];
        return next;
      });
      recordWrite.clearFieldError(field);
    }
  };

  const saveRecord = (): void => {
    if (record === null || gauge === null) return;
    const errors = validateRecord(record);
    setRecordErrors(errors);
    if (Object.keys(errors).length > 0) return;
    recordWrite.write(toRecordBody(gauge.equipmentId, record));
  };

  const codeLockReason =
    dialog?.mode === 'edit' && detail.data !== undefined
      ? codeLockMessage(detail.data.editability)
      : null;

  return (
    <div className="screen">
      {optionsNote !== undefined && (
        <div className="banner-slot">
          <AlertBanner variant="warning">{optionsNote}</AlertBanner>
        </div>
      )}

      {listTruncated && (
        <div className="banner-slot">
          <AlertBanner variant="warning">
            {t.listTruncated(items.length, gauges.data?.page.total ?? items.length)}
          </AlertBanner>
        </div>
      )}

      <ListDetailWorkspace
        storageKey="omf-mes:gauge-master"
        initialRatio={0.6}
        filter={{ label: messages.common.paneList.filter, content: listPane.filter }}
        list={{
          label: t.paneTitle,
          title: t.paneTitle,
          count: gauges.isError ? undefined : (listPane.visibleCount ?? gauges.data?.page.total),
          add: <ListAddButton label={t.actions.addTarget} onClick={openCreate} />,
          content: listPane.list,
        }}
        detail={{
          label: t.detail.title,
          className: 'gauge-master-detail-pane',
          content: (
            <GaugeDetailPane
              hasSelection={selectedId !== null}
              gauge={selectedDetail.data?.equipment ?? null}
              isError={selectedDetail.isError}
              loadError={
                <LoadErrorBanner
                  error={toApiError(selectedDetail.error)}
                  onRetry={() => void selectedDetail.refetch()}
                />
              }
              today={today}
              typeOptions={typeOptions}
              cycleOptions={cycleOptions}
              uomSource={uomSource}
              edit={editAvailability(gauge)}
              onEdit={() => {
                if (gauge !== null) openEdit(gauge);
              }}
              deactivate={deactivate}
              dispose={dispose}
              isRetiring={deactivateWrite.isSaving || disposeWrite.isSaving}
              onDeactivate={() => {
                resetIfIdle(deactivateWrite);
                setRetiring('deactivate');
              }}
              onDispose={() => {
                resetIfIdle(disposeWrite);
                setRetiring('dispose');
              }}
              history={
                <CalibrationHistoryPane
                  items={selectedHistory.data?.items ?? NO_ITEMS}
                  totalCount={selectedHistory.data?.totalCount ?? null}
                  pageSize={CALIBRATION_PAGE_SIZE}
                  isLoading={selectedHistory.isLoading}
                  isError={selectedHistory.isError}
                  historyTypeOptions={historyTypeOptions}
                  resultOptions={resultOptions}
                  add={recordAvailability(gauge)}
                  onAdd={openRecord}
                />
              }
            />
          ),
        }}
      />

      {dialog !== null && (
        <GaugeFormDialog
          mode={dialog.mode}
          values={values}
          onChange={changeValues}
          typeOptions={typeOptions}
          typeOptionsNote={typeOptionsNote}
          fieldErrors={{ ...write.fieldErrors, ...localErrors }}
          banner={
            <SaveErrorBanner error={write.error} onReload={() => void detail.refetch()} />
          }
          codeLockReason={codeLockReason}
          plantOptions={plantOptions}
          plantFixed={plantFixed}
          cycleOptions={cycleOptions}
          uomOptions={uomOptions}
          optionsNote={optionsNote}
          isSaving={write.isSaving}
          canSave={hasRequiredValues(values, { isCreate })}
          onClose={closeDialog}
          onSave={save}
        />
      )}

      {record !== null && gauge !== null && (
        <CalibrationRecordDialog
          gaugeCode={gauge.equipmentCode}
          draft={record}
          errors={{ ...recordWrite.fieldErrors, ...recordErrors }}
          historyTypeOptions={ensureOption(historyTypeOptions, record.historyTypeCode)}
          resultOptions={resultOptions}
          banner={<SaveErrorBanner error={recordWrite.error} />}
          isSaving={recordWrite.isSaving}
          onChange={changeRecord}
          onClose={() => {
            resetIfIdle(recordWrite);
            setRecord(null);
          }}
          onSave={saveRecord}
        />
      )}

      {retiring !== null && gauge !== null && (
        <RetireConfirmDialog
          title={retiring === 'dispose' ? t.retire.disposeTitle : t.retire.deactivateTitle}
          iconClass={retiring === 'dispose' ? 'dialog-icon-delete' : 'dialog-icon-block'}
          target={{
            caption: retiring === 'dispose' ? t.retire.disposeCaption : t.retire.deactivateCaption,
            name: t.retire.targetName(gauge.equipmentName),
            meta: t.retire.targetCode(gauge.equipmentCode),
          }}
          question={retiring === 'dispose' ? t.retire.disposeQuestion : t.retire.deactivateQuestion}
          impactNote={retiring === 'dispose' ? t.retire.disposeImpact : t.retire.deactivateImpact}
          reversibilityNote={
            retiring === 'dispose'
              ? t.retire.disposeNotReversible
              : t.retire.deactivateNotReversibleHere
          }
          confirmLabel={
            retiring === 'dispose' ? t.retire.disposeConfirm : t.retire.deactivateConfirm
          }
          isSaving={retireWriteInFlight.isSaving}
          banner={
            <SaveErrorBanner
              error={retireWriteInFlight.error}
              onReload={() => void selectedDetail.refetch()}
            />
          }
          onClose={() => setRetiring(null)}
          onConfirm={() => retireWriteInFlight.write(undefined)}
        />
      )}
    </div>
  );
};
