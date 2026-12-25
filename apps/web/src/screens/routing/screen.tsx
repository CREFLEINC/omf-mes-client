import {
  AlertBanner,
  Button,
  Breadcrumb,
  Chip,
  EmptyState,
  PageHeader,
  SkeletonText,
  Tabs,
  useToast,
} from '@crefle/web-ui';
import { useQueryClient } from '@tanstack/react-query';
import type { ApiClient, components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';

import { useApiClient } from '../../patterns/api-context';
import { lookupDisplayLabel } from '../../patterns/lookup-display';
import { SaveErrorBanner, codeLockMessage, useMasterWrite } from '../../patterns/master';
import {
  useCurrentPlantFilter,
  useMasterDataPlant,
  useOnMasterDataPlantChange,
} from '../../patterns/master-data-plant';
import { usePageHub } from '../../patterns/page-hub';
import { PaneEmptyIcon } from '../../patterns/pane-empty-icon';
import { TAB_PAGE_SIZES } from '../../patterns/client-page';
import {
  PaneListHead,
  PaneSplitter,
  useFitToViewport,
  usePaneSplit,
} from '../../patterns/po-board';
import { PaneHeightSplitter, useSplitOrientation } from '../../patterns/split-orientation';
import { useSession } from '../../patterns/session';
import { toWebAccess } from '../../patterns/web-access';
import { LoadErrorBanner } from '../../patterns/load-error-banner';
import { DependencyDialog } from './dependency-dialog';
import { HeaderPane } from './header-pane';
import { ROUTING_HEADER_FORM_FIELDS, validateRoutingHeader } from './header-validation';
import { DEFAULT_ITEM_FILTERS, ItemFilterBar, ItemPane } from './item-pane';
import { DiscardDialog, LeaveGuard } from './leave-guard';
import {
  emptyHeaderFormValues,
  isSameHeaderValues,
  routingToFormValues,
  toRoutingCreate,
  toRoutingUpdate,
} from './mappers';
import { OperationFormDialog } from './operation-form-dialog';
import {
  createOperationDraft,
  isSameDrafts,
  moveDraft,
  removeDraft,
  toOperationDrafts,
  toOperationsPayload,
  upsertDraft,
} from './operation-order';
import { hasIncompleteDraft, validateOperationDraft } from './operation-validation';
import { OperationsPane } from './operations-pane';
import { ProcessMasterPane } from './process-master-pane';
import { ROUTING_ORIENTATION_KEY } from './split-layout';
import {
  itemKeys,
  type ListPaging,
  processSelectOptions,
  routingDetailPath,
  routingKeys,
  useItemList,
  useItemRevisionSummaries,
  useOperationDependencies,
  usePqcPlanForItem,
  useProcessOptions,
  useRoutingDetail,
  useRoutingList,
  useRoutingOperations,
  type RoutingOperationListResponse,
} from './queries';
import { RevisionActions, RevisionPane } from './revision-pane';
import { RoutingActions } from './routing-actions';
import { RevisionCompareDialog } from './revision-compare-dialog';
import { RevisionDetailDialog } from './revision-detail-dialog';
import { RevisionHistoryDialog } from './revision-history-dialog';
import { SetDefaultDialog } from './set-default-dialog';
import { resolveRoutingStatus } from './routing-status';
import { TransitionConfirmDialog, type RoutingTransitionKind } from './transition-confirm-dialog';
import type {
  ItemFilters,
  OperationDraft,
  Routing,
  RoutingHeaderFormValues,
  SelectOption,
} from './types';
import './layout.css';

type RoutingDetailResponse = components['schemas']['RoutingDetailResponse'];

interface HeaderFormState {
  source: RoutingDetailResponse;
  baseline: RoutingHeaderFormValues;
  values: RoutingHeaderFormValues;
}

interface OperationDraftState {
  source: RoutingOperationListResponse;
  baseline: OperationDraft[];
  drafts: OperationDraft[];
}

interface OperationDialogState {
  mode: 'create' | 'edit';
  values: OperationDraft;
}

const t = messages.routing;
const hubText = messages.common.inspectionHub;

const INSPECTION_STANDARD_PATH = '/master-data/inspection-standard';

const ALL_STATUS_PARAM = 'ALL';

const parseLatestStatus = (value: string | null): ItemFilters['latestStatus'] => {
  if (value === ALL_STATUS_PARAM) return '';
  return value === 'DRAFT' || value === 'CONFIRMED' || value === 'OBSOLETE'
    ? value
    : DEFAULT_ITEM_FILTERS.latestStatus;
};

const toStatusParam = (filters: ItemFilters): string | null => {
  if (filters.onlyWithoutRouting || filters.latestStatus === DEFAULT_ITEM_FILTERS.latestStatus) {
    return null;
  }
  return filters.latestStatus === '' ? ALL_STATUS_PARAM : filters.latestStatus;
};

const EDIT_TARGET_PARAMS = ['item', 'rev'] as const;

type TransitionPath =
  | '/planning/routings/{routingId}:confirm'
  | '/planning/routings/{routingId}:obsolete'
  | '/planning/routings/{routingId}:new-revision'
  | '/planning/routings/{routingId}:set-default';

interface RoutingTransitionOptions {
  client: ApiClient['client'];
  routingId: number | null;
  path: TransitionPath;
  onDone: (saved: Routing) => void;
}

const useRoutingTransition = ({ client, routingId, path, onDone }: RoutingTransitionOptions) =>
  useMasterWrite<void, Routing>({
    request: (_variables, headers) =>
      client.POST(path, {
        params: {
          path: { routingId: routingId ?? 0 },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
      }),
    etagPath: null,
    invalidateKeys: [routingKeys.all, itemKeys.all],
    knownFields: [],
    onSuccess: onDone,
  });

const RoutingWorkspace = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { session } = useSession();
  const toast = useToast();
  const { client } = useApiClient();
  const { splitRef, aboveRef } = useFitToViewport();
  const split = usePaneSplit('omf-mes:routing:split');
  const layout = useSplitOrientation(ROUTING_ORIENTATION_KEY);

  const filters = useMemo<ItemFilters>(
    () => ({
      q: searchParams.get('q') ?? '',
      onlyWithoutRouting: searchParams.get('noRouting') === '1',
      latestStatus:
        searchParams.get('noRouting') === '1' ? '' : parseLatestStatus(searchParams.get('status')),
      includeNoBom: searchParams.get('noBom') === '1',
    }),
    [searchParams],
  );

  const itemPaging = useMemo<ListPaging>(
    () => ({
      page: Math.max(1, Number(searchParams.get('page')) || 1),
      size: TAB_PAGE_SIZES.find((size) => String(size) === searchParams.get('size')) ?? 100,
    }),
    [searchParams],
  );

  const selectedItemId = Number(searchParams.get('item') ?? '') || null;
  const selectedRoutingId = Number(searchParams.get('rev') ?? '') || null;

  const plant = useMasterDataPlant();
  const itemList = useItemList(filters, itemPaging, plant.plantId, !plant.isChecking);
  const items = itemList.data?.items ?? [];
  const revisionSummaries = useItemRevisionSummaries(items.map((item) => item.itemId));

  const queryClient = useQueryClient();
  const revisionList = useRoutingList(selectedItemId);
  const revisions = revisionList.data?.items ?? [];

  const detail = useRoutingDetail(selectedRoutingId);
  const operationList = useRoutingOperations(selectedRoutingId);
  const dependencyList = useOperationDependencies(selectedRoutingId);
  const processOptions = useProcessOptions();
  const inCurrentPlant = useCurrentPlantFilter();

  const [formState, setFormState] = useState<HeaderFormState | null>(null);

  const formSource = detail.data ?? null;

  if (formSource !== null && formState?.source !== formSource) {
    const seeded = routingToFormValues(formSource.routing);
    setFormState({ source: formSource, baseline: seeded, values: seeded });
  }

  const isHeaderDirty =
    formState !== null && !isSameHeaderValues(formState.values, formState.baseline);

  const [localFieldErrors, setLocalFieldErrors] = useState<Record<string, string>>({});

  const operationsAfterHeaderRef = useRef<OperationDraft[] | null>(null);
  const operationsWriteRef = useRef<((drafts: OperationDraft[]) => void) | null>(null);

  const headerWrite = useMasterWrite<RoutingHeaderFormValues, Routing>({
    request: (values, headers) =>
      client.PUT('/planning/routings/{routingId}', {
        params: {
          path: { routingId: selectedRoutingId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
        body: toRoutingUpdate(values),
      }),
    etagPath: selectedRoutingId === null ? null : routingDetailPath(selectedRoutingId),
    invalidateKeys: [routingKeys.all],
    knownFields: ROUTING_HEADER_FORM_FIELDS,
    onSuccess: (saved) => {
      setLocalFieldErrors({});
      const next = routingToFormValues(saved);
      setFormState((prev) => (prev === null ? prev : { ...prev, baseline: next, values: next }));
      const pendingOperations = operationsAfterHeaderRef.current;
      operationsAfterHeaderRef.current = null;
      if (pendingOperations !== null) {
        operationsWriteRef.current?.(pendingOperations);
        return;
      }
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const changeHeaderValues = (patch: Partial<RoutingHeaderFormValues>) => {
    setFormState((prev) =>
      prev === null ? prev : { ...prev, values: { ...prev.values, ...patch } },
    );

    for (const field of Object.keys(patch)) {
      headerWrite.clearFieldError(field);
      setLocalFieldErrors((prev) => {
        if (!(field in prev)) return prev;
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleSaveHeader = () => {
    if (formState === null) return;

    const errors = validateRoutingHeader(formState.values);
    setLocalFieldErrors(errors);

    if (Object.keys(errors).length > 0) return;

    headerWrite.write(formState.values);
  };

  const handleReloadDetail = () => {
    headerWrite.reset();
    setLocalFieldErrors({});
    setFormState(null);
    void detail.refetch();
  };

  const resetHeaderEditing = () => {
    headerWrite.reset();
    setLocalFieldErrors({});
  };

  const updateParams = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(patch)) {
      if (value === null) {
        next.delete(key);
      } else {
        next.set(key, value);
      }
    }
    setSearchParams(next);
  };

  const handleApplyFilters = (next: ItemFilters) => {
    updateParams({
      q: next.q === '' ? null : next.q,
      noRouting: next.onlyWithoutRouting ? '1' : null,
      status: toStatusParam(next),
      noBom: next.includeNoBom ? '1' : null,
      page: null,
    });
  };

  const [pendingMove, setPendingMove] = useState<(() => void) | null>(null);
  const confirmedMoveRef = useRef(false);
  const guardMove = (move: () => void) => {
    if (hasUnsavedChanges) setPendingMove(() => move);
    else move();
  };
  const location = useLocation();
  useEffect(() => {
    confirmedMoveRef.current = false;
  }, [location.key]);

  const handleSelectItem = (itemId: number) => {
    const next = itemId === selectedItemId ? null : String(itemId);
    guardMove(() => {
      resetHeaderEditing();
      resetOperationEditing();
      resetTransition();
      updateParams({ item: next, rev: null });
    });
  };

  const selectedItem = items.find((item) => item.itemId === selectedItemId) ?? null;
  const itemLabel =
    selectedItem === null ? t.values.empty : `${selectedItem.itemCode} · ${selectedItem.itemName}`;

  const processLabelOf = (processId: string): string =>
    processSelectOptions(processOptions, processId).find((option) => option.value === processId)
      ?.label ?? lookupDisplayLabel(processOptions, processId);

  const processOptionsFor = (selectedProcessId: string): SelectOption[] =>
    processSelectOptions(processOptions, selectedProcessId, inCurrentPlant);

  const [draftState, setDraftState] = useState<OperationDraftState | null>(null);
  const [operationDialog, setOperationDialog] = useState<OperationDialogState | null>(null);
  const [operationDialogErrors, setOperationDialogErrors] = useState<Record<string, string>>({});
  const [isDependencyDialogOpen, setIsDependencyDialogOpen] = useState(false);
  const [detailTab, setDetailTab] = useState<'settings' | 'history' | null>(null);

  const operationSource = operationList.data ?? null;

  if (operationSource !== null && draftState?.source !== operationSource) {
    const seeded = toOperationDrafts(operationSource.items);
    setDraftState({ source: operationSource, baseline: seeded, drafts: seeded });
  }

  const operationDrafts = draftState?.drafts ?? [];
  const isOperationsDirty =
    draftState !== null && !isSameDrafts(draftState.drafts, draftState.baseline);

  const detailStatus =
    detail.data === undefined ? null : resolveRoutingStatus(detail.data.routing.statusCode);
  const isOperationsEditable = detailStatus?.isEditable === true;

  const operationsWrite = useMasterWrite<OperationDraft[], RoutingOperationListResponse>({
    request: (drafts, headers) =>
      client.PUT('/planning/routings/{routingId}/operations', {
        params: {
          path: { routingId: selectedRoutingId ?? 0 },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
        body: { operations: toOperationsPayload(selectedRoutingId ?? 0, drafts) },
      }),
    etagPath: null,
    invalidateKeys: [routingKeys.all],
    knownFields: [],
    onSuccess: (saved) => {
      const reseeded = toOperationDrafts(saved.items);
      setDraftState((prev) =>
        prev === null ? prev : { ...prev, baseline: reseeded, drafts: reseeded },
      );
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  operationsWriteRef.current = operationsWrite.write;

  const resetOperationEditing = () => {
    operationsWrite.reset();
    setOperationDialog(null);
    setOperationDialogErrors({});
    setDraftState(null);
    setIsDependencyDialogOpen(false);
  };

  const changeOperationDrafts = (next: (drafts: OperationDraft[]) => OperationDraft[]) => {
    setDraftState((prev) => (prev === null ? prev : { ...prev, drafts: next(prev.drafts) }));
  };

  const handleAddOperation = () => {
    setOperationDialogErrors({});
    setOperationDialog({ mode: 'create', values: createOperationDraft() });
  };

  const handleEditOperation = (draftId: string) => {
    const target = operationDrafts.find((draft) => draft.draftId === draftId);

    if (target === undefined) return;

    setOperationDialogErrors({});
    setOperationDialog({ mode: 'edit', values: target });
  };

  const handleSubmitOperationDialog = () => {
    if (operationDialog === null) return;

    const errors = validateOperationDraft(operationDialog.values);
    setOperationDialogErrors(errors);

    if (Object.keys(errors).length > 0) return;

    const committed = operationDialog.values;
    changeOperationDrafts((drafts) => upsertDraft(drafts, committed));
    setOperationDialog(null);
  };

  const handleSaveOperations = () => {
    if (draftState === null) return;

    operationsWrite.write(draftState.drafts);
  };

  const handleCancelAll = () => {
    operationsAfterHeaderRef.current = null;
    resetHeaderEditing();
    setFormState((prev) => (prev === null ? prev : { ...prev, values: prev.baseline }));
    operationsWrite.reset();
    setDraftState((prev) => (prev === null ? prev : { ...prev, drafts: prev.baseline }));
  };

  const handleSaveAll = () => {
    const pendingOperations = isOperationsDirty && draftState !== null ? draftState.drafts : null;

    if (isHeaderDirty && formState !== null) {
      const errors = validateRoutingHeader(formState.values);
      setLocalFieldErrors(errors);
      if (Object.keys(errors).length > 0) return;

      operationsWrite.reset();
      operationsAfterHeaderRef.current = pendingOperations;
      headerWrite.write(formState.values);
      return;
    }

    if (pendingOperations !== null) operationsWrite.write(pendingOperations);
  };

  const [transition, setTransition] = useState<RoutingTransitionKind | null>(null);

  const finishTransition = (done: string) => () => {
    setTransition(null);
    toast.show({ variant: 'success', description: done });
  };

  const confirmWrite = useRoutingTransition({
    client,
    routingId: selectedRoutingId,
    path: '/planning/routings/{routingId}:confirm',
    onDone: finishTransition(t.dialog.confirmDone),
  });

  const obsoleteWrite = useRoutingTransition({
    client,
    routingId: selectedRoutingId,
    path: '/planning/routings/{routingId}:obsolete',
    onDone: finishTransition(t.dialog.obsoleteDone),
  });

  const discardWrite = useMasterWrite<void, void>({
    request: (_variables, headers) =>
      client.DELETE('/planning/routings/{routingId}', {
        params: {
          path: { routingId: selectedRoutingId ?? 0 },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
      }),
    etagPath: null,
    invalidateKeys: [routingKeys.list(selectedItemId ?? 0), itemKeys.all],
    knownFields: [],
    onSuccess: () => {
      if (selectedItemId !== null && selectedRoutingId !== null) {
        const deletedId = selectedRoutingId;
        queryClient.setQueryData<typeof revisionList.data>(
          routingKeys.list(selectedItemId),
          (prev) =>
            prev === undefined
              ? prev
              : { ...prev, items: prev.items.filter((row) => row.routingId !== deletedId) },
        );
      }
      setTransition(null);
      resetHeaderEditing();
      resetOperationEditing();
      confirmedMoveRef.current = true;
      updateParams({ rev: null });
      toast.show({ variant: 'success', description: t.dialog.discardDone });
    },
  });

  const newRevisionSourceId = selectedRoutingId ?? revisions[0]?.routingId ?? null;

  const newRevisionWrite = useRoutingTransition({
    client,
    routingId: newRevisionSourceId,
    path: '/planning/routings/{routingId}:new-revision',
    onDone: (saved) => {
      confirmedMoveRef.current = true;
      updateParams({ rev: String(saved.routingId) });
      toast.show({ variant: 'success', description: messages.common.created });
    },
  });

  const isNewRevisionStateLocked = newRevisionWrite.error?.kind === 'stateLocked';
  const { refetch: refetchDetail } = detail;
  const { refetch: refetchRevisions } = revisionList;
  useEffect(() => {
    if (!isNewRevisionStateLocked) return;
    void refetchDetail();
    void refetchRevisions();
  }, [isNewRevisionStateLocked, refetchDetail, refetchRevisions]);

  const [isCompareOpen, setIsCompareOpen] = useState(false);
  const [detailRevision, setDetailRevision] = useState<Routing | null>(null);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);

  const [defaultTarget, setDefaultTarget] = useState<Routing | null>(null);
  const setDefaultWrite = useRoutingTransition({
    client,
    routingId: defaultTarget?.routingId ?? null,
    path: '/planning/routings/{routingId}:set-default',
    onDone: () => {
      setDefaultTarget(null);
      toast.show({ variant: 'success', description: t.values.setDefaultDone });
    },
  });

  const [createValues, setCreateValues] = useState<RoutingHeaderFormValues | null>(null);

  const autoRevisionId = useMemo(() => {
    if (selectedItemId === null || selectedRoutingId !== null || revisionList.data === undefined) {
      return null;
    }
    const byLatest = [...revisionList.data.items].sort(
      (a, b) => b.routingVersion - a.routingVersion,
    );
    const draft = byLatest.find((row) => {
      const status = resolveRoutingStatus(row.statusCode);
      return status.isRecognized && status.status === 'draft';
    });
    const confirmed = byLatest.find(
      (row) => resolveRoutingStatus(row.statusCode).status === 'confirmed',
    );
    return (draft ?? confirmed)?.routingId ?? null;
  }, [selectedItemId, selectedRoutingId, revisionList.data]);

  useEffect(() => {
    if (autoRevisionId === null || createValues !== null) return;
    const next = new URLSearchParams(searchParams);
    next.set('rev', String(autoRevisionId));
    setSearchParams(next, { replace: true });
  }, [autoRevisionId, createValues, searchParams, setSearchParams]);
  const hasUnsavedChanges =
    isHeaderDirty ||
    isOperationsDirty ||
    (createValues !== null && !isSameHeaderValues(createValues, emptyHeaderFormValues()));
  const [createFieldErrors, setCreateFieldErrors] = useState<Record<string, string>>({});

  useOnMasterDataPlantChange(plant, () => {
    if (!hasUnsavedChanges) updateParams({ item: null, rev: null, page: null });
  });
  useEffect(() => {
    setCreateValues(null);
    setCreateFieldErrors({});
  }, [selectedItemId, selectedRoutingId]);

  const createWrite = useMasterWrite<RoutingHeaderFormValues, Routing>({
    request: (values, headers) =>
      client.POST('/planning/routings', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body: toRoutingCreate(values, selectedItemId ?? 0),
      }),
    etagPath: null,
    invalidateKeys: [routingKeys.all, itemKeys.all],
    knownFields: ROUTING_HEADER_FORM_FIELDS,
    onSuccess: (saved) => {
      setCreateValues(null);
      setCreateFieldErrors({});
      confirmedMoveRef.current = true;
      updateParams({ rev: String(saved.routingId) });
      toast.show({ variant: 'success', description: messages.common.created });
    },
  });

  const handleSaveCreate = () => {
    if (createValues === null) return;

    const errors = validateRoutingHeader(createValues, 'create');
    setCreateFieldErrors(errors);

    if (Object.keys(errors).length > 0) return;

    createWrite.write(createValues);
  };

  const closeCreateForm = () => {
    createWrite.reset();
    setCreateValues(null);
    setCreateFieldErrors({});
  };

  const transitionWrite =
    transition === 'obsolete'
      ? obsoleteWrite
      : transition === 'discard'
        ? discardWrite
        : confirmWrite;

  const resetTransition = () => {
    setTransition(null);
    confirmWrite.reset();
    obsoleteWrite.reset();
    discardWrite.reset();
  };

  const savedOperationCount = operationList.data?.items.length ?? 0;

  const confirmDisabledReason = ((): string | null => {
    if (detailStatus === null) return t.actionReasons.confirmNeedsDraft;
    if (!detailStatus.isEditable) return t.actionReasons.confirmNeedsDraft;
    if (isHeaderDirty || isOperationsDirty) return t.actionReasons.confirmBlockedByUnsaved;
    if (savedOperationCount === 0) return t.actionReasons.confirmNeedsOperations;

    return null;
  })();

  const obsoleteDisabledReason =
    detailStatus?.status === 'confirmed' ? null : t.actionReasons.obsoleteNeedsConfirmed;

  const newRevisionDisabledReason =
    isHeaderDirty || isOperationsDirty ? t.actionReasons.newRevisionBlockedByUnsaved : null;

  const operationsSaveBlockedReason = ((): string | null => {
    if (isHeaderDirty) return t.actionReasons.operationsSaveBlockedByHeader;
    if (hasIncompleteDraft(operationDrafts)) return t.actionReasons.operationsSaveBlockedByInvalid;

    return null;
  })();

  const dependenciesBlockedReason = ((): string | null => {
    if (!isOperationsEditable) return null;
    if (isOperationsDirty) return t.actionReasons.dependenciesBlockedByUnsaved;
    if (savedOperationCount < 2) return t.actionReasons.dependenciesNeedOperations;

    return null;
  })();

  const removeBlockedReason = (draft: OperationDraft): string | null => {
    const operationId = draft.routingOperationId;
    if (operationId === null) return null;
    if (dependencyList.isPending) return t.actionReasons.removeBlockedWhileCheckingDependencies;
    if (dependencyList.isError) return t.actionReasons.removeBlockedByDependencyLoadError;

    const relations = (dependencyList.data?.items ?? []).filter(
      (item) =>
        item.predecessorOperationId === operationId || item.successorOperationId === operationId,
    );
    if (relations.length === 0) return null;

    const labelOf = (id: number): string => {
      const index = operationDrafts.findIndex((row) => row.routingOperationId === id);
      const row = operationDrafts[index];

      return row === undefined
        ? t.dependencies.unknownOperation
        : t.dependencies.operationOption(index + 1, row.operationName);
    };

    return t.actionReasons.removeBlockedByDependencies(
      relations
        .map(
          (item) =>
            `${labelOf(item.predecessorOperationId)} → ${labelOf(item.successorOperationId)}`,
        )
        .join(', '),
    );
  };

  const dependencyOperations = (operationList.data?.items ?? []).map((operation, index) => ({
    routingOperationId: operation.routingOperationId,
    label: t.dependencies.operationOption(index + 1, operation.operationName),
  }));

  const processNotice = (() => {
    if (processOptions.isError) {
      return (
        <div className="banner-slot">
          <AlertBanner variant="warning">{t.optionsLoadFailed}</AlertBanner>
        </div>
      );
    }

    if (processOptions.truncated) {
      return (
        <div className="banner-slot">
          <AlertBanner variant="warning">{t.optionsTruncated}</AlertBanner>
        </div>
      );
    }

    return null;
  })();

  const pqcPlan = usePqcPlanForItem(selectedItemId);
  const pqcPlanLabel = (() => {
    if (pqcPlan.data === undefined) return null;
    return pqcPlan.data === null
      ? t.values.pqcPlanNone
      : t.values.pqcPlanItem(pqcPlan.data.code, pqcPlan.data.name);
  })();
  const pqcPlanAction = (() => {
    if (pqcPlan.data === undefined || selectedItemId === null) return null;
    if (!toWebAccess(session?.permissions).allows(INSPECTION_STANDARD_PATH)) return null;
    const plan = pqcPlan.data;
    return plan === null
      ? {
          label: t.actions.registerPqcPlan,
          onClick: () =>
            navigate(`${INSPECTION_STANDARD_PATH}?new=PQC&newItem=${String(selectedItemId)}`),
        }
      : {
          label: t.actions.editPqcPlan,
          onClick: () =>
            navigate(`${INSPECTION_STANDARD_PATH}?plan=${String(plan.inspectionPlanId)}&edit=1`),
        };
  })();

  const renderHeaderPane = () => {
    if (createValues !== null) {
      return (
        <HeaderPane
          showSubject={false}
          mode="create"
          itemLabel={itemLabel}
          routingVersion={null}
          pqcPlanLabel={pqcPlanLabel}
          pqcPlanAction={pqcPlanAction}
          status={null}
          values={createValues}
          onChange={(patch) => {
            setCreateValues((prev) => (prev === null ? prev : { ...prev, ...patch }));

            for (const field of Object.keys(patch)) {
              createWrite.clearFieldError(field);
              setCreateFieldErrors((prev) => {
                if (!(field in prev)) return prev;
                const next = { ...prev };
                delete next[field];
                return next;
              });
            }
          }}
          fieldErrors={{ ...createWrite.fieldErrors, ...createFieldErrors }}
          banner={<SaveErrorBanner error={createWrite.error} />}
          codeLockReason={null}
          isDirty={!isSameHeaderValues(createValues, emptyHeaderFormValues())}
          isSaving={createWrite.isSaving}
          onSave={handleSaveCreate}
          onCancel={closeCreateForm}
          confirmDisabledReason={t.actionReasons.transitionNeedsRouting}
          obsoleteDisabledReason={t.actionReasons.transitionNeedsRouting}
          isTransitioning={false}
          onConfirm={() => undefined}
          onObsolete={() => undefined}
        />
      );
    }

    if (selectedRoutingId === null) return null;

    if (detail.isError) {
      return (
        <section className="pane" aria-label={t.panes.header}>
          <LoadErrorBanner error={detail.error} onRetry={() => void detail.refetch()} />
        </section>
      );
    }

    if (detail.data === undefined || formState === null) {
      return (
        <section className="pane" aria-label={t.panes.header}>
          <div role="status" aria-label={t.loading.header}>
            <SkeletonText lines={5} />
          </div>
        </section>
      );
    }

    return (
      <HeaderPane
        showSubject={false}
        showActions={false}
        mode="edit"
        itemLabel={itemLabel}
        routingVersion={detail.data.routing.routingVersion}
        pqcPlanLabel={pqcPlanLabel}
        pqcPlanAction={pqcPlanAction}
        status={resolveRoutingStatus(detail.data.routing.statusCode)}
        values={formState.values}
        onChange={changeHeaderValues}
        fieldErrors={{ ...headerWrite.fieldErrors, ...localFieldErrors }}
        banner={<SaveErrorBanner error={headerWrite.error} onReload={handleReloadDetail} />}
        codeLockReason={codeLockMessage(detail.data.editability)}
        isDirty={isHeaderDirty}
        isSaving={headerWrite.isSaving}
        onSave={handleSaveHeader}
        onCancel={() => {
          resetHeaderEditing();
          setFormState((prev) => (prev === null ? prev : { ...prev, values: prev.baseline }));
        }}
        confirmDisabledReason={confirmDisabledReason}
        obsoleteDisabledReason={obsoleteDisabledReason}
        isTransitioning={confirmWrite.isSaving || obsoleteWrite.isSaving}
        onConfirm={() => {
          confirmWrite.reset();
          setTransition('confirm');
        }}
        onObsolete={() => {
          obsoleteWrite.reset();
          setTransition('obsolete');
        }}
      />
    );
  };

  const hasNoRevisions = revisionList.data !== undefined && revisions.length === 0;
  const showHistoryFirst =
    revisionList.isError ||
    (revisionList.data !== undefined &&
      revisions.length > 0 &&
      autoRevisionId === null &&
      selectedRoutingId === null &&
      createValues === null);
  const activeDetailTab: 'settings' | 'history' =
    detailTab ?? (showHistoryFirst ? 'history' : 'settings');

  const handleNewRevision = () => {
    newRevisionWrite.write();
  };
  const handleOpenCreate = () => {
    resetHeaderEditing();
    setCreateFieldErrors({});
    setCreateValues(emptyHeaderFormValues());
    setDetailTab(null);
  };

  const isViewingDraft =
    selectedRoutingId !== null &&
    detailStatus?.isRecognized === true &&
    detailStatus.status === 'draft';
  const isViewingObsolete = selectedRoutingId !== null && detailStatus?.status === 'obsolete';

  const renderSettingsTab = () => {
    const isRevisionOpen = createValues !== null || selectedRoutingId !== null;
    return (
      <div className="routing-card-body">
        {!isNewRevisionStateLocked && <SaveErrorBanner error={newRevisionWrite.error} />}
        {isRevisionOpen ? (
          renderHeaderPane()
        ) : (
          <div className="routing-detail-empty">
            <EmptyState
              size="sm"
              icon={<PaneEmptyIcon name="layers" />}
              title={hasNoRevisions ? t.empty.revisionNoneTitle : t.empty.revisionNotSelected}
              {...(hasNoRevisions ? { description: t.empty.revisionNoneDescription } : {})}
            />
          </div>
        )}

        {isRevisionOpen && createValues === null && (
          <div className="routing-card-section routing-operations-section">
            <OperationsPane
              title={
                <>
                  {t.card.operationsTitle}
                  <span className="routing-card-count">
                    {t.card.operationsCount(operationDrafts.length)}
                  </span>
                </>
              }
              drafts={operationDrafts}
              processLabel={processLabelOf}
              isLoading={operationList.isPending}
              isRevisionSelected={selectedRoutingId !== null}
              loadError={
                operationList.isError ? (
                  <LoadErrorBanner
                    error={operationList.error}
                    onRetry={() => void operationList.refetch()}
                  />
                ) : null
              }
              optionsNotice={processNotice}
              isEditable={isOperationsEditable}
              lockReason={t.actionReasons.operationsLocked}
              isDirty={isOperationsDirty}
              isSaving={operationsWrite.isSaving}
              saveBlockedReason={operationsSaveBlockedReason}
              dependenciesBlockedReason={dependenciesBlockedReason}
              removeBlockedReason={removeBlockedReason}
              banner={<SaveErrorBanner error={operationsWrite.error} />}
              onAdd={handleAddOperation}
              onEdit={handleEditOperation}
              onRemove={(draftId) => {
                changeOperationDrafts((drafts) => removeDraft(drafts, draftId));
              }}
              onReorder={(from, to) => {
                changeOperationDrafts((drafts) => moveDraft(drafts, from, to));
              }}
              onSave={handleSaveOperations}
              showSaveActions={false}
              onOpenDependencies={() => setIsDependencyDialogOpen(true)}
              onCancel={() => {
                operationsWrite.reset();
                setDraftState((prev) =>
                  prev === null ? prev : { ...prev, drafts: prev.baseline },
                );
              }}
            />
          </div>
        )}

        {createValues === null &&
          selectedRoutingId !== null &&
          detail.data !== undefined &&
          formState !== null && (
            <section className="routing-card-actions" aria-label={t.card.actionsLabel}>
              <RoutingActions
                mode="edit"
                routingVersion={detail.data.routing.routingVersion}
                status={detailStatus}
                isDirty={isHeaderDirty || isOperationsDirty}
                isSaving={headerWrite.isSaving || operationsWrite.isSaving}
                saveBlockedReason={
                  isOperationsDirty && hasIncompleteDraft(operationDrafts)
                    ? t.actionReasons.operationsSaveBlockedByInvalid
                    : null
                }
                onSave={handleSaveAll}
                onCancel={handleCancelAll}
                onCompare={() => setIsCompareOpen(true)}
                onHistory={() => setIsHistoryOpen(true)}
                confirmDisabledReason={confirmDisabledReason}
                obsoleteDisabledReason={obsoleteDisabledReason}
                isTransitioning={
                  confirmWrite.isSaving || obsoleteWrite.isSaving || discardWrite.isSaving
                }
                onConfirm={() => {
                  confirmWrite.reset();
                  setTransition('confirm');
                }}
                onObsolete={() => {
                  obsoleteWrite.reset();
                  setTransition('obsolete');
                }}
              />
            </section>
          )}
      </div>
    );
  };

  const listCollapse = {
    collapsed: split.collapsed,
    onToggle: split.toggleCollapsed,
    collapseLabel: hubText.listCollapse,
    expandLabel: hubText.listExpand,
    detail: split.detail,
    layout: layout.control,
    count: itemList.data?.page.total,
  };
  return (
    <>
      <LeaveGuard
        when={hasUnsavedChanges}
        watchedParams={EDIT_TARGET_PARAMS}
        bypassRef={confirmedMoveRef}
      />
      {pendingMove !== null && (
        <DiscardDialog
          onStay={() => setPendingMove(null)}
          onLeave={() => {
            const move = pendingMove;
            setPendingMove(null);
            confirmedMoveRef.current = true;
            move();
          }}
        />
      )}

      <section
        ref={aboveRef}
        className="pane inspection-standard-search routing-search"
        role="search"
      >
        <ItemFilterBar appliedFilters={filters} onApplyFilters={handleApplyFilters} plant={plant} />
      </section>

      <div
        ref={splitRef}
        className={`po-board-split inspection-split inspection-standard-split routing-split${layout.orientation === 'column' ? ' is-stacked' : ''}`}
        style={{ ...split.style, ...layout.style }}
        data-left-collapsed={split.collapsed ? 'true' : undefined}
      >
        <ItemPane
          head={<PaneListHead title={t.panes.itemList} collapse={listCollapse} />}
          items={items}
          isLoading={itemList.isPending}
          appliedFilters={filters}
          onApplyFilters={handleApplyFilters}
          selectedItemId={selectedItemId}
          onSelect={(itemId) => {
            setDetailTab(null);
            handleSelectItem(itemId);
          }}
          revisionSummaryOf={(itemId) => revisionSummaries.get(itemId)}
          pageMeta={itemList.data?.page ?? { ...itemPaging, total: 0 }}
          onChangePage={(page) => updateParams({ page: page === 1 ? null : String(page) })}
          onChangePageSize={(size) =>
            updateParams({ page: null, size: size === 100 ? null : String(size) })
          }
          loadError={
            itemList.isError ? (
              <LoadErrorBanner error={itemList.error} onRetry={() => void itemList.refetch()} />
            ) : null
          }
        />

        <PaneSplitter
          label={hubText.splitter}
          ratio={split.ratio}
          onChange={split.commit}
          onReset={split.reset}
          collapse={listCollapse}
        />
        {layout.orientation === 'column' && (
          <PaneHeightSplitter
            label={hubText.heightSplitter}
            height={layout.listHeight}
            onChange={layout.changeListHeight}
            onReset={layout.resetListHeight}
            collapse={listCollapse}
          />
        )}

        <div className="inspection-standard-detail routing-detail">
          {selectedItemId === null ? (
            <section className="pane routing-detail-empty" aria-label={t.panes.header}>
              <EmptyState
                size="sm"
                icon={<PaneEmptyIcon name="layers" />}
                title={t.empty.itemNotSelected}
              />
            </section>
          ) : (
            <section className="pane routing-detail-card" aria-label={t.card.title}>
              <div className="routing-card-head">
                <h2 className="pane-title routing-card-title">{t.card.title}</h2>
                <div className="routing-card-section-tools">
                  {selectedRoutingId !== null &&
                    detail.data !== undefined &&
                    detailStatus !== null && (
                      <Chip variant="status" status={detailStatus.tone}>
                        {t.card.revisionChip(
                          t.values.revision(detail.data.routing.routingVersion),
                          detailStatus.label,
                        )}
                      </Chip>
                    )}
                  {isViewingDraft && createValues === null && formState !== null && (
                    <Button
                      disabled={
                        confirmWrite.isSaving || obsoleteWrite.isSaving || discardWrite.isSaving
                      }
                      onClick={() => {
                        discardWrite.reset();
                        setTransition('discard');
                      }}
                    >
                      {t.actions.discard}
                    </Button>
                  )}
                  {isViewingObsolete && (
                    <Chip variant="status" status="idle">
                      {t.values.lockedBadge}
                    </Chip>
                  )}
                  {!isViewingDraft && !isViewingObsolete && (
                    <RevisionActions
                      hasRevisions={revisions.length > 0}
                      newRevisionDisabledReason={newRevisionDisabledReason}
                      isCreating={createValues !== null}
                      isPublishing={newRevisionWrite.isSaving}
                      onNewRevision={handleNewRevision}
                      onCreateRouting={handleOpenCreate}
                    />
                  )}
                </div>
              </div>

              <Tabs
                aria-label={t.card.tabsLabel}
                value={activeDetailTab}
                onChange={(value) => setDetailTab(value === 'history' ? 'history' : 'settings')}
                items={[
                  {
                    value: 'settings',
                    label: t.card.settingsTab,
                    content: activeDetailTab === 'settings' ? renderSettingsTab() : null,
                  },
                  {
                    value: 'history',
                    label: t.card.historyTab,
                    content:
                      activeDetailTab === 'history' ? (
                        <RevisionPane
                          revisions={revisions}
                          isLoading={revisionList.isPending}
                          isItemSelected={selectedItemId !== null}
                          selectedRoutingId={selectedRoutingId}
                          onViewDetail={setDetailRevision}
                          loadError={
                            revisionList.isError ? (
                              <LoadErrorBanner
                                error={revisionList.error}
                                onRetry={() => void revisionList.refetch()}
                              />
                            ) : null
                          }
                          newRevisionDisabledReason={newRevisionDisabledReason}
                          isCreating={createValues !== null}
                          isPublishing={newRevisionWrite.isSaving}
                          onNewRevision={handleNewRevision}
                          onCreateRouting={handleOpenCreate}
                          banner={null}
                          showActions={false}
                          onSetDefault={(row) => {
                            setDefaultWrite.reset();
                            setDefaultTarget(row);
                          }}
                        />
                      ) : null,
                  },
                ]}
              />
            </section>
          )}
        </div>
      </div>

      {operationDialog !== null && (
        <OperationFormDialog
          open
          mode={operationDialog.mode}
          values={operationDialog.values}
          onChange={(patch) => {
            setOperationDialog((prev) =>
              prev === null ? prev : { ...prev, values: { ...prev.values, ...patch } },
            );

            for (const field of Object.keys(patch)) {
              setOperationDialogErrors((prev) => {
                if (!(field in prev)) return prev;
                const next = { ...prev };
                delete next[field];
                return next;
              });
            }
          }}
          fieldErrors={operationDialogErrors}
          processOptions={processOptionsFor(operationDialog.values.processId)}
          isSubmitting={false}
          onClose={() => {
            setOperationDialog(null);
            setOperationDialogErrors({});
          }}
          onSubmit={handleSubmitOperationDialog}
        />
      )}

      {isDependencyDialogOpen && selectedRoutingId !== null && detail.data !== undefined && (
        <DependencyDialog
          routingId={selectedRoutingId}
          revisionLabel={t.values.revision(detail.data.routing.routingVersion)}
          itemCode={selectedItem?.itemCode ?? t.values.empty}
          operations={dependencyOperations}
          isEditable={isOperationsEditable}
          renderLoadError={(error, onRetry) => <LoadErrorBanner error={error} onRetry={onRetry} />}
          onClose={() => setIsDependencyDialogOpen(false)}
        />
      )}

      {detailRevision !== null && (
        <RevisionDetailDialog
          revision={detailRevision}
          itemCode={selectedItem?.itemCode ?? t.values.empty}
          itemName={selectedItem?.itemName ?? t.values.empty}
          processLabel={processLabelOf}
          renderLoadError={(error, onRetry) => <LoadErrorBanner error={error} onRetry={onRetry} />}
          onClose={() => setDetailRevision(null)}
        />
      )}

      {isCompareOpen &&
        selectedRoutingId !== null &&
        detail.data !== undefined &&
        (() => {
          const current = detail.data.routing.routingVersion;
          const previous = [...revisions]
            .filter((row) => row.routingVersion < current)
            .sort((a, b) => b.routingVersion - a.routingVersion)[0];
          if (previous === undefined) return null;
          return (
            <RevisionCompareDialog
              revisions={revisions}
              initialBaseId={previous.routingId}
              initialTargetId={selectedRoutingId}
              processLabel={processLabelOf}
              renderLoadError={(error, onRetry) => (
                <LoadErrorBanner error={error} onRetry={onRetry} />
              )}
              onClose={() => setIsCompareOpen(false)}
            />
          );
        })()}

      {isHistoryOpen && selectedRoutingId !== null && detail.data !== undefined && (
        <RevisionHistoryDialog
          routingId={selectedRoutingId}
          processLabel={processLabelOf}
          renderLoadError={(error, onRetry) => <LoadErrorBanner error={error} onRetry={onRetry} />}
          onClose={() => setIsHistoryOpen(false)}
        />
      )}

      {defaultTarget !== null && (
        <SetDefaultDialog
          revisionLabel={t.values.revision(defaultTarget.routingVersion)}
          isSaving={setDefaultWrite.isSaving}
          banner={<SaveErrorBanner error={setDefaultWrite.error} />}
          onClose={() => setDefaultTarget(null)}
          onConfirm={() => setDefaultWrite.write()}
        />
      )}

      {transition !== null && (
        <TransitionConfirmDialog
          open
          kind={transition}
          revisionLabel={
            detail.data === undefined ? '' : t.values.revision(detail.data.routing.routingVersion)
          }
          itemLabel={itemLabel}
          onClose={resetTransition}
          onConfirm={() => {
            transitionWrite.write();
          }}
          isSaving={transitionWrite.isSaving}
          banner={<SaveErrorBanner error={transitionWrite.error} />}
        />
      )}
    </>
  );
};

type RoutingTab = 'routing' | 'processes';

interface RoutingScreenProps {
  tab?: RoutingTab;
}

export const RoutingScreen = ({ tab }: RoutingScreenProps) => {
  const hub = usePageHub();
  const [searchParams] = useSearchParams();

  if (tab === undefined && searchParams.get('tab') === 'processes') {
    return <Navigate replace to="/master-data/processes" />;
  }

  const activeTab: RoutingTab = tab ?? 'routing';

  return (
    <>
      {hub === null && (
        <PageHeader
          title={t.title}
          breadcrumb={
            <Breadcrumb
              items={[{ label: t.breadcrumbRoot }, { label: t.title }]}
              aria-label={messages.common.shell.breadcrumb}
            />
          }
        />
      )}
      {activeTab === 'processes' ? <ProcessMasterPane /> : <RoutingWorkspace />}
    </>
  );
};
