import { AlertBanner, Button, Icon, SkeletonText, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useState } from 'react';

import { useMasterDataPlant } from '../../patterns/master-data-plant';
import { useApiClient } from '../../patterns/api-context';
import { BoardFrame } from '../../patterns/board-frame';
import { lookupDisplayLabel, type LookupSource } from '../../patterns/lookup-display';
import { SaveErrorBanner, codeLockMessage, useMasterWrite } from '../../patterns/master';
import { toApiError } from '../../patterns/request';
import {
  deactivateAvailability,
  disposeAvailability,
  labelNote,
  referenceNote,
} from './asset-actions';
import {
  CODE_GROUPS,
  codeLabel,
  codeOptionsNote,
  defaultToolFilters,
  selectableOptions,
  toCodeLabels,
  toLookupEntries,
} from './code-options';
import type { BatchResult } from './import-result';
import { LoadErrorBanner } from './load-error-banner';
import { RetireConfirmDialog } from './retire-confirm-dialog';
import { emptyFormValues, formValuesFrom, toToolCreate, toToolUpdate } from './mappers';
import { ToolDetailEmpty, ToolDetailPane } from './tool-detail-pane';
import { ToolFormDialog } from './tool-form-dialog';
import { ToolImportDialog } from './tool-import-dialog';
import { useToolListPane } from './tool-list-pane';
import { TOOL_FORM_FIELDS, validateTool } from './tool-validation';
import './layout.css';
import {
  type ToolPaging,
  toolDetailPath,
  toolKeys,
  useCodeValues,
  usePlantLookup,
  useToolDetail,
  useToolList,
} from './queries';
import type { Mold, ToolFilters, ToolFormValues } from './types';
import { ListAddButton } from '../../patterns/po-board';

const t = messages.toolMaster;
const hub = messages.common.inspectionHub;

const FIRST_PAGING: ToolPaging = { page: 1, size: 100 };

const SHOT_CONVERSION_MOLDS_KEY = ['lookups', 'molds'] as const;
const TOOL_WRITE_KEYS = [toolKeys.all, SHOT_CONVERSION_MOLDS_KEY] as const;

const NO_ITEMS: never[] = [];

type DialogState = { mode: 'create' } | { mode: 'edit'; moldId: number };

interface ToolImportInput {
  file: File;
  plantId: number;
}

const toImportBody = ({ file, plantId }: ToolImportInput): { file: string; plantId: number } => {
  const form = new FormData();

  form.append('file', file);
  form.append('plantId', String(plantId));

  return form as unknown as { file: string; plantId: number };
};

const useToolImport = (onDone: (result: BatchResult) => void) => {
  const { client } = useApiClient();

  return useMasterWrite<ToolImportInput, BatchResult>({
    request: (input, headers) =>
      client.POST('/mdm/molds:import', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body: toImportBody(input),
      }),
    etagPath: null,
    invalidateKeys: TOOL_WRITE_KEYS,
    knownFields: [],
    onSuccess: onDone,
  });
};

const useRetireWrite = (
  action: 'deactivate' | 'dispose',
  moldId: number | null,
  onDone: () => void,
) => {
  const { client } = useApiClient();

  return useMasterWrite<void, Mold>({
    request: (_variables, headers) => {
      const params = {
        path: { moldId: moldId ?? 0 },
        header: {
          'Idempotency-Key': headers['Idempotency-Key'],
          'If-Match': headers['If-Match'] ?? '',
        },
      };

      return action === 'deactivate'
        ? client.POST('/mdm/molds/{moldId}:deactivate', { params })
        : client.POST('/mdm/molds/{moldId}:dispose', { params });
    },
    etagPath: moldId === null ? null : toolDetailPath(moldId),
    invalidateKeys: TOOL_WRITE_KEYS,
    knownFields: [],
    onSuccess: onDone,
  });
};

export const ToolMasterScreen = () => {
  const { client } = useApiClient();
  const toast = useToast();
  const [requestedFilters, setRequestedFilters] = useState<ToolFilters>(defaultToolFilters);
  const [paging, setPaging] = useState<ToolPaging>(FIRST_PAGING);
  const plant = useMasterDataPlant(requestedFilters.plantId);
  const filters = { ...requestedFilters, plantId: plant.picked };
  const setFilters = (next: ToolFilters): void => {
    setRequestedFilters(next);
    setPaging((current) => ({ ...current, page: 1 }));
  };
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [pickedId, setPickedId] = useState<number | null>(null);
  const [values, setValues] = useState<ToolFormValues>(() => emptyFormValues(''));
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
  const [retiring, setRetiring] = useState<'deactivate' | 'dispose' | null>(null);
  const [importing, setImporting] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importPlantId, setImportPlantId] = useState('');
  const [importResult, setImportResult] = useState<BatchResult | null>(null);

  const tools = useToolList({ ...filters, plantId: plant.plantId }, paging, !plant.isChecking);
  const plants = usePlantLookup();
  const statusValues = useCodeValues(CODE_GROUPS.assetStatus);
  const typeValues = useCodeValues(CODE_GROUPS.toolType);

  const editingId = dialog?.mode === 'edit' ? dialog.moldId : null;
  const detail = useToolDetail(pickedId);

  const items = tools.data?.items ?? NO_ITEMS;
  const statusOptions = toCodeLabels(statusValues.data ?? NO_ITEMS);
  const plantSource: LookupSource = {
    entries: plants.plants,
    isError: plants.isError,
    isLoading: plants.isLoading,
  };
  const typeSource: LookupSource = {
    entries: toLookupEntries(typeValues.data ?? NO_ITEMS),
    isError: typeValues.isError,
    isLoading: typeValues.isPending,
  };
  const typeNote = codeOptionsNote(typeSource, t.typeOptionsEmpty, t.optionsLoadFailed);

  const optionsNote = plants.isError
    ? t.optionsLoadFailed
    : plants.truncated
      ? t.optionsTruncated
      : undefined;

  const isCreate = dialog?.mode === 'create';
  const tool = detail.data?.mold ?? null;

  const write = useMasterWrite<ToolFormValues, Mold>({
    request: (formValues, headers) =>
      isCreate
        ? client.POST('/mdm/molds', {
            params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
            body: toToolCreate(formValues),
          })
        : client.PUT('/mdm/molds/{moldId}', {
            params: {
              path: { moldId: editingId ?? 0 },
              header: {
                'Idempotency-Key': headers['Idempotency-Key'],
                'If-Match': headers['If-Match'] ?? '',
              },
            },
            body: toToolUpdate(formValues, detail.data?.editability.codeEditable ?? false),
          }),
    etagPath: editingId === null ? null : toolDetailPath(editingId),
    invalidateKeys: TOOL_WRITE_KEYS,
    knownFields: TOOL_FORM_FIELDS,
    onSuccess: (saved) => {
      if (isCreate) setPickedId(saved.moldId);
      setDialog(null);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const deactivateWrite = useRetireWrite('deactivate', pickedId, () => {
    void detail.refetch();
    setRetiring(null);
    toast.show({ variant: 'success', description: messages.common.saved });
  });

  const disposeWrite = useRetireWrite('dispose', pickedId, () => {
    void detail.refetch();
    setRetiring(null);
    toast.show({ variant: 'success', description: messages.common.saved });
  });

  const importWrite = useToolImport((result) => {
    setImportResult(result);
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

  const openEdit = (target: Mold): void => {
    resetEditing();
    setLocalErrors({});
    setValues(formValuesFrom(target));
    setDialog({ mode: 'edit', moldId: target.moldId });
  };

  const closeDialog = (): void => {
    resetEditing();
    setRetiring(null);
    setDialog(null);
  };

  const changeValues = (patch: Partial<ToolFormValues>): void => {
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
    const errors = validateTool(values, { isCreate });
    setLocalErrors(errors);

    if (Object.keys(errors).length > 0) return;

    write.write(values);
  };

  const deactivate = deactivateAvailability(tool);
  const dispose = disposeAvailability(tool, statusOptions);
  const retireWriteInFlight = retiring === 'dispose' ? disposeWrite : deactivateWrite;

  const codeLockReason =
    dialog?.mode === 'edit' && detail.data !== undefined
      ? codeLockMessage(detail.data.editability)
      : null;

  const openImport = (): void => {
    resetIfIdle(importWrite);
    setImportFile(null);
    setImportPlantId(plant.plantId);
    setImportResult(null);
    setImporting(true);
  };

  const toolPane = useToolListPane({
    items,
    isLoading: tools.isPending,
    appliedFilters: filters,
    onApplyFilters: setFilters,
    plantOptions: selectableOptions(plantSource, filters.plantId),
    plant,
    typeSource,
    typeNote,
    statusOptions,
    selectedId: pickedId,
    onPick: (row) => setPickedId(row.moldId),
    onUnpick: () => setPickedId(null),
    pageMeta: tools.data !== undefined && !tools.isError ? tools.data.page : null,
    onChangePage: (page) => setPaging((current) => ({ ...current, page })),
    onChangePageSize: (size) => setPaging({ page: 1, size }),
    loadError: tools.isError ? (
      <LoadErrorBanner error={toApiError(tools.error)} onRetry={() => void tools.refetch()} />
    ) : null,
  });

  const detailPane = (): ReactNode => {
    if (pickedId === null) return <ToolDetailEmpty />;
    if (tool === null) {
      if (detail.isError) {
        return (
          <LoadErrorBanner error={toApiError(detail.error)} onRetry={() => void detail.refetch()} />
        );
      }
      return (
        <div role="status" aria-label={t.loading.detail}>
          <SkeletonText lines={4} />
        </div>
      );
    }
    return (
      <ToolDetailPane
        tool={tool}
        plantName={lookupDisplayLabel(plantSource, String(tool.plantId))}
        typeLabel={codeLabel(tool.toolTypeCode, typeSource.entries)}
        statusLabel={codeLabel(tool.statusCode, statusOptions)}
        labelIssueCount={detail.data?.labelIssueCount ?? null}
        deactivate={deactivate}
        dispose={dispose}
        onEdit={() => openEdit(tool)}
        onDeactivate={() => {
          resetIfIdle(deactivateWrite);
          setRetiring('deactivate');
        }}
        onDispose={() => {
          resetIfIdle(disposeWrite);
          setRetiring('dispose');
        }}
      />
    );
  };

  return (
    <>
      <BoardFrame
        splitKey="omf-mes:tool-master:split"
        splitter={{
          label: hub.splitter,
          collapseLabel: hub.listCollapse,
          expandLabel: hub.listExpand,
        }}
        above={{
          label: messages.common.paneList.filter,
          content: (
            <>
              {optionsNote !== undefined && (
                <div className="banner-slot">
                  <AlertBanner variant="warning">{optionsNote}</AlertBanner>
                </div>
              )}
              <div className="pane po-board-filter tool-master-filter-box">{toolPane.filter}</div>
            </>
          ),
        }}
        list={{
          label: t.paneTitle,
          count: tools.data !== undefined && !tools.isError ? tools.data.page.total : undefined,
          action: (
            <>
              <Button
                size="sm"
                variant="outlined"
                leadingIcon={<Icon name="upload" size={18} aria-hidden />}
                onClick={openImport}
              >
                {t.actions.importTools}
              </Button>
              <ListAddButton label={t.actions.addToolTarget} onClick={openCreate} />
            </>
          ),
          content: toolPane.list,
        }}
        detail={{
          label: t.detail.title,
          content: detailPane(),
          openKey: pickedId === null ? null : String(pickedId),
        }}
      />

      {dialog !== null && (
        <ToolFormDialog
          mode={dialog.mode}
          values={values}
          onChange={changeValues}
          fieldErrors={{ ...write.fieldErrors, ...localErrors }}
          banner={<SaveErrorBanner error={write.error} onReload={() => void detail.refetch()} />}
          codeLockReason={codeLockReason}
          plantOptions={selectableOptions(plantSource, values.plantId)}
          typeSource={typeSource}
          typeNote={typeNote}
          optionsNote={optionsNote}
          isSaving={write.isSaving}
          onClose={closeDialog}
          onSave={save}
        />
      )}

      {retiring !== null && tool !== null && (
        <RetireConfirmDialog
          title={retiring === 'dispose' ? t.retire.disposeTitle : t.retire.deactivateTitle}
          iconClass={retiring === 'dispose' ? 'dialog-icon-delete' : 'dialog-icon-block'}
          target={{
            caption: retiring === 'dispose' ? t.retire.disposeCaption : t.retire.deactivateCaption,
            name: tool.moldName,
            meta: tool.moldCode,
          }}
          question={retiring === 'dispose' ? t.retire.disposeQuestion : t.retire.deactivateQuestion}
          referenceNote={referenceNote(
            detail.data?.editability.referenceCount,
            detail.data?.editability.referenceCountCapped === true,
          )}
          outsideNote={labelNote(detail.data?.labelIssueCount ?? null)}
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
              onReload={() => void detail.refetch()}
            />
          }
          onClose={() => setRetiring(null)}
          onConfirm={() => retireWriteInFlight.write(undefined)}
        />
      )}
      {importing && (
        <ToolImportDialog
          plantId={importPlantId}
          plantOptions={selectableOptions(plantSource, importPlantId)}
          onSelectPlant={setImportPlantId}
          file={importFile}
          onSelectFile={(file) => {
            setImportFile(file);
            setImportResult(null);
            resetIfIdle(importWrite);
          }}
          result={importResult}
          banner={<SaveErrorBanner error={importWrite.error} />}
          isSaving={importWrite.isSaving}
          onClose={() => {
            resetIfIdle(importWrite);
            setImporting(false);
          }}
          onSubmit={() => {
            if (importFile === null || importPlantId === '') return;

            setImportResult(null);
            importWrite.write({ file: importFile, plantId: Number(importPlantId) });
          }}
        />
      )}
    </>
  );
};
