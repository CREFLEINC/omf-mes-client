import {
  AlertBanner,
  Button,
  Checkbox,
  Chip,
  type Column,
  Dialog,
  EmptyState,
  Icon,
  SkeletonText,
  TextField,
  useToast,
} from '@crefle/web-ui';
import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';

import { useApiClient } from '../../patterns/api-context';
import { CutHint } from '../../patterns/cut-hint';
import { hasChangedFilters } from '../../patterns/filter-more';
import { ListTable } from '../../patterns/list-table';
import {
  CodeLockLabel,
  LockedFieldIcon,
  SaveErrorBanner,
  codeLockMessage,
  requireIfMatch,
  useMasterWrite,
} from '../../patterns/master';
import { TAB_PAGE_SIZES, type TabPageSize } from '../../patterns/client-page';
import { PageNav, type PageNavMeta } from '../../patterns/page-nav';
import { PaneEmptyIcon } from '../../patterns/pane-empty-icon';
import { ListAddButton, useFitToViewport } from '../../patterns/po-board';
import { runRequest } from '../../patterns/request';
import { PagedSelect, Select } from '../../patterns/select';
import { LoadErrorBanner } from '../../patterns/load-error-banner';
import {
  plantIdQuery,
  useMasterDataPlant,
  useOnMasterDataPlantChange,
} from '../../patterns/master-data-plant';
import {
  emptyProcessFormValues,
  isSameProcessValues,
  processToFormValues,
  toProcessCreate,
  toProcessUpdate,
} from './process-master';
import { FieldLabel } from './field-label';
import { LeaveGuard } from './leave-guard';
import { PROCESS_FORM_FIELDS, validateProcess } from './process-validation';
import {
  type ListPaging,
  processDetailPath,
  processKeys,
  processListScope,
  useProcessDetail,
  useProcessList,
  useProcessTypeOptions,
} from './queries';
import { resolveRoutingStatus } from './routing-status';
import type { Process, ProcessDetailResponse, ProcessFilters, ProcessFormValues } from './types';

type ProcessRoutingUsage = NonNullable<ProcessDetailResponse['routingUsage']>;
import './layout.css';
import { registeredNameOf } from '../../patterns/vi-master-names';

const t = messages.routing;

const PROCESS_EDIT_TARGET_PARAMS = ['mode'] as const;

const DEFAULT_FILTERS: ProcessFilters = { q: '', processTypeCode: '', activeState: '' };

const PROCESS_SEARCH_PAGE_SIZE = 20;
const NAME_VI_MAX = 200;

interface ProcessFormState {
  source: 'create' | ProcessDetailResponse;
  baseline: ProcessFormValues;
  values: ProcessFormValues;
}

type ActivationIntent = 'activate' | 'deactivate';

export const ProcessMasterPane = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { client } = useApiClient();
  const toast = useToast();
  const { splitRef, aboveRef } = useFitToViewport();

  const filters = useMemo<ProcessFilters>(
    () => ({
      q: searchParams.get('q') ?? '',
      processTypeCode: searchParams.get('type') ?? '',
      activeState:
        searchParams.get('active') === '1'
          ? 'ACTIVE'
          : searchParams.get('active') === '0'
            ? 'INACTIVE'
            : '',
    }),
    [searchParams],
  );
  const paging = useMemo<ListPaging>(
    () => ({
      page: Math.max(1, Number(searchParams.get('page')) || 1),
      size: TAB_PAGE_SIZES.find((size) => String(size) === searchParams.get('size')) ?? 100,
    }),
    [searchParams],
  );
  const isCreateOpen = searchParams.get('mode') === 'create';
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const plant = useMasterDataPlant();
  const list = useProcessList(filters, paging, plant.plantId, !plant.isChecking);
  const processes = list.data?.items ?? [];
  const detail = useProcessDetail(selectedId);
  const typeOptions = useProcessTypeOptions();

  const [formState, setFormState] = useState<ProcessFormState | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const formSource: ProcessFormState['source'] | null = detail.data ?? null;

  if (formSource === null) {
    if (formState !== null) setFormState(null);
  } else if (formState?.source !== formSource) {
    const seeded = processToFormValues(formSource.process);
    setFormState({ source: formSource, baseline: seeded, values: seeded });
  }

  const values = formState?.values ?? emptyProcessFormValues();
  const isDirty = formState !== null && !isSameProcessValues(values, formState.baseline);
  const [localErrors, setLocalErrors] = useState<Partial<Record<keyof ProcessFormValues, string>>>(
    {},
  );

  const savedMoveRef = useRef(false);
  useEffect(() => {
    savedMoveRef.current = false;
  }, [searchParams]);

  const updateParams = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(patch)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    setSearchParams(next);
  };

  const write = useMasterWrite<ProcessFormValues, Process>({
    request: (nextValues, headers) =>
      client.PUT('/mdm/processes/{processId}', {
        params: {
          path: { processId: selectedId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': requireIfMatch(headers),
          },
        },
        body: toProcessUpdate(nextValues, detail.data?.process.plantId ?? Number(plant.plantId)),
      }),
    etagPath: selectedId === null ? null : processDetailPath(selectedId),
    invalidateKeys: [processKeys.all],
    knownFields: PROCESS_FORM_FIELDS,
    onSuccess: (saved) => {
      setLocalErrors({});
      const seeded = processToFormValues(saved);
      setFormState((current) =>
        current === null ? current : { source: current.source, baseline: seeded, values: seeded },
      );
      setIsEditing(false);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const [activationIntent, setActivationIntent] = useState<ActivationIntent | null>(null);
  const immediateDeactivate = useRef(false);
  const [deactivateNow, setDeactivateNow] = useState(false);
  const activationWrite = useMasterWrite<ActivationIntent, Process>({
    request: (intent, headers) =>
      intent === 'deactivate'
        ? client.POST('/mdm/processes/{processId}:deactivate', {
            params: {
              path: { processId: selectedId ?? 0 },
              header: {
                'Idempotency-Key': headers['Idempotency-Key'],
                'If-Match': requireIfMatch(headers),
              },
            },
          })
        : client.POST('/mdm/processes/{processId}:activate', {
            params: {
              path: { processId: selectedId ?? 0 },
              header: {
                'Idempotency-Key': headers['Idempotency-Key'],
                'If-Match': requireIfMatch(headers),
              },
            },
          }),
    etagPath: selectedId === null ? null : processDetailPath(selectedId),
    invalidateKeys: [processKeys.all],
    knownFields: [],
    onSuccess: (saved) => {
      immediateDeactivate.current = false;
      setActivationIntent(null);
      toast.show({
        variant: 'success',
        description: saved.isActive ? t.dialog.processReactivated : t.dialog.processDeactivated,
      });
    },
  });

  const applyFilters = (nextFilters: ProcessFilters) => {
    updateParams({
      q: nextFilters.q === '' ? null : nextFilters.q,
      type: nextFilters.processTypeCode === '' ? null : nextFilters.processTypeCode,
      inactive: null,
      active:
        nextFilters.activeState === '' ? null : nextFilters.activeState === 'ACTIVE' ? '1' : '0',
      page: null,
      mode: null,
    });
  };

  useOnMasterDataPlantChange(plant, () => {
    if (isDirty) return;
    setSelectedId(null);
    updateParams({ q: null, page: null });
  });

  const changeValues = (patch: Partial<ProcessFormValues>) => {
    setFormState((current) =>
      current === null ? current : { ...current, values: { ...current.values, ...patch } },
    );
    for (const field of Object.keys(patch) as (keyof ProcessFormValues)[]) {
      write.clearFieldError(field);
      setLocalErrors((current) => {
        if (!(field in current)) return current;
        const next = { ...current };
        delete next[field];
        return next;
      });
    }
  };

  const handleSave = () => {
    const errors = validateProcess(values);
    setLocalErrors(errors);
    if (Object.keys(errors).length === 0) write.write(values);
  };

  const reloadDetail = () => {
    write.reset();
    activationWrite.reset();
    setLocalErrors({});
    setFormState(null);
    void detail.refetch();
  };

  const [pendingAction, setPendingAction] = useState<{
    id: number;
    kind: 'edit' | 'status';
  } | null>(null);
  if (pendingAction !== null && detail.data?.process.processId === pendingAction.id) {
    setPendingAction(null);
    if (pendingAction.kind === 'edit') setIsEditing(true);
    else if (detail.data.process.isActive === false) setActivationIntent('activate');
    else if (detail.data.routingUsage?.routingCount === 0) setDeactivateNow(true);
    else setActivationIntent('deactivate');
  }
  useEffect(() => {
    if (!deactivateNow) return;
    setDeactivateNow(false);
    immediateDeactivate.current = true;
    activationWrite.write('deactivate');
  }, [deactivateNow, activationWrite]);
  useEffect(() => {
    if (activationWrite.error == null || !immediateDeactivate.current) return;
    immediateDeactivate.current = false;
    setActivationIntent('deactivate');
  }, [activationWrite.error]);
  const rowActionsLocked = activationWrite.isSaving || deactivateNow;
  const startRowAction = (id: number, kind: 'edit' | 'status') => {
    setIsEditing(false);
    if (kind === 'edit') {
      write.reset();
      setLocalErrors({});
    } else {
      activationWrite.reset();
    }
    setPendingAction({ id, kind });
    setSelectedId(id);
  };

  const columns: Column<Process>[] = [
    {
      key: 'processCode',
      header: t.fields.processCode,
      width: '136px',
      align: 'center',
      render: (process) => (
        <CutHint className="cut-hint-text" text={process.processCode}>
          {process.processCode}
        </CutHint>
      ),
    },
    {
      key: 'processName',
      header: t.fields.processName,
      align: 'center',
      render: (process) => (
        <CutHint className="cut-hint-text" text={registeredNameOf(process, process.processName)}>
          {registeredNameOf(process, process.processName)}
        </CutHint>
      ),
    },
    {
      key: 'nameVi',
      header: t.fields.processNameVi,
      width: '180px',
      render: (process) => (
        <CutHint className="cut-hint-text" text={process.nameVi ?? ''}>
          <span lang="vi">{process.nameVi ?? ''}</span>
        </CutHint>
      ),
    },
    {
      key: 'processTypeCode',
      header: t.fields.processType,
      align: 'center',
      width: '104px',
      render: (process) =>
        typeOptions.data?.find((option) => option.value === process.processTypeCode)?.label ??
        process.processTypeCode,
    },
    {
      key: 'isActive',
      header: t.fields.isActive,
      width: '96px',
      align: 'center',
      render: (process) => (
        <Chip variant="status" size="sm" status={process.isActive ? 'success' : 'idle'}>
          {process.isActive ? t.values.active : t.values.inactive}
        </Chip>
      ),
    },
    {
      key: 'manage',
      header: t.fields.manage,
      align: 'center',
      width: '208px',
      render: (process) => (
        <span className="defect-cause-row-actions">
          <Button
            variant="text"
            size="sm"
            leadingIcon={
              <Icon name={process.isActive ? 'block' : 'restart_alt'} size={16} aria-hidden />
            }
            disabled={rowActionsLocked}
            onClick={() => startRowAction(process.processId, 'status')}
          >
            {process.isActive ? messages.common.deactivate : t.actions.activateProcess}
          </Button>
          <Button
            variant="text"
            size="sm"
            leadingIcon={<Icon name="edit" size={16} aria-hidden />}
            disabled={rowActionsLocked}
            onClick={() => startRowAction(process.processId, 'edit')}
          >
            {t.actions.editProcess}
          </Button>
        </span>
      ),
    },
  ];

  const listTotal = list.data?.page.total;
  return (
    <>
      <LeaveGuard
        when={isDirty}
        watchedParams={PROCESS_EDIT_TARGET_PARAMS}
        bypassRef={savedMoveRef}
      />

      <section
        ref={aboveRef}
        className="pane inspection-standard-search routing-search"
        role="search"
      >
        <ProcessFilterBar
          filters={filters}
          plantId={plant.plantId}
          typeOptions={typeOptions.data ?? []}
          onApplyFilters={applyFilters}
        />
      </section>

      {pendingAction !== null && detail.isError && (
        <div className="banner-slot">
          <LoadErrorBanner error={detail.error} onRetry={() => void detail.refetch()} />
        </div>
      )}

      <div
        ref={splitRef}
        className="po-board-split inspection-split inspection-standard-split routing-split routing-process-split"
      >
        <ProcessListPane
          head={
            <div className="po-board-list-head">
              <h2 className="pane-title">{t.panes.processList}</h2>
              {listTotal !== undefined && (
                <span className="po-board-list-count">
                  {messages.common.paneList.count(listTotal)}
                </span>
              )}
              <div className="po-board-list-action">
                <ListAddButton
                  label={t.actions.addProcessTarget}
                  onClick={() => updateParams({ mode: 'create' })}
                />
              </div>
            </div>
          }
          processes={processes}
          columns={columns}
          filters={filters}
          isLoading={list.isPending}
          loadError={
            list.isError ? (
              <LoadErrorBanner error={list.error} onRetry={() => void list.refetch()} />
            ) : null
          }
          pageMeta={list.data?.page ?? { ...paging, total: 0 }}
          onChangePage={(page) => updateParams({ page: page === 1 ? null : String(page) })}
          onChangePageSize={(size) =>
            updateParams({ page: null, size: size === 100 ? null : String(size) })
          }
        />
      </div>

      {isEditing && detail.data !== undefined && formState !== null && (
        <ProcessEditDialog
          values={values}
          codeLockReason={codeLockMessage(detail.data.editability)}
          fieldErrors={{ ...write.fieldErrors, ...localErrors }}
          typeOptions={typeOptions.data ?? []}
          typeOptionsError={typeOptions.isError}
          isDirty={isDirty}
          isSaving={write.isSaving}
          writeError={write.error}
          onChange={changeValues}
          onSave={handleSave}
          onCancel={() => {
            write.reset();
            setLocalErrors({});
            setFormState((current) =>
              current === null ? current : { ...current, values: current.baseline },
            );
            setIsEditing(false);
          }}
          onReload={reloadDetail}
        />
      )}

      {isCreateOpen && (
        <ProcessCreateDialog
          plantId={Number(plant.plantId)}
          typeOptions={typeOptions.data ?? []}
          onClose={() => updateParams({ mode: null })}
          onCreated={() => {
            savedMoveRef.current = true;
            updateParams({ mode: null });
            toast.show({ variant: 'success', description: messages.common.saved });
          }}
        />
      )}

      <ProcessActivationDialog
        intent={activationIntent}
        referenceCount={detail.data?.editability.referenceCount ?? null}
        isReferenceCountCapped={detail.data?.editability.referenceCountCapped === true}
        routingUsage={detail.data?.routingUsage ?? null}
        process={detail.data?.process ?? null}
        isSaving={activationWrite.isSaving}
        banner={<SaveErrorBanner error={activationWrite.error} onReload={reloadDetail} />}
        onClose={() => setActivationIntent(null)}
        onConfirm={() => {
          if (activationIntent !== null) activationWrite.write(activationIntent);
        }}
      />
    </>
  );
};

interface ProcessFilterBarProps {
  filters: ProcessFilters;
  plantId: string;
  typeOptions: { value: string; label: string }[];
  onApplyFilters: (filters: ProcessFilters) => void;
}

const ProcessFilterBar = ({
  filters,
  plantId,
  typeOptions,
  onApplyFilters,
}: ProcessFilterBarProps) => {
  const { client } = useApiClient();
  const searchId = useId();
  const typeId = useId();
  const [draft, setDraft] = useState(filters.q);
  const [typeDraft, setTypeDraft] = useState(filters.processTypeCode);

  useEffect(() => setDraft(filters.q), [filters.q]);
  useEffect(() => setTypeDraft(filters.processTypeCode), [filters.processTypeCode]);
  const isChanged = hasChangedFilters(
    DEFAULT_FILTERS,
    { ...filters, q: draft, processTypeCode: typeDraft },
    filters,
  );

  return (
    <div className="filter-bar routing-process-filter">
      <div className="field-cell">
        <label className="field-label" htmlFor={typeId}>
          {t.fields.processType}
        </label>
        <Select
          id={typeId}
          options={[{ value: '', label: t.filters.all }, ...typeOptions]}
          value={typeDraft}
          onChange={(value) => setTypeDraft(value ?? '')}
        />
      </div>
      <div className="field-cell search-select-cell">
        <label className="field-label" htmlFor={searchId}>
          {t.filters.processSearchLabel}
        </label>
        <PagedSelect
          id={searchId}
          queryKey={[
            'routing-processes',
            'process-select',
            filters.activeState,
            filters.processTypeCode,
            plantId,
          ]}
          fetchPage={async (q, page) => {
            const data = await runRequest(() =>
              client.GET('/mdm/processes', {
                params: {
                  query: {
                    ...(q === '' ? {} : { q }),
                    ...processListScope(filters.activeState),
                    ...(filters.processTypeCode === ''
                      ? {}
                      : { processTypeCode: filters.processTypeCode }),
                    ...plantIdQuery(plantId),
                    page,
                    size: PROCESS_SEARCH_PAGE_SIZE,
                  },
                },
              }),
            );
            return {
              options: data.items.map((process) => ({
                value: process.processCode,
                label: `${process.processCode} · ${process.processName}`,
              })),
              total: data.page.total,
            };
          }}
          selectedOption={draft === '' ? null : { value: draft, label: draft }}
          leadingOptions={[{ value: '', label: t.filters.all }]}
          value={draft}
          placeholder={t.filters.all}
          onChange={setDraft}
        />
      </div>
      <div className="filter-actions field-cell-unlabeled">
        <Button
          onClick={() => onApplyFilters({ ...filters, q: draft, processTypeCode: typeDraft })}
        >
          {messages.common.search}
        </Button>
        {isChanged && (
          <Button
            variant="outlined"
            onClick={() => {
              setDraft(DEFAULT_FILTERS.q);
              setTypeDraft(DEFAULT_FILTERS.processTypeCode);
              onApplyFilters(DEFAULT_FILTERS);
            }}
          >
            {messages.common.reset}
          </Button>
        )}
      </div>
    </div>
  );
};

interface ProcessListPaneProps {
  processes: Process[];
  columns: Column<Process>[];
  filters: ProcessFilters;
  isLoading: boolean;
  loadError: ReactNode;
  head?: ReactNode;
  pageMeta: PageNavMeta;
  onChangePage: (page: number) => void;
  onChangePageSize: (size: TabPageSize) => void;
}

const ProcessListPane = ({
  processes,
  columns,
  filters,
  isLoading,
  loadError,
  pageMeta,
  onChangePage,
  onChangePageSize,
  head,
}: ProcessListPaneProps) => {
  let listSlot: ReactNode;
  if (loadError !== null && loadError !== undefined) listSlot = loadError;
  else if (isLoading) {
    listSlot = (
      <div role="status" aria-label={t.loading.processes}>
        <SkeletonText lines={5} />
      </div>
    );
  } else if (processes.length === 0) {
    const isFiltered =
      filters.q !== '' || filters.processTypeCode !== '' || filters.activeState !== '';
    listSlot = (
      <div className="routing-detail-empty">
        <EmptyState
          size="sm"
          live
          icon={<PaneEmptyIcon name="layers" />}
          title={isFiltered ? t.empty.processNoMatchTitle : t.empty.processNoneTitle}
          description={
            isFiltered ? t.empty.processNoMatchDescription : t.empty.processNoneDescription
          }
        />
      </div>
    );
  } else {
    listSlot = (
      <ListTable
        label={t.panes.processList}
        storageKey="omf-mes:routing:process-columns"
        className="routing-process-list"
        fitContent
        columns={columns}
        rows={processes}
        getRowId={(process) => String(process.processId)}
      />
    );
  }

  return (
    <section
      className="pane inspection-standard-list-pane routing-process-list-pane"
      aria-label={t.panes.processList}
    >
      {head}
      {listSlot}

      {(loadError === null || loadError === undefined) && !isLoading && (
        <PageNav
          meta={pageMeta}
          buttonSize="md"
          sizes={TAB_PAGE_SIZES}
          onChangePage={onChangePage}
          onChangeSize={onChangePageSize}
        />
      )}
    </section>
  );
};

interface ProcessEditDialogProps {
  values: ProcessFormValues;
  codeLockReason: string | null;
  fieldErrors: Partial<Record<keyof ProcessFormValues, string>>;
  typeOptions: { value: string; label: string }[];
  typeOptionsError: boolean;
  isDirty: boolean;
  isSaving: boolean;
  writeError: ApiError | null;
  onChange: (patch: Partial<ProcessFormValues>) => void;
  onSave: () => void;
  onCancel: () => void;
  onReload: () => void;
}

const ProcessEditDialog = ({
  values,
  codeLockReason,
  fieldErrors,
  typeOptions,
  typeOptionsError,
  isDirty,
  isSaving,
  writeError,
  onChange,
  onSave,
  onCancel,
  onReload,
}: ProcessEditDialogProps) => {
  const typeId = useId();
  const codeId = useId();
  const nameId = useId();
  const nameViId = useId();
  const codeLockNoteId = useId();
  const typeErrorId = `${typeId}-error`;

  return (
    <Dialog
      className="dialog-icon-edit"
      open
      size="sm"
      closeOnBackdropClick={false}
      showCloseButton={false}
      title={t.actions.editProcessTitle}
      onClose={onCancel}
      footer={
        <>
          <Button variant="outlined" onClick={onCancel}>
            {messages.common.cancel}
          </Button>
          <Button disabled={!isDirty || isSaving} loading={isSaving} onClick={onSave}>
            {messages.common.save}
          </Button>
        </>
      }
    >
      {typeOptionsError && (
        <div className="banner-slot">
          <AlertBanner variant="warning">{t.optionsLoadFailed}</AlertBanner>
        </div>
      )}
      <SaveErrorBanner error={writeError} onReload={onReload} />
      <div className="form-grid routing-process-create-form">
        <div className="field-cell">
          <CodeLockLabel reason={codeLockReason} reasonId={codeLockNoteId}>
            <FieldLabel htmlFor={codeId} label={t.fields.processCode} required />
          </CodeLockLabel>
          <TextField
            id={codeId}
            value={values.processCode}
            onChange={(event) => onChange({ processCode: event.target.value })}
            disabled={codeLockReason !== null}
            error={fieldErrors.processCode}
            aria-required
            containerClassName={
              values.processCode.trim() === '' ? 'routing-required-empty' : undefined
            }
            {...(codeLockReason === null
              ? {}
              : {
                  'aria-describedby': codeLockNoteId,
                  trailingIcon: <LockedFieldIcon reason={codeLockReason} />,
                })}
          />
        </div>
        <div className="field-cell">
          <FieldLabel htmlFor={nameId} label={t.fields.processName} required />
          <TextField
            id={nameId}
            value={values.processName}
            onChange={(event) => onChange({ processName: event.target.value })}
            error={fieldErrors.processName}
            aria-required
            containerClassName={
              values.processName.trim() === '' ? 'routing-required-empty' : undefined
            }
          />
        </div>
        <div className="field-cell">
          <FieldLabel htmlFor={nameViId} label={t.fields.processNameVi} />
          <TextField
            id={nameViId}
            lang="vi"
            maxLength={NAME_VI_MAX}
            value={values.nameVi}
            onChange={(event) => onChange({ nameVi: event.target.value })}
            error={fieldErrors.nameVi}
          />
        </div>
        <div className="field-cell">
          <FieldLabel htmlFor={typeId} label={t.fields.processType} required />
          <Select
            id={typeId}
            value={values.processTypeCode}
            options={typeOptions}
            onChange={(value) => onChange({ processTypeCode: value })}
            invalid={fieldErrors.processTypeCode !== undefined || values.processTypeCode === ''}
            aria-required
            aria-describedby={fieldErrors.processTypeCode === undefined ? undefined : typeErrorId}
          />
          {fieldErrors.processTypeCode !== undefined && (
            <span id={typeErrorId} className="field-error">
              {fieldErrors.processTypeCode}
            </span>
          )}
        </div>
        <div className="field-cell routing-process-gate">
          <Checkbox
            checked={values.materialReadyRequired}
            onChange={(event) => onChange({ materialReadyRequired: event.target.checked })}
          >
            {t.fields.materialReadyRequired}
          </Checkbox>
          <p className="field-note">{t.dialog.materialReadyHelp}</p>
        </div>
      </div>
    </Dialog>
  );
};

interface ProcessCreateDialogProps {
  plantId: number;
  typeOptions: { value: string; label: string }[];
  onClose: () => void;
  onCreated: (saved: Process) => void;
}

const ProcessCreateDialog = ({
  plantId,
  typeOptions,
  onClose,
  onCreated,
}: ProcessCreateDialogProps) => {
  const { client } = useApiClient();
  const codeId = useId();
  const nameId = useId();
  const nameViId = useId();
  const typeId = useId();
  const [values, setValues] = useState<ProcessFormValues>(emptyProcessFormValues);
  const [localErrors, setLocalErrors] = useState<Partial<Record<keyof ProcessFormValues, string>>>(
    {},
  );
  const isDirty = !isSameProcessValues(values, emptyProcessFormValues());

  const write = useMasterWrite<ProcessFormValues, Process>({
    request: (nextValues, headers) =>
      client.POST('/mdm/processes', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body: toProcessCreate(nextValues, plantId),
      }),
    etagPath: null,
    invalidateKeys: [processKeys.all],
    knownFields: PROCESS_FORM_FIELDS,
    onSuccess: onCreated,
  });
  const errors = { ...write.fieldErrors, ...localErrors };

  const change = (patch: Partial<ProcessFormValues>) => {
    setValues((current) => ({ ...current, ...patch }));
    for (const field of Object.keys(patch) as (keyof ProcessFormValues)[]) {
      write.clearFieldError(field);
      setLocalErrors((current) => {
        if (!(field in current)) return current;
        const next = { ...current };
        delete next[field];
        return next;
      });
    }
  };

  const save = () => {
    const found = validateProcess(values);
    setLocalErrors(found);
    if (Object.keys(found).length === 0) write.write(values);
  };

  return (
    <>
      <LeaveGuard when={isDirty} />
      <Dialog
        className="dialog-icon-add"
        open
        size="sm"
        closeOnBackdropClick={false}
        showCloseButton={false}
        title={t.actions.addProcess}
        onClose={onClose}
        footer={
          <>
            <Button variant="outlined" onClick={onClose}>
              {messages.common.cancel}
            </Button>
            <Button disabled={write.isSaving} loading={write.isSaving} onClick={save}>
              {messages.common.save}
            </Button>
          </>
        }
      >
        <SaveErrorBanner error={write.error} />
        <div className="form-grid routing-process-create-form">
          <div className="field-cell">
            <FieldLabel htmlFor={codeId} label={t.fields.processCode} required />
            <TextField
              id={codeId}
              placeholder={t.dialog.processCodePlaceholder}
              value={values.processCode}
              onChange={(event) => change({ processCode: event.target.value })}
              error={errors.processCode}
              aria-required
              containerClassName={
                values.processCode.trim() === '' ? 'routing-required-empty' : undefined
              }
            />
          </div>
          <div className="field-cell">
            <FieldLabel htmlFor={nameId} label={t.fields.processName} required />
            <TextField
              id={nameId}
              placeholder={t.dialog.operationNamePlaceholder}
              value={values.processName}
              onChange={(event) => change({ processName: event.target.value })}
              error={errors.processName}
              aria-required
              containerClassName={
                values.processName.trim() === '' ? 'routing-required-empty' : undefined
              }
            />
          </div>
          <div className="field-cell">
            <FieldLabel htmlFor={nameViId} label={t.fields.processNameVi} />
            <TextField
              id={nameViId}
              lang="vi"
              maxLength={NAME_VI_MAX}
              placeholder={t.dialog.processNameViPlaceholder}
              value={values.nameVi}
              onChange={(event) => change({ nameVi: event.target.value })}
              error={errors.nameVi}
            />
          </div>
          <div className="field-cell">
            <FieldLabel htmlFor={typeId} label={t.fields.processType} required />
            <Select
              id={typeId}
              placeholder={t.dialog.processTypePlaceholder}
              value={values.processTypeCode}
              options={typeOptions}
              onChange={(value) => change({ processTypeCode: value ?? '' })}
              invalid={errors.processTypeCode !== undefined || values.processTypeCode === ''}
              aria-required
              aria-describedby={
                errors.processTypeCode === undefined ? undefined : `${typeId}-error`
              }
            />
            {errors.processTypeCode !== undefined && (
              <span id={`${typeId}-error`} className="field-error">
                {errors.processTypeCode}
              </span>
            )}
          </div>
          <div className="field-cell routing-process-gate">
            <Checkbox
              checked={values.materialReadyRequired}
              onChange={(event) => change({ materialReadyRequired: event.target.checked })}
            >
              {t.fields.materialReadyRequired}
            </Checkbox>
            <p className="field-note">{t.dialog.materialReadyHelp}</p>
          </div>
        </div>
      </Dialog>
    </>
  );
};

interface ProcessActivationDialogProps {
  intent: ActivationIntent | null;
  referenceCount: number | null;
  isReferenceCountCapped: boolean;
  routingUsage: ProcessRoutingUsage | null;
  process: { processCode: string; processName: string } | null;
  isSaving: boolean;
  banner: ReactNode;
  onClose: () => void;
  onConfirm: () => void;
}

const ProcessActivationDialog = ({
  intent,
  referenceCount,
  isReferenceCountCapped,
  routingUsage,
  process,
  isSaving,
  banner,
  onClose,
  onConfirm,
}: ProcessActivationDialogProps) => {
  const isDeactivate = intent === 'deactivate';
  const routingCount = routingUsage?.routingCount ?? 0;
  const warnRoutings = isDeactivate && routingCount > 0;

  return (
    <Dialog
      className={isDeactivate ? 'dialog-icon-block' : 'dialog-icon-restart'}
      open={intent !== null}
      onClose={onClose}
      size="md"
      closeOnBackdropClick={false}
      showCloseButton={false}
      title={isDeactivate ? t.dialog.deactivateProcessTitle : t.dialog.activateProcessTitle}
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            {messages.common.cancel}
          </Button>
          <Button loading={isSaving} disabled={isSaving} onClick={onConfirm}>
            {warnRoutings
              ? t.dialog.deactivateProcessContinue
              : isDeactivate
                ? messages.common.deactivate
                : t.actions.activateProcess}
          </Button>
        </>
      }
    >
      {banner}
      <div className="users-roles-worker-dialog">
        {process !== null && (
          <div className="users-roles-worker-block">
            <span className="users-roles-worker-block-caption">
              {isDeactivate ? t.dialog.deactivateProcessCaption : t.dialog.activateProcessCaption}
            </span>
            <strong>{process.processName}</strong>
            <span>{process.processCode}</span>
          </div>
        )}
        {warnRoutings ? (
          <>
            <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="warning">
              <Icon name="warning" size={16} aria-hidden />
              {t.dialog.deactivateProcessRoutingWarning(routingCount)}
            </p>
            <ul className="routing-process-usage">
              {(routingUsage?.examples ?? []).map((example) => (
                <li key={example.routingId}>
                  {t.dialog.deactivateProcessRoutingExample(
                    example.routingCode,
                    example.routingVersion,
                    example.itemCode,
                    resolveRoutingStatus(example.statusCode).label,
                  )}
                </li>
              ))}
              {routingCount > (routingUsage?.examples.length ?? 0) && (
                <li>
                  {t.dialog.deactivateProcessRoutingMore(
                    routingCount - (routingUsage?.examples.length ?? 0),
                  )}
                </li>
              )}
            </ul>
            <p>{t.dialog.deactivateProcessContinueQuestion}</p>
          </>
        ) : (
          <p>
            {isDeactivate ? t.dialog.deactivateProcessQuestion : t.dialog.activateProcessQuestion}
          </p>
        )}
        {warnRoutings ? null : isDeactivate ? (
          <>
            <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="warning">
              <Icon name="warning" size={16} aria-hidden />
              {t.dialog.deactivateProcessDescription}
            </p>
            <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="info">
              <Icon name="info" size={16} aria-hidden />
              {t.dialog.deactivateProcessImpact(referenceCount, isReferenceCountCapped)}
            </p>
          </>
        ) : (
          <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="info">
            <Icon name="info" size={16} aria-hidden />
            {t.dialog.activateProcessDescription}
          </p>
        )}
      </div>
    </Dialog>
  );
};
