import { EmptyState, Icon, SkeletonText, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';

import { useApiClient } from '../../patterns/api-context';
import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import { SaveErrorBanner, useMasterWrite } from '../../patterns/master';
import { toApiError } from '../../patterns/request';
import { DiscardDialog, LeaveGuard } from '../routing/leave-guard';
import { ActivationDialog, type ActivationIntent } from './activation-dialog';
import { approverNote, useApproverLookup, type ApproverOption } from './approver-options';
import { PLACEHOLDER_APPROVAL_TYPE_CODES, toApprovalTypeOptions } from './code-options';
import { DiscardConfirmDialog } from './discard-confirm-dialog';
import { judgeDuplicate, takenApprovalTypeCodes, type DuplicateProbe } from './duplicate-check';
import {
  DEFAULT_FILTERS,
  isCreating as readIsCreating,
  readFilters,
  readPage,
  readSelectedRouteId,
  readSize,
  type ListPageSize,
  toCreateSearchParams,
  toSearchParams,
  toSelectionSearchParams,
  withoutSelection,
} from './filters';
import { LoadErrorBanner } from './load-error-banner';
import {
  describeBusinessUnit,
  lookupNote,
  toBusinessUnit,
  toBusinessUnitOptions,
  useBusinessUnitLookup,
} from './lookups';
import { toPageView } from './pagination';
import {
  routeDetailPath,
  routeKeys,
  useActiveRoutesForCreate,
  useDuplicateProbe,
  useRouteDetail,
  useRouteList,
  useRouteSteps,
  type StepListResponse,
} from './queries';
import { RouteFilterBar } from './route-filter-bar';
import { RouteFormPane } from './route-form-pane';
import { RouteListPane } from './route-list-pane';
import {
  emptyRouteFormValues,
  isSameRouteValues,
  routeToFormValues,
  toBusinessUnitId,
  toRouteCreate,
  toRouteUpdate,
} from './route-request';
import {
  ROUTE_FORM_FIELDS,
  activateBlockedReason,
  saveBlockedReason,
  validateRouteForm,
} from './route-validation';
import {
  createStepDraft,
  isSameStepDrafts,
  moveStepDraft,
  removeStepDraft,
  stepRemoveBlockedReason,
  stepSaveBlockedReason,
  toStepDrafts,
  toStepsReplaceBody,
  type StepDraft,
} from './step-draft';
import { StepPane } from './step-pane';
import {
  toRouteView,
  type ApprovalRoute,
  type ApprovalRouteStepsReplace,
  type RouteFilters,
  type RouteFormValues,
} from './types';
import './layout.css';
import { ListAddButton } from '../../patterns/po-board';

const t = messages.approvalRoute;
const leave = messages.common.unsavedLeave;

const EMPTY_ROUTES: ApprovalRoute[] = [];

type DialogKind = ActivationIntent | 'discard';

interface FormDraft {
  key: string;
  baseline: RouteFormValues;
  values: RouteFormValues;
}

interface StepDraftState {
  key: string;
  baseline: StepDraft[];
  values: StepDraft[];
}

export const ApprovalRouteScreen = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();
  const { client } = useApiClient();

  const filters = useMemo(() => readFilters(searchParams), [searchParams]);
  const page = readPage(searchParams);
  const size = readSize(searchParams);
  const selectedRouteId = readSelectedRouteId(searchParams);
  const isCreating = readIsCreating(searchParams);

  const list = useRouteList(filters, page, size);
  const detail = useRouteDetail(selectedRouteId);
  const steps = useRouteSteps(selectedRouteId);
  const businessUnits = useBusinessUnitLookup();
  const approvers = useApproverLookup(selectedRouteId !== null);

  const listContextKey = toSearchParams(filters, page, size).toString();
  const [missingContextKey, setMissingContextKey] = useState<string | null>(null);

  const detailError = detail.isError ? toApiError(detail.error) : null;
  const isRouteNotFound =
    detailError !== null && detailError.kind === 'http' && detailError.status === 404;

  useEffect(() => {
    if (!isRouteNotFound) return;

    setMissingContextKey(listContextKey);
    setSearchParams((prev) => withoutSelection(prev), { replace: true });
  }, [isRouteNotFound, listContextKey, setSearchParams]);

  const isRouteMissing =
    selectedRouteId === null && missingContextKey !== null && missingContextKey === listContextKey;

  const routes = useMemo(() => (list.data?.items ?? []).map(toRouteView), [list.data]);

  const pageView = toPageView(list.data?.page ?? { page, size: 0, total: 0 }, routes.length);

  const businessUnitLabelOf = (businessUnitId: number | null): string =>
    describeBusinessUnit(toBusinessUnit(businessUnits, businessUnitId));

  const route = detail.data === undefined ? null : toRouteView(detail.data);

  const editTargetKey: string | null = isCreating
    ? 'new'
    : selectedRouteId === null
      ? null
      : String(selectedRouteId);

  const stepTargetKey: string | null = selectedRouteId === null ? null : String(selectedRouteId);

  const [editDraft, setEditDraft] = useState<FormDraft | null>(null);
  const [createDraft, setCreateDraft] = useState<FormDraft | null>(null);
  const [stepDraft, setStepDraft] = useState<StepDraftState | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [dialog, setDialog] = useState<DialogKind | null>(null);

  if (stepTargetKey === null) {
    if (editDraft !== null) setEditDraft(null);
  } else if (editDraft !== null && editDraft.key !== stepTargetKey) {
    setEditDraft(null);
  } else if (editDraft === null && route !== null) {
    const seeded = routeToFormValues(route);

    setEditDraft({ key: stepTargetKey, baseline: seeded, values: seeded });
  }

  if (!isCreating) {
    if (createDraft !== null) setCreateDraft(null);
  } else if (createDraft === null) {
    const seeded = emptyRouteFormValues();

    setCreateDraft({ key: 'new', baseline: seeded, values: seeded });
  }

  const draft = isCreating ? createDraft : editDraft;
  const setDraft = isCreating ? setCreateDraft : setEditDraft;

  const isDirty = draft !== null && !isSameRouteValues(draft.values, draft.baseline);
  const isEditDirty =
    editDraft !== null && !isSameRouteValues(editDraft.values, editDraft.baseline);
  const isCreateDirty =
    createDraft !== null && !isSameRouteValues(createDraft.values, createDraft.baseline);

  if (stepTargetKey === null) {
    if (stepDraft !== null) setStepDraft(null);
  } else if (stepDraft !== null && stepDraft.key !== stepTargetKey) {
    setStepDraft(null);
  } else if (stepDraft === null && steps.data !== undefined) {
    const seeded = toStepDrafts(steps.data.items);

    setStepDraft({ key: stepTargetKey, baseline: seeded, values: seeded });
  }

  const isStepDirty = stepDraft !== null && !isSameStepDrafts(stepDraft.values, stepDraft.baseline);

  const approvalTypeOptions = toApprovalTypeOptions(PLACEHOLDER_APPROVAL_TYPE_CODES);

  const probeTypeCode = isCreating
    ? (draft?.values.approvalTypeCode.trim() ?? '')
    : (route?.approvalTypeCode ?? '');
  const needsDuplicateCheck = isCreating || isDirty || (route !== null && !route.isActive);
  const duplicateProbe = useDuplicateProbe(probeTypeCode, needsDuplicateCheck);

  const probeState: DuplicateProbe = {
    items: duplicateProbe.data?.items ?? EMPTY_ROUTES,
    total: duplicateProbe.data?.page.total ?? 0,
    isLoading: duplicateProbe.isPending,
    isError: duplicateProbe.isError,
  };

  const activeForCreate = useActiveRoutesForCreate(isCreating);
  const activeForCreateState: DuplicateProbe = {
    items: activeForCreate.data?.items ?? EMPTY_ROUTES,
    total: activeForCreate.data?.page.total ?? 0,
    isLoading: activeForCreate.isPending,
    isError: activeForCreate.isError,
  };
  const takenTypesFor = (businessUnitId: string): ReadonlySet<string> =>
    takenApprovalTypeCodes(activeForCreateState, toBusinessUnitId(businessUnitId));

  const saveDuplicate = judgeDuplicate(probeState, {
    businessUnitId: toBusinessUnitId(draft?.values.businessUnitId ?? ''),
    selfRouteId: selectedRouteId,
  });

  const activateDuplicate = judgeDuplicate(probeState, {
    businessUnitId: route?.businessUnitId ?? null,
    selfRouteId: selectedRouteId,
  });

  const applySearchParams = (next: URLSearchParams): void => {
    setMissingContextKey(null);

    if (next.toString() === searchParams.toString()) return;

    setSearchParams(next);
  };

  const handleReload = (): void => {
    void list.refetch();
    businessUnits.refetch();

    if (selectedRouteId !== null) {
      void detail.refetch();
      void steps.refetch();
      approvers.refetch();
    }
  };

  const reloadDetail = (): void => {
    void detail.refetch();
  };

  const editTargetKeyRef = useRef(editTargetKey);
  editTargetKeyRef.current = editTargetKey;

  const isSameTarget = (sentTargetKey: string | null): boolean =>
    editTargetKeyRef.current === sentTargetKey;

  const [writeTargetKey, setWriteTargetKey] = useState<string | null>(null);

  const isWriteResultMine = writeTargetKey === editTargetKey;

  const createWrite = useMasterWrite<RouteFormValues, ApprovalRoute>({
    request: (values, headers) =>
      client.POST('/app/approval-routes', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body: toRouteCreate(values),
      }),
    etagPath: null,
    invalidateKeys: [routeKeys.all],
    knownFields: ROUTE_FORM_FIELDS,
    onSuccess: (saved) => {
      setFieldErrors({});
      applySearchParams(toSelectionSearchParams(filters, page, saved.approvalRouteId, size));
      toast.show({ variant: 'success', description: messages.common.created });
    },
  });

  const updateWrite = useMasterWrite<RouteFormValues, ApprovalRoute>({
    request: (values, headers) =>
      client.PUT('/app/approval-routes/{approvalRouteId}', {
        params: {
          path: { approvalRouteId: selectedRouteId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
        body: toRouteUpdate(values),
      }),
    etagPath: selectedRouteId === null ? null : routeDetailPath(selectedRouteId),
    invalidateKeys: [routeKeys.all],
    knownFields: ROUTE_FORM_FIELDS,
    onSuccess: (saved) => {
      toast.show({ variant: 'success', description: messages.common.saved });

      if (!isSameTarget(editTargetKey)) return;

      setFieldErrors({});
      const next = routeToFormValues(toRouteView(saved));

      setEditDraft((prev) => (prev === null ? prev : { ...prev, baseline: next, values: next }));
    },
  });

  const activationWrite = useMasterWrite<ActivationIntent, ApprovalRoute>({
    request: (intent, headers) => {
      const params = {
        path: { approvalRouteId: selectedRouteId ?? 0 },
        header: {
          'Idempotency-Key': headers['Idempotency-Key'],
          'If-Match': headers['If-Match'] ?? '',
        },
      };

      return intent === 'deactivate'
        ? client.POST('/app/approval-routes/{approvalRouteId}:deactivate', { params })
        : client.POST('/app/approval-routes/{approvalRouteId}:activate', { params });
    },
    etagPath: selectedRouteId === null ? null : routeDetailPath(selectedRouteId),
    invalidateKeys: [routeKeys.all],
    knownFields: [],
    onSuccess: () => {
      toast.show({ variant: 'success', description: messages.common.saved });

      if (!isSameTarget(editTargetKey)) return;

      setDialog(null);
    },
  });

  const stepsWrite = useMasterWrite<ApprovalRouteStepsReplace, StepListResponse>({
    request: (body, headers) =>
      client.PUT('/app/approval-routes/{approvalRouteId}/steps', {
        params: {
          path: { approvalRouteId: selectedRouteId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
        body,
      }),
    etagPath: selectedRouteId === null ? null : routeDetailPath(selectedRouteId),
    invalidateKeys: [routeKeys.all],
    knownFields: [],
    onSuccess: (saved) => {
      toast.show({ variant: 'success', description: messages.common.saved });

      if (!isSameTarget(editTargetKey)) return;

      const next = toStepDrafts(saved.items);

      setStepDraft((prev) => (prev === null ? prev : { ...prev, baseline: next, values: next }));
    },
  });

  const isLocked =
    createWrite.isSaving || updateWrite.isSaving || activationWrite.isSaving || stepsWrite.isSaving;

  const activeWrite = isCreating ? createWrite : updateWrite;

  const resetIfIdle = (write: { isSaving: boolean; reset: () => void }): void => {
    if (write.isSaving) return;

    write.reset();
  };

  const applyUserNavigation = (next: URLSearchParams): void => {
    if (isLocked) return;

    applySearchParams(next);
  };

  const [pendingSwitch, setPendingSwitch] = useState<URLSearchParams | null>(null);

  const confirmUserNavigation = (next: URLSearchParams): void => {
    if (!isLocked && (isEditDirty || isStepDirty)) {
      setPendingSwitch(next);
      return;
    }
    applyUserNavigation(next);
  };

  const handleSearch = (next: RouteFilters): void => {
    const nextParams = toSearchParams(next, 1, size);

    if (
      nextParams.toString() === searchParams.toString() &&
      !isLocked &&
      !isEditDirty &&
      !isStepDirty
    ) {
      setMissingContextKey(null);
      handleReload();
      return;
    }

    confirmUserNavigation(nextParams);
  };

  const handleChangePage = (nextPage: number): void => {
    confirmUserNavigation(toSearchParams(filters, nextPage, size));
  };

  const handleChangePageSize = (nextSize: ListPageSize): void => {
    confirmUserNavigation(toSearchParams(filters, 1, nextSize));
  };

  const handleSelect = (approvalRouteId: number): void => {
    confirmUserNavigation(
      toSelectionSearchParams(
        filters,
        page,
        approvalRouteId === selectedRouteId ? null : approvalRouteId,
        size,
      ),
    );
  };

  const handleCreate = (): void => {
    applyUserNavigation(toCreateSearchParams(filters, page, selectedRouteId, size));
  };

  const closeCreateForm = (): void => {
    applyUserNavigation(toSelectionSearchParams(filters, page, selectedRouteId, size));
  };

  const resetEditing = (): void => {
    resetIfIdle(createWrite);
    resetIfIdle(updateWrite);
    resetIfIdle(activationWrite);
    resetIfIdle(stepsWrite);
    setFieldErrors({});
    setDialog(null);
  };

  const resetEditingRef = useRef(resetEditing);
  resetEditingRef.current = resetEditing;

  useEffect(() => {
    resetEditingRef.current();
  }, [editTargetKey]);

  const changeValues = (requested: Partial<RouteFormValues>): void => {
    const patch =
      isCreating &&
      requested.businessUnitId !== undefined &&
      draft !== null &&
      takenTypesFor(requested.businessUnitId).has(draft.values.approvalTypeCode)
        ? { ...requested, approvalTypeCode: '' }
        : requested;

    setDraft((prev) => (prev === null ? prev : { ...prev, values: { ...prev.values, ...patch } }));

    setFieldErrors((prev) => {
      const next = { ...prev };

      for (const key of Object.keys(patch)) delete next[key];

      return next;
    });

    for (const key of Object.keys(patch)) activeWrite.clearFieldError(key);
  };

  const saveDisabledReason =
    draft === null
      ? null
      : saveBlockedReason({
          mode: isCreating ? 'create' : 'edit',
          values: draft.values,
          approvalTypeOptionCount: approvalTypeOptions.length,
          isDirty,
          duplicate: saveDuplicate,
        });

  const handleSave = (): void => {
    if (draft === null || isLocked) return;

    const errors = validateRouteForm(draft.values, isCreating ? 'create' : 'edit');

    setFieldErrors(errors);

    if (Object.keys(errors).length > 0) return;

    setWriteTargetKey(editTargetKey);

    if (isCreating) {
      createWrite.write(draft.values);

      return;
    }

    if (selectedRouteId !== null) updateWrite.write(draft.values);
  };

  const handleCancel = (): void => {
    if (isLocked) return;

    if (isDirty) {
      setDialog('discard');

      return;
    }

    if (isCreating) closeCreateForm();
  };

  const handleDiscard = (): void => {
    setDialog(null);
    setFieldErrors({});
    resetIfIdle(activeWrite);

    if (isCreating) {
      closeCreateForm();

      return;
    }

    resetIfIdle(stepsWrite);
    setStepDraft((prev) => (prev === null ? prev : { ...prev, values: prev.baseline }));
    setEditDraft((prev) => (prev === null ? prev : { ...prev, values: prev.baseline }));
  };

  const stepSaveDisabledReason =
    stepDraft === null
      ? null
      : stepSaveBlockedReason({
          drafts: stepDraft.values,
          baseline: stepDraft.baseline,
          isRouteFormDirty: isEditDirty,
        });

  const changeStepDrafts = (next: StepDraft[]): void => {
    setStepDraft((prev) => (prev === null ? prev : { ...prev, values: next }));
  };

  const handleAddStep = (approver: ApproverOption): void => {
    if (stepDraft === null || isLocked) return;

    const created = createStepDraft(approver);

    if (created === null) return;

    changeStepDrafts([...stepDraft.values, created]);
    toast.show({ variant: 'success', description: t.notes.stepAdded });
  };

  const handleRemoveStep = (draftId: string): void => {
    if (stepDraft === null || isLocked) return;
    if (stepRemoveBlockedReason(stepDraft.values.length) !== null) return;

    changeStepDrafts(removeStepDraft(stepDraft.values, draftId));
  };

  const handleReorderStep = (from: number, to: number): void => {
    if (stepDraft === null || isLocked) return;

    changeStepDrafts(moveStepDraft(stepDraft.values, from, to));
  };

  const handleSaveSteps = (): void => {
    if (stepDraft === null || selectedRouteId === null || isLocked) return;
    if (stepSaveDisabledReason !== null) return;

    const body = toStepsReplaceBody(stepDraft.values);

    if (body === null) return;

    setWriteTargetKey(editTargetKey);
    stepsWrite.write(body);
  };

  const openActivationDialog = (intent: ActivationIntent): void => {
    resetIfIdle(activationWrite);
    setDialog(intent);
  };

  const handleConfirmActivation = (): void => {
    if (dialog !== 'deactivate' && dialog !== 'activate') return;

    if (selectedRouteId === null || route === null || isLocked) {
      setDialog(null);

      return;
    }

    if (dialog === 'deactivate' ? !route.isActive : route.isActive) {
      setDialog(null);

      return;
    }

    if (
      dialog === 'activate' &&
      activateBlockedReason({ stepCount: route.stepCount, duplicate: activateDuplicate }) !== null
    ) {
      setDialog(null);

      return;
    }

    setWriteTargetKey(editTargetKey);
    activationWrite.write(dialog);
  };

  const existingDuplicateRouteId =
    saveDuplicate.kind === 'blocked' ? saveDuplicate.existingRouteId : null;

  const writeFailureSlot = (
    write: ReturnType<typeof useMasterWrite<never, never>>,
    onReload?: () => void,
  ) => {
    const error = isWriteResultMine ? write.error : null;

    return (
      <>
        <SaveErrorBanner error={error} onReload={onReload} />
        {error?.kind === 'network' && <p className="field-note">{t.notes.networkUnconfirmed}</p>}
      </>
    );
  };

  const serverFieldErrors = isWriteResultMine ? activeWrite.fieldErrors : {};

  const backgroundFormPane = () => {
    if (editDraft === null || route === null) return null;

    const noop = (): void => undefined;
    const clear = { kind: 'clear' } as const;

    return (
      <RouteFormPane
        mode="edit"
        route={route}
        values={editDraft.values}
        onChange={noop}
        fieldErrors={{}}
        banner={null}
        approvalTypeOptions={approvalTypeOptions}
        businessUnitOptions={toBusinessUnitOptions(businessUnits.entries)}
        businessUnitNote={lookupNote(businessUnits)}
        duplicateUnknownNote={null}
        onOpenExisting={null}
        saveDisabledReason={saveBlockedReason({
          mode: 'edit',
          values: editDraft.values,
          approvalTypeOptionCount: approvalTypeOptions.length,
          isDirty: isEditDirty,
          duplicate: clear,
        })}
        activateDisabledReason={
          route.isActive
            ? null
            : activateBlockedReason({ stepCount: route.stepCount, duplicate: clear })
        }
        isDirty={isEditDirty}
        isLocked={isLocked}
        onSave={noop}
        onCancel={noop}
        onDeactivate={noop}
        onActivate={noop}
      />
    );
  };

  const formPane = (mode: 'create' | 'edit') => {
    if (mode === 'edit' && isCreating) return backgroundFormPane();
    if (draft === null) return null;

    return (
      <RouteFormPane
        mode={mode}
        route={mode === 'create' ? null : route}
        values={draft.values}
        onChange={changeValues}
        fieldErrors={{ ...serverFieldErrors, ...fieldErrors }}
        banner={
          mode === 'create'
            ? writeFailureSlot(createWrite)
            : writeFailureSlot(updateWrite, reloadDetail)
        }
        approvalTypeOptions={approvalTypeOptions}
        hiddenApprovalTypeCodes={
          mode === 'create' ? takenTypesFor(draft.values.businessUnitId) : undefined
        }
        businessUnitOptions={toBusinessUnitOptions(businessUnits.entries)}
        businessUnitNote={lookupNote(businessUnits)}
        duplicateUnknownNote={
          isCreating
            ?
              probeTypeCode !== '' &&
              saveDuplicate.kind === 'unknown' &&
              saveDuplicate.reason !== 'loading'
              ? t.notes.duplicateUnknownCreate
              : null
            : isDirty && saveDuplicate.kind === 'unknown'
              ? t.notes.duplicateUnknown
              : null
        }
        onOpenExisting={
          existingDuplicateRouteId === null
            ? null
            : () => {
                handleSelect(existingDuplicateRouteId);
              }
        }
        saveDisabledReason={saveDisabledReason}
        activateDisabledReason={
          route === null || route.isActive
            ? null
            : activateBlockedReason({ stepCount: route.stepCount, duplicate: activateDuplicate })
        }
        isDirty={isDirty}
        isLocked={isLocked}
        onSave={handleSave}
        onCancel={handleCancel}
        onDeactivate={() => {
          openActivationDialog('deactivate');
        }}
        onActivate={() => {
          openActivationDialog('activate');
        }}
      />
    );
  };

  const pickEmpty = (
    <section className="pane">
      <EmptyState
        size="sm"
        className="users-roles-pick-empty"
        icon={
          <span className="inspection-standard-empty-icon">
            <Icon name="account_tree" size={20} />
          </span>
        }
        title={t.empty.noSelectionTitle}
        description={t.empty.noSelectionDescription}
      />
    </section>
  );

  const detailSlot = () => (
    <>
      {routeDetailSlot()}
      {isCreating && formPane('create')}
    </>
  );

  const routeDetailSlot = () => {
    if (isRouteNotFound || isRouteMissing) {
      return (
        <section className="pane">
          <EmptyState
            size="sm"
            live
            title={t.empty.notFoundTitle}
            description={t.empty.notFoundDescription}
          />
        </section>
      );
    }

    if (selectedRouteId === null) return pickEmpty;

    if (detail.isError) {
      return (
        <section className="pane">
          <LoadErrorBanner error={detail.error} onRetry={reloadDetail} />
        </section>
      );
    }

    if (route === null || editDraft === null) {
      return (
        <section className="pane">
          <div role="status" aria-label={t.loading.detail}>
            <SkeletonText lines={5} />
          </div>
        </section>
      );
    }

    return (
      <>
        {formPane('edit')}
        <StepPane
          key={String(selectedRouteId)}
          drafts={stepDraft === null ? null : stepDraft.values}
          isLoading={steps.isPending}
          loadError={
            steps.isError ? (
              <LoadErrorBanner
                error={steps.error}
                onRetry={() => {
                  void steps.refetch();
                }}
              />
            ) : null
          }
          banner={writeFailureSlot(stepsWrite, reloadDetail)}
          approverOptions={approvers.options}
          approverNote={approverNote(approvers)}
          isLocked={isLocked}
          saveDisabledReason={stepSaveDisabledReason}
          onAdd={handleAddStep}
          onRemove={handleRemoveStep}
          onReorder={handleReorderStep}
          onSave={handleSaveSteps}
        />
      </>
    );
  };

  return (
    <>
      <ListDetailWorkspace
        storageKey="omf-mes:approval-route"
        filter={{
          label: messages.common.paneList.filter,
          content: (
            <RouteFilterBar
              appliedFilters={filters}
              approvalTypeOptions={approvalTypeOptions}
              businessUnitOptions={toBusinessUnitOptions(businessUnits.entries)}
              onSearch={handleSearch}
              onReset={() => {
                handleSearch(DEFAULT_FILTERS);
              }}
            />
          ),
        }}
        list={{
          label: t.panes.list,
          title: t.panes.list,
          count: list.data?.page.total,
          add: (
            <ListAddButton label={t.actions.addTarget} disabled={isLocked} onClick={handleCreate} />
          ),
          className: 'approval-route-list',
          content: (
            <RouteListPane
              routes={routes}
              isLoading={list.isPending}
              pageView={pageView}
              pageMeta={list.data?.page ?? null}
              onChangePage={handleChangePage}
              onChangePageSize={handleChangePageSize}
              selectedRouteId={selectedRouteId}
              onSelect={handleSelect}
              businessUnitLabel={businessUnitLabelOf}
              loadError={
                list.isError ? (
                  <LoadErrorBanner
                    error={list.error}
                    onRetry={() => {
                      void list.refetch();
                    }}
                  />
                ) : null
              }
            />
          ),
        }}
        detail={{
          label: t.panes.detail,
          content: detailSlot(),
          bare: true,
          className: 'approval-route-detail',
        }}
      />

      {(dialog === 'deactivate' || dialog === 'activate') && route !== null && (
        <ActivationDialog
          intent={dialog}
          approvalTypeCode={route.approvalTypeCode}
          inProgressCount={route.inProgressCount}
          stepCount={route.stepCount}
          isSaving={activationWrite.isSaving}
          banner={writeFailureSlot(activationWrite, reloadDetail)}
          onClose={() => {
            setDialog(null);
            resetIfIdle(activationWrite);
          }}
          onConfirm={handleConfirmActivation}
        />
      )}

      <LeaveGuard
        when={isEditDirty || isStepDirty || isCreateDirty}
        discardTitle={leave.title}
        discardBody={leave.body}
        stayLabel={leave.keep}
        leaveLabel={leave.confirm}
        showCloseButton={false}
        size="sm"
      />

      {pendingSwitch !== null && (
        <DiscardDialog
          title={leave.title}
          body={leave.body}
          stayLabel={leave.keep}
          leaveLabel={leave.confirm}
          showCloseButton={false}
          size="sm"
          onStay={() => setPendingSwitch(null)}
          onLeave={() => {
            setPendingSwitch(null);
            applyUserNavigation(pendingSwitch);
          }}
        />
      )}

      {dialog === 'discard' && (
        <DiscardConfirmDialog
          onConfirm={handleDiscard}
          onClose={() => {
            setDialog(null);
          }}
        />
      )}
    </>
  );
};
