import {
  AlertBanner,
  Button,
  Chip,
  Dialog,
  EmptyState,
  Icon,
  SkeletonText,
  useToast,
} from '@crefle/web-ui';
import {
  type ApiClient,
  type components,
  type InspectionPlanCopyResult,
} from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation, useSearchParams } from 'react-router';

import { displayUom } from '../../patterns/uom-display';
import { useApiClient } from '../../patterns/api-context';
import { InfoTip } from '../../patterns/info-tip';
import { useInspectionDrawings } from '../../patterns/inspection-drawings';
import { lookupDisplayLabel } from '../../patterns/lookup-display';
import { SaveErrorBanner, codeLockMessage, useMasterWrite } from '../../patterns/master';
import { usePageHub } from '../../patterns/page-hub';
import { plantToday } from '../../patterns/plant-time';
import {
  ListAddButton,
  PaneListHead,
  PaneSplitter,
  useFitToViewport,
  usePaneSplit,
} from '../../patterns/po-board';
import {
  PaneHeightSplitter,
  QUALITY_STANDARD_ORIENTATION_KEY,
  useSplitOrientation,
} from '../../patterns/split-orientation';
import { useScopeBusinessUnitIds } from '../../patterns/oa-access';
import { useSession } from '../../patterns/session';
import { useMasterDataPlant, useOnMasterDataPlantChange } from '../../patterns/master-data-plant';
import { toWebAccess } from '../../patterns/web-access';
import { itemKeys } from '../item-extended-attrs/item-queries';
import { DiscardDialog, LeaveGuard } from '../routing/leave-guard';
import {
  BOOLEAN_DATA_TYPE,
  DATA_TYPE_CODE_GROUP,
  FREQUENCY_INTERVAL_UOM_CODE_GROUP,
  INSPECTION_FREQUENCY_CODE_GROUP,
  INSPECTION_METHOD_CODE_GROUP,
  PACKAGING_UOM_CODES,
  INSPECTION_TYPE_OPTIONS,
  SAMPLING_METHOD_OPTIONS,
  ensureOption,
  selectableOptions,
} from './code-options';
import { DisabledAction } from './disabled-action';
import { readFilters, readPage, readSize, toSearchParams } from './filters';
import {
  createItemDraft,
  isSameItemDrafts,
  moveItemDraft,
  removeItemDraft,
  toItemDrafts,
  toItemsPayload,
} from './item-order';
import { ItemPane, tolMinusOf, tolPlusOf } from './item-pane';
import {
  XRF_DATA_TYPE,
  hasInvalidItemDraft,
  validateItemDraft,
  warnItemDraft,
} from './item-validation';
import { LoadErrorBanner } from '../../patterns/load-error-banner';
import { toPageView } from './pagination';
import { PlanActionBanner } from './plan-action-banner';
import { PlanActionDialog, type PlanActionKind } from './plan-action-dialog';
import { ItemLevelHistoryTable } from '../inspection-level/history-table';
import { inspectionLevelKeys, useItemInspectionLevel } from '../inspection-level/queries';
import { type LevelDraft, OperatingConditions, planConditionCells } from './operating-conditions';
import { PlanDefectCodes } from './plan-defect-codes';
import { PlanDetailHead } from './plan-detail-head';
import { PlanFilterBar } from './plan-filter-bar';
import type { TemplateBasics } from '../inspection-sheet-template/basic-dialog';
import { SheetBasicsFields } from './sheet-basics-fields';
import { SHEET_TYPE, useSheetForPqc } from './type-options';
import { showsAutoRequestColumn, useAutoRequestCells } from './oqc-auto-request';
import { PlanListPane } from './plan-list-pane';
import {
  emptyPlanFormValues,
  isSamePlanValues,
  planToFormValues,
  toPlanCreate,
  toPlanUpdate,
} from './plan-mappers';
import { PlanPane } from './plan-pane';
import { PLAN_FORM_FIELDS, validatePlanForm } from './plan-validation';
import { hasConfirmedOn, resolveVersionStatus } from './plan-version-status';
import {
  lookupKeys,
  planDetailPath,
  planKeys,
  useInspectionItemSpecs,
  useInspectionPlanDetail,
  useInspectionPlanList,
  useLatestVersionStatuses,
  useInspectionPlanVersionDetail,
  useInspectionPlanVersionList,
  useCodeValueOptions,
  useItemNameParts,
  useItemOptions,
  useRoutingOptions,
  useUomOptions,
  versionDetailPath,
  versionKeys,
  type InspectionItemSpecListResponse,
  type LookupResult,
  useXrfMaterialOptions,
} from './queries';
import type {
  InspectionPlan,
  InspectionPlanVersion,
  ItemDraft,
  PlanFilters,
  PlanFormValues,
  VersionFormValues,
} from './types';
import { VersionFormPane } from './version-form-pane';
import {
  emptyVersionFormValues,
  isSameVersionValues,
  toVersionCreate,
  toVersionUpdate,
  versionToFormValues,
} from './version-mappers';
import type { CompareLabels } from './version-compare';
import { VersionCompareDialog } from './version-compare-dialog';
import { useVersionDrawingDraft, VersionDrawings } from './version-drawings';
import { useVersionFileDraft, useVersionFiles, VersionFiles } from './version-files';
import { VersionHistoryTable } from './version-history-table';
import { VersionBar } from './version-bar';
import { GUIDE_TEXT_MAX, VersionGuideRow, VersionSettingRow } from './version-setting-row';
import { versionConditionEditCells } from './version-conditions-edit';
import { versionSummaryCells } from './version-summary';
import { PlanCopySource, type PlanCreateMode } from './plan-copy-source';
import { VersionTransitionDialog, type VersionTransitionKind } from './version-transition-dialog';
import { VERSION_FORM_FIELDS, validateVersionForm } from './version-validation';

type InspectionPlanDetailResponse = components['schemas']['InspectionPlanDetailResponse'];
type InspectionPlanVersionDetailResponse =
  components['schemas']['InspectionPlanVersionDetailResponse'];

const t = messages.inspectionStandard;

const LEVEL_CELL_KEYS = new Set(['level', 'levelReason']);

const INSPECTION_LEVEL_PATH = '/master-data/inspection-standard';
const LEVEL_FIELDS = ['inspectionLevelCode', 'inspectionLevelReason'] as const;

const EDIT_TARGET_PARAMS = ['plan', 'ver'] as const;
const hubText = messages.common.inspectionHub;

interface PlanSave {
  values: PlanFormValues;
  level: (LevelDraft & { versionNo: number | null }) | null;
}

interface PlanFormState {
  source: InspectionPlanDetailResponse;
  baseline: PlanFormValues;
  values: PlanFormValues;
}

interface VersionFormState {
  source: InspectionPlanVersionDetailResponse;
  baseline: VersionFormValues;
  values: VersionFormValues;
}

interface ItemDraftState {
  source: InspectionItemSpecListResponse;
  baseline: ItemDraft[];
  drafts: ItemDraft[];
}

const HIDDEN_CONDITION_FIELDS: readonly string[] = ['samplingMethodCode', 'samplingRatio'];

type VersionTransitionPath =
  | '/quality/inspection-plan-versions/{inspectionPlanVersionId}:confirm'
  | '/quality/inspection-plan-versions/{inspectionPlanVersionId}:obsolete'
  | '/quality/inspection-plan-versions/{inspectionPlanVersionId}:reactivate';

interface VersionTransitionOptions {
  client: ApiClient['client'];
  inspectionPlanVersionId: number | null;
  path: VersionTransitionPath;
  onDone: () => void;
}

const PLAN_LIST_KEYS_AFTER_VERSION_WRITE = [planKeys.listsAll, planKeys.usageCountsAll] as const;

const useVersionTransition = ({
  client,
  inspectionPlanVersionId,
  path,
  onDone,
}: VersionTransitionOptions) =>
  useMasterWrite<void, InspectionPlanVersion>({
    request: (_variables, headers) =>
      client.POST(path, {
        params: {
          path: { inspectionPlanVersionId: inspectionPlanVersionId ?? 0 },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
      }),
    etagPath: null,
    invalidateKeys: [versionKeys.all, ...PLAN_LIST_KEYS_AFTER_VERSION_WRITE],
    knownFields: [],
    onSuccess: onDone,
  });

const PAIRED_FIELDS: readonly (readonly [string, string])[] = [['lowerLimit', 'upperLimit']];

const withPairedFields = (changed: string[]): string[] => [
  ...new Set(changed.flatMap((key) => PAIRED_FIELDS.find((pair) => pair.includes(key)) ?? [key])),
];

const NEW_PLAN_TYPE_KEY = 'new';
const NEW_PLAN_ITEM_KEY = 'newItem';
const EDIT_PLAN_KEY = 'edit';
const NEW_VERSION_KEY = 'newVersion';

export const InspectionStandardScreen = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { session } = useSession();
  const [sheetBasics, setSheetBasics] = useState<TemplateBasics | null>(null);
  const sheetScopeIds = useScopeBusinessUnitIds();
  const hub = usePageHub();
  const { splitRef, aboveRef } = useFitToViewport();
  const split = usePaneSplit('omf-mes:inspection-standard:split');
  const layout = useSplitOrientation(QUALITY_STANDARD_ORIENTATION_KEY);
  const listCollapse = {
    collapsed: split.collapsed,
    onToggle: split.toggleCollapsed,
    collapseLabel: t.panes.listCollapse,
    expandLabel: t.panes.listExpand,
    detail: split.detail,
    layout: layout.control,
  };
  const planSaveSilent = useRef(false);
  const pendingEdit = useRef(false);
  const pendingNewVersion = useRef(false);
  const createSeed = useRef<PlanFormValues | null>(null);
  const [isVersionListOpen, setIsVersionListOpen] = useState(false);
  const [isCompareOpen, setIsCompareOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [exitAfterSave, setExitAfterSave] = useState(false);
  const [showItemErrors, setShowItemErrors] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const closeHistory = (): void => {
    setIsHistoryOpen(false);
  };
  const [isLevelHistoryOpen, setIsLevelHistoryOpen] = useState(false);
  const toast = useToast();
  const { client } = useApiClient();
  const sheetForPqc = useSheetForPqc();
  const planTypeOptions = sheetForPqc
    ? INSPECTION_TYPE_OPTIONS.filter((option) => option.value !== SHEET_TYPE)
    : INSPECTION_TYPE_OPTIONS;

  const filters = useMemo<PlanFilters>(() => readFilters(searchParams), [searchParams]);
  const page = readPage(searchParams);
  const pageSize = readSize(searchParams);

  const selectedPlanId = Number(searchParams.get('plan') ?? '') || null;
  const [detailTabPlanId, setDetailTabPlanId] = useState(selectedPlanId);
  if (detailTabPlanId !== selectedPlanId) {
    setDetailTabPlanId(selectedPlanId);
    setIsLevelHistoryOpen(false);
  }

  const plant = useMasterDataPlant();
  const planList = useInspectionPlanList(filters, page, pageSize, plant);

  const queryClient = useQueryClient();
  const plans = planList.data?.items ?? [];
  const latestVersionStatusOf = useLatestVersionStatuses(
    plans.map((plan) => plan.inspectionPlanId),
  );

  const planDetail = useInspectionPlanDetail(selectedPlanId);

  const pageView = toPageView(planList.data?.page ?? { page, size: 0, total: 0 }, plans.length);

  const [formState, setFormState] = useState<PlanFormState | null>(null);

  const planSource = planDetail.data ?? null;

  if (planSource !== null && formState?.source !== planSource) {
    const seeded = planToFormValues(planSource.inspectionPlan);
    setFormState({ source: planSource, baseline: seeded, values: seeded });
  }

  const isPlanDirty = formState !== null && !isSamePlanValues(formState.values, formState.baseline);

  const [planFieldErrors, setPlanFieldErrors] = useState<Record<string, string>>({});

  const [createValues, setCreateValues] = useState<PlanFormValues | null>(null);
  const [createFieldErrors, setCreateFieldErrors] = useState<Record<string, string>>({});
  const [createMode, setCreateMode] = useState<PlanCreateMode>('new');
  const [copySource, setCopySource] = useState<{
    planId: number;
    versionId: number | null;
    version: number | null;
  } | null>(null);
  const copyTitleId = useId();

  const planWrite = useMasterWrite<PlanSave, InspectionPlan>({
    request: ({ values, level }, headers) =>
      client.PUT('/quality/inspection-plans/{inspectionPlanId}', {
        params: {
          path: { inspectionPlanId: selectedPlanId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
        body: {
          ...toPlanUpdate(values),
          ...(level === null
            ? {}
            : {
                inspectionLevelCode: level.level,
                inspectionLevelVersionNo: level.versionNo,
                ...(level.reason === '' ? {} : { inspectionLevelReason: level.reason }),
              }),
        },
      }),
    etagPath: selectedPlanId === null ? null : planDetailPath(selectedPlanId),
    invalidateKeys: [planKeys.all, itemKeys.all, lookupKeys.routingsAll, inspectionLevelKeys.all],
    knownFields: [...PLAN_FORM_FIELDS, ...LEVEL_FIELDS],
    onSuccess: (saved) => {
      setPlanFieldErrors({});
      setLevelDraft(null);
      const next = planToFormValues(saved);
      setFormState((prev) => (prev === null ? prev : { ...prev, baseline: next, values: next }));
      if (!planSaveSilent.current)
        toast.show({ variant: 'success', description: messages.common.saved });
      planSaveSilent.current = false;
    },
  });

  const levelItemId =
    formState !== null &&
    formState.values.inspectionTypeCode === 'IQC' &&
    formState.values.itemId !== ''
      ? Number(formState.values.itemId)
      : null;
  const currentLevel = useItemInspectionLevel(isEditing ? levelItemId : null);
  const [levelDraft, setLevelDraft] = useState<LevelDraft | null>(null);
  const activeLevelDraft =
    levelDraft !== null && levelDraft.itemId === levelItemId && currentLevel.isSuccess
      ? levelDraft
      : null;
  const isLevelDirty =
    activeLevelDraft !== null &&
    activeLevelDraft.level !== (currentLevel.data?.inspectionLevelCode ?? null);
  const canEditLevel = toWebAccess(session?.permissions).allows(INSPECTION_LEVEL_PATH);

  const createWrite = useMasterWrite<PlanFormValues, InspectionPlan>({
    request: (values, headers) =>
      client.POST('/quality/inspection-plans', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body: toPlanCreate(values),
      }),
    etagPath: null,
    invalidateKeys: [planKeys.all, itemKeys.all, lookupKeys.routingsAll],
    knownFields: PLAN_FORM_FIELDS,
    onSuccess: (saved) => {
      setCreateValues(null);
      setCreateFieldErrors({});
      selectPlan(saved.inspectionPlanId);
      toast.show({ variant: 'success', description: messages.common.created });
    },
  });

  const copyWrite = useMasterWrite<PlanFormValues, InspectionPlanCopyResult>({
    request: (values, headers) =>
      client.POST('/quality/inspection-plans/{inspectionPlanId}:copy', {
        params: {
          path: { inspectionPlanId: copySource?.planId ?? 0 },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
        body: { ...toPlanCreate(values), sourceVersionId: copySource?.versionId ?? 0 },
      }),
    etagPath: null,
    invalidateKeys: [planKeys.all, versionKeys.all, itemKeys.all, lookupKeys.routingsAll],
    knownFields: PLAN_FORM_FIELDS,
    onSuccess: (copied) => {
      setCreateValues(null);
      setCreateFieldErrors({});
      setCopySource(null);
      setCreateMode('new');
      const next = new URLSearchParams(searchParams);
      next.set('plan', String(copied.inspectionPlanId));
      next.set('ver', String(copied.inspectionPlanVersionId));
      setSearchParams(next);
      toast.show({ variant: 'success', description: t.result.copied });
    },
  });

  const deactivateWrite = useMasterWrite<void, InspectionPlan>({
    request: (_variables, headers) =>
      client.POST('/quality/inspection-plans/{inspectionPlanId}:deactivate', {
        params: {
          path: { inspectionPlanId: selectedPlanId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
      }),
    etagPath: selectedPlanId === null ? null : planDetailPath(selectedPlanId),
    invalidateKeys: [planKeys.all],
    knownFields: [],
    onSuccess: () => {
      setPlanAction(null);
      toast.show({ variant: 'success', description: t.result.deactivated });
    },
  });

  const activateWrite = useMasterWrite<void, InspectionPlan>({
    request: (_variables, headers) =>
      client.POST('/quality/inspection-plans/{inspectionPlanId}:activate', {
        params: {
          path: { inspectionPlanId: selectedPlanId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
      }),
    etagPath: selectedPlanId === null ? null : planDetailPath(selectedPlanId),
    invalidateKeys: [planKeys.all, itemKeys.all, lookupKeys.routingsAll],
    knownFields: [],
    onSuccess: () => {
      setPlanAction(null);
      toast.show({ variant: 'success', description: t.result.activated });
    },
  });

  const [planAction, setPlanAction] = useState<PlanActionKind | null>(null);
  const planActionWrite = planAction === 'activate' ? activateWrite : deactivateWrite;

  const versionList = useInspectionPlanVersionList(selectedPlanId);
  const versions = versionList.data?.items ?? [];
  const hasConfirmedVersion = versions.some(
    (version) => resolveVersionStatus(version.statusCode).status !== 'draft',
  );
  const selectedVersionId = Number(searchParams.get('ver') ?? '') || null;
  const versionDrawings = useInspectionDrawings(selectedVersionId);
  const drawingDraft = useVersionDrawingDraft(selectedVersionId, versionDrawings);
  const versionFiles = useVersionFiles(selectedVersionId);
  const fileDraft = useVersionFileDraft(selectedVersionId, versionFiles);

  const [versionCreateValues, setVersionCreateValues] = useState<VersionFormValues | null>(null);
  const [versionCreateFieldErrors, setVersionCreateFieldErrors] = useState<Record<string, string>>(
    {},
  );

  const versionCreateWrite = useMasterWrite<VersionFormValues, InspectionPlanVersion>({
    request: (values, headers) =>
      client.POST('/quality/inspection-plan-versions', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body: toVersionCreate(values, selectedPlanId ?? 0),
      }),
    etagPath: null,
    invalidateKeys: [versionKeys.all, ...PLAN_LIST_KEYS_AFTER_VERSION_WRITE],
    knownFields: VERSION_FORM_FIELDS,
    onSuccess: (saved) => {
      setVersionCreateValues(null);
      setVersionCreateFieldErrors({});
      selectVersion(saved.inspectionPlanVersionId);
      toast.show({ variant: 'success', description: messages.common.created });
    },
  });

  const newRevisionSourceId = selectedVersionId ?? versions[0]?.inspectionPlanVersionId ?? null;

  const newRevisionWrite = useMasterWrite<void, InspectionPlanVersion>({
    request: (_variables, headers) =>
      client.POST('/quality/inspection-plan-versions/{inspectionPlanVersionId}:new-revision', {
        params: {
          path: { inspectionPlanVersionId: newRevisionSourceId ?? 0 },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
      }),
    etagPath: null,
    invalidateKeys: [versionKeys.all, ...PLAN_LIST_KEYS_AFTER_VERSION_WRITE],
    knownFields: [],
    onSuccess: (saved) => {
      selectVersion(saved.inspectionPlanVersionId);
      setIsVersionListOpen(false);
    },
  });

  const versionDetail = useInspectionPlanVersionDetail(selectedVersionId);
  const itemSpecs = useInspectionItemSpecs(selectedVersionId);

  const [versionFormState, setVersionFormState] = useState<VersionFormState | null>(null);
  const [versionFieldErrors, setVersionFieldErrors] = useState<Record<string, string>>({});
  const [guideDraft, setGuideDraft] = useState<string | null>(null);
  const afterGuideSave = useRef<{ then: () => void; announce: boolean } | null>(null);

  const versionSource = versionDetail.data ?? null;

  if (versionSource !== null && versionFormState?.source !== versionSource) {
    const seeded = versionToFormValues(versionSource.inspectionPlanVersion);
    setVersionFormState({ source: versionSource, baseline: seeded, values: seeded });
  }

  const isVersionDirty =
    versionFormState !== null &&
    !isSameVersionValues(versionFormState.values, versionFormState.baseline);

  const versionStatus =
    versionDetail.data === undefined
      ? null
      : resolveVersionStatus(versionDetail.data.inspectionPlanVersion.statusCode);

  const historyVersionId =
    selectedVersionId !== null && versionStatus !== null ? selectedVersionId : null;
  const historyPlan = planDetail.data?.inspectionPlan;
  const historyLevelItemId =
    historyPlan?.inspectionTypeCode === 'IQC' ? (historyPlan.itemId ?? null) : null;

  const guideWrite = useMasterWrite<VersionFormValues, InspectionPlanVersion>({
    request: (values, headers) =>
      client.PUT('/quality/inspection-plan-versions/{inspectionPlanVersionId}', {
        params: {
          path: { inspectionPlanVersionId: selectedVersionId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
        body: toVersionUpdate(values),
      }),
    etagPath: selectedVersionId === null ? null : versionDetailPath(selectedVersionId),
    invalidateKeys: [versionKeys.all],
    knownFields: VERSION_FORM_FIELDS,
    onSuccess: (saved) => {
      const next = versionToFormValues(saved);
      setVersionFormState((prev) =>
        prev === null ? prev : { ...prev, baseline: next, values: next },
      );
      setGuideDraft(null);
      const after = afterGuideSave.current;
      afterGuideSave.current = null;
      if (after === null || after.announce) {
        toast.show({ variant: 'success', description: messages.common.saved });
      }
      after?.then();
    },
  });

  const [versionTransition, setVersionTransition] = useState<VersionTransitionKind | null>(null);

  const finishVersionTransition = (description: string) => {
    setVersionTransition(null);
    toast.show({ variant: 'success', description });
  };

  const confirmWrite = useVersionTransition({
    client,
    inspectionPlanVersionId: selectedVersionId,
    path: '/quality/inspection-plan-versions/{inspectionPlanVersionId}:confirm',
    onDone: () => finishVersionTransition(t.result.confirmed),
  });

  const obsoleteWrite = useVersionTransition({
    client,
    inspectionPlanVersionId: selectedVersionId,
    path: '/quality/inspection-plan-versions/{inspectionPlanVersionId}:obsolete',
    onDone: () => finishVersionTransition(t.result.obsoleted),
  });

  const reactivateWrite = useVersionTransition({
    client,
    inspectionPlanVersionId: selectedVersionId,
    path: '/quality/inspection-plan-versions/{inspectionPlanVersionId}:reactivate',
    onDone: () => finishVersionTransition(t.result.reactivated),
  });

  const discardWrite = useMasterWrite<void, unknown>({
    request: (_variables, headers) =>
      client.DELETE('/quality/inspection-plan-versions/{inspectionPlanVersionId}', {
        params: {
          path: { inspectionPlanVersionId: selectedVersionId ?? 0 },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
      }),
    etagPath: null,
    invalidateKeys: [],
    knownFields: [],
    onSuccess: () => {
      const deletedId = selectedVersionId;
      const remaining = versions.find((version) => version.inspectionPlanVersionId !== deletedId);
      if (selectedPlanId !== null && deletedId !== null) {
        queryClient.setQueryData<typeof versionList.data>(
          versionKeys.list(selectedPlanId),
          (prev) =>
            prev === undefined
              ? prev
              : {
                  ...prev,
                  items: prev.items.filter((row) => row.inspectionPlanVersionId !== deletedId),
                },
        );
      }
      resetVersionEditing();
      if (remaining === undefined) {
        const next = new URLSearchParams(searchParams);
        next.delete('ver');
        setSearchParams(next);
      } else {
        selectVersion(remaining.inspectionPlanVersionId);
      }
      void queryClient.invalidateQueries({
        queryKey: versionKeys.all,
        predicate: (query) =>
          !(
            query.queryKey[2] === deletedId &&
            (query.queryKey[1] === 'detail' || query.queryKey[1] === 'items')
          ),
      });
      for (const queryKey of PLAN_LIST_KEYS_AFTER_VERSION_WRITE) {
        void queryClient.invalidateQueries({ queryKey });
      }
      toast.show({ variant: 'success', description: t.result.discarded });
    },
  });

  const versionTransitionWrite =
    versionTransition === 'obsolete'
      ? obsoleteWrite
      : versionTransition === 'reactivate'
        ? reactivateWrite
        : versionTransition === 'discard'
          ? discardWrite
          : confirmWrite;

  const [itemDraftState, setItemDraftState] = useState<ItemDraftState | null>(null);

  const itemSource = itemSpecs.data ?? null;

  if (itemSource !== null && itemDraftState?.source !== itemSource) {
    const seeded = toItemDrafts(itemSource.items);
    setItemDraftState({ source: itemSource, baseline: seeded, drafts: seeded });
  }

  const itemDrafts = itemDraftState?.drafts ?? [];
  const isItemsDirty =
    itemDraftState !== null && !isSameItemDrafts(itemDraftState.drafts, itemDraftState.baseline);

  const itemsWrite = useMasterWrite<ItemDraft[], InspectionItemSpecListResponse>({
    request: (drafts, headers) =>
      client.PUT('/quality/inspection-plan-versions/{inspectionPlanVersionId}/items', {
        params: {
          path: { inspectionPlanVersionId: selectedVersionId ?? 0 },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
        body: { items: toItemsPayload(selectedVersionId ?? 0, drafts) },
      }),
    etagPath: null,
    invalidateKeys: [versionKeys.all],
    knownFields: [],
    onSuccess: (saved) => {
      const reseeded = toItemDrafts(saved.items);
      setItemDraftState((prev) =>
        prev === null ? prev : { ...prev, baseline: reseeded, drafts: reseeded },
      );
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const uomOptions = useUomOptions(PACKAGING_UOM_CODES);
  const inspectionFrequencyOptions = useCodeValueOptions(INSPECTION_FREQUENCY_CODE_GROUP);
  const frequencyIntervalUomOptions = useCodeValueOptions(FREQUENCY_INTERVAL_UOM_CODE_GROUP);
  const dataTypeQuery = useCodeValueOptions(DATA_TYPE_CODE_GROUP);
  const dataTypeOptions = useMemo(
    () => ({
      ...dataTypeQuery,
      entries: dataTypeQuery.entries.map((entry) =>
        entry.value === BOOLEAN_DATA_TYPE ? { ...entry, label: t.values.booleanDataType } : entry,
      ),
    }),
    [dataTypeQuery],
  );
  const inspectionMethodOptions = useCodeValueOptions(INSPECTION_METHOD_CODE_GROUP);
  const xrfMaterialOptions = useXrfMaterialOptions(
    isEditing || (itemSource?.items ?? []).some((item) => item.dataTypeCode === XRF_DATA_TYPE),
  );

  const resetVersionEditing = () => {
    versionCreateWrite.reset();
    newRevisionWrite.reset();
    confirmWrite.reset();
    obsoleteWrite.reset();
    reactivateWrite.reset();
    discardWrite.reset();
    itemsWrite.reset();
    setVersionTransition(null);
    setVersionCreateValues(null);
    setVersionCreateFieldErrors({});
    setVersionFormState(null);
    setVersionFieldErrors({});
    setGuideDraft(null);
    afterGuideSave.current = null;
    guideWrite.reset();
    setItemDraftState(null);
    drawingDraft.reset();
    fileDraft.reset();
    setIsEditing(false);
    setExitAfterSave(false);
    setShowItemErrors(false);
  };

  const changeItemDrafts = (next: (drafts: ItemDraft[]) => ItemDraft[]) => {
    setItemDraftState((prev) => (prev === null ? prev : { ...prev, drafts: next(prev.drafts) }));
  };

  const handleAddItem = () => {
    changeItemDrafts((drafts) => [...drafts, createItemDraft()]);
  };

  const handleSaveItems = () => {
    if (itemDraftState === null) return;

    itemsWrite.write(itemDraftState.drafts);
  };

  const saveGuideThen = (after: () => void, announce: boolean) => {
    if (guideDraft === null || versionFormState === null) {
      after();
      return;
    }
    afterGuideSave.current = { then: after, announce };
    guideWrite.write({ ...versionFormState.baseline, guideText: guideDraft });
  };

  const editableVersionErrors = (values: VersionFormValues): Record<string, string> =>
    Object.fromEntries(
      Object.entries(validateVersionForm(values)).filter(
        ([field]) => !HIDDEN_CONDITION_FIELDS.includes(field),
      ),
    );

  const saveVersionThen = (after: () => void, announce: boolean) => {
    if (versionFormState === null || (!isVersionDirty && guideDraft === null)) {
      after();
      return;
    }
    const errors = editableVersionErrors(versionFormState.values);
    setVersionFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setExitAfterSave(false);
      return;
    }
    afterGuideSave.current = { then: after, announce };
    guideWrite.write({
      ...versionFormState.values,
      guideText: guideDraft ?? versionFormState.values.guideText,
    });
  };

  const handleTempSave = () => {
    if (hasInvalidItemDraft(itemDrafts) || (guideDraft ?? '').trim().length > GUIDE_TEXT_MAX) {
      setShowItemErrors(true);
      return;
    }
    if (versionFormState !== null && (isVersionDirty || guideDraft !== null)) {
      const versionErrors = editableVersionErrors(versionFormState.values);
      if (Object.keys(versionErrors).length > 0) {
        setVersionFieldErrors(versionErrors);
        return;
      }
    }
    setShowItemErrors(false);
    setExitAfterSave(true);
    const itemsDirty = isItemsDirty;
    const drawingsDirty = drawingDraft.isDirty;
    const filesDirty = fileDraft.isDirty;
    const drafts = itemDrafts;
    if (isPlanDirty || isLevelDirty) {
      planSaveSilent.current =
        isVersionDirty || guideDraft !== null || itemsDirty || drawingsDirty || filesDirty;
      handleSavePlan();
    }
    saveVersionThen(
      () => {
        if (itemsDirty) itemsWrite.write(drafts);
        if (drawingsDirty) void drawingDraft.save();
        if (filesDirty) void fileDraft.save();
      },
      !itemsDirty && !drawingsDirty && !filesDirty,
    );
  };

  const isEditDirty =
    isVersionDirty ||
    guideDraft !== null ||
    isItemsDirty ||
    drawingDraft.isDirty ||
    fileDraft.isDirty ||
    isPlanDirty ||
    isLevelDirty;
  const isEditSaving =
    guideWrite.isSaving ||
    itemsWrite.isSaving ||
    drawingDraft.isSaving ||
    fileDraft.isSaving ||
    planWrite.isSaving;
  const hasEditError =
    planWrite.error !== null ||
    Object.keys(planWrite.fieldErrors).length > 0 ||
    Object.keys(planFieldErrors).length > 0 ||
    guideWrite.error !== null ||
    Object.keys(guideWrite.fieldErrors).length > 0 ||
    itemsWrite.error !== null ||
    drawingDraft.error !== null ||
    fileDraft.error !== null;
  useEffect(() => {
    if (!exitAfterSave) return;
    if (hasEditError) {
      setExitAfterSave(false);
      return;
    }
    if (!isEditSaving && !isEditDirty) {
      setExitAfterSave(false);
      setIsEditing(false);
    }
  }, [exitAfterSave, hasEditError, isEditSaving, isEditDirty]);

  const resetPlanEditing = () => {
    planWrite.reset();
    createWrite.reset();
    deactivateWrite.reset();
    activateWrite.reset();
    setPlanAction(null);
    setFormState(null);
    setPlanFieldErrors({});
    setCreateFieldErrors({});
    setCreateValues(null);
    setCreateMode('new');
    setCopySource(null);
    createSeed.current = null;
    setLevelDraft(null);
    resetVersionEditing();
  };

  useEffect(() => {
    const newType = searchParams.get(NEW_PLAN_TYPE_KEY);
    if (newType === null) return;
    const newItem = searchParams.get(NEW_PLAN_ITEM_KEY) ?? '';
    const next = new URLSearchParams(searchParams);
    next.delete(NEW_PLAN_TYPE_KEY);
    next.delete(NEW_PLAN_ITEM_KEY);
    setSearchParams(next, { replace: true });
    if (!INSPECTION_TYPE_OPTIONS.some((option) => option.value === newType)) return;
    resetPlanEditing();
    const seeded = {
      ...emptyPlanFormValues(),
      inspectionTypeCode: newType,
      itemId: /^\d+$/.test(newItem) ? newItem : '',
    };
    createSeed.current = seeded;
    setCreateValues(seeded);
  }, [searchParams]);

  useEffect(() => {
    if (searchParams.get(EDIT_PLAN_KEY) === null) return;
    const next = new URLSearchParams(searchParams);
    next.delete(EDIT_PLAN_KEY);
    setSearchParams(next, { replace: true });
    pendingEdit.current = true;
  }, [searchParams]);

  useEffect(() => {
    if (searchParams.get(NEW_VERSION_KEY) === null) return;
    const next = new URLSearchParams(searchParams);
    next.delete(NEW_VERSION_KEY);
    setSearchParams(next, { replace: true });
    pendingNewVersion.current = true;
  }, [searchParams]);

  useEffect(() => {
    if (!pendingNewVersion.current || !versionList.isSuccess) return;
    pendingNewVersion.current = false;
    if (versions.length === 0 && versionCreateValues === null) {
      resetVersionEditing();
      setVersionCreateValues(emptyVersionFormValues());
    }
  }, [versionList.isSuccess, versions.length, versionCreateValues]);

  useEffect(() => {
    if (!pendingEdit.current || versionStatus === null || versionFormState === null) return;
    pendingEdit.current = false;
    if (versionStatus.isEditable && versionCreateValues === null) void startEditing();
  }, [versionStatus, versionFormState, versionCreateValues]);

  const [pendingMove, setPendingMove] = useState<(() => void) | null>(null);
  const confirmedMoveRef = useRef(false);
  const guardMove = (move: () => void) => {
    if (isAnythingDirty) setPendingMove(() => move);
    else move();
  };
  const location = useLocation();
  useEffect(() => {
    confirmedMoveRef.current = false;
  }, [location.key]);

  const applyFilters = (next: PlanFilters) =>
    guardMove(() => {
      resetPlanEditing();
      setSearchParams(toSearchParams(next, 1, pageSize));
      if (split.collapsed) split.toggleCollapsed();
    });

  useOnMasterDataPlantChange(plant, () => {
    if (!isAnythingDirty) applyFilters({ ...filters, itemId: '' });
  });

  useEffect(() => {
    if (selectedPlanId === null && split.collapsed) split.toggleCollapsed();
  }, []);

  const changePage = (nextPage: number) =>
    guardMove(() => {
      resetPlanEditing();
      setSearchParams(toSearchParams(filters, nextPage, pageSize));
    });

  const changePageSize = (nextSize: number) =>
    guardMove(() => {
      resetPlanEditing();
      setSearchParams(toSearchParams(filters, 1, nextSize));
    });

  function selectPlan(inspectionPlanId: number): void {
    const next = new URLSearchParams(searchParams);
    next.set('plan', String(inspectionPlanId));
    next.delete('ver');
    setSearchParams(next);
  }

  const [latestPendingPlanId, setLatestPendingPlanId] = useState<number | null>(null);

  const handleSelectPlan = (inspectionPlanId: number) => {
    resetPlanEditing();
    if (inspectionPlanId === selectedPlanId) {
      const next = new URLSearchParams(searchParams);
      next.delete('plan');
      next.delete('ver');
      setSearchParams(next);
      setLatestPendingPlanId(null);
      return;
    }
    selectPlan(inspectionPlanId);
    setLatestPendingPlanId(inspectionPlanId);
  };

  useEffect(() => {
    if (latestPendingPlanId === null) return;
    if (latestPendingPlanId !== selectedPlanId) return;
    if (versionList.isError) {
      setLatestPendingPlanId(null);
      return;
    }
    if (versionList.data === undefined) return;

    setLatestPendingPlanId(null);
    if (selectedVersionId !== null) return;
    const latest = versionList.data.items
      .filter((version) => {
        const { status } = resolveVersionStatus(version.statusCode);
        return status === 'confirmed' || status === 'draft';
      })
      .reduce<InspectionPlanVersion | null>(
        (best, version) =>
          best === null || version.planVersion > best.planVersion ? version : best,
        null,
      );
    if (latest === null) return;

    const next = new URLSearchParams(searchParams);
    next.set('ver', String(latest.inspectionPlanVersionId));
    setSearchParams(next, { replace: true });
  }, [
    latestPendingPlanId,
    selectedPlanId,
    selectedVersionId,
    versionList.data,
    versionList.isError,
    searchParams,
    setSearchParams,
  ]);

  function selectVersion(inspectionPlanVersionId: number): void {
    const next = new URLSearchParams(searchParams);
    next.set('ver', String(inspectionPlanVersionId));
    setSearchParams(next);
  }

  const handleSelectVersion = (inspectionPlanVersionId: number) => {
    resetVersionEditing();
    selectVersion(inspectionPlanVersionId);
  };

  const handleChangeVersionCreateValues = (patch: Partial<VersionFormValues>) => {
    setVersionCreateValues((prev) => (prev === null ? prev : { ...prev, ...patch }));

    for (const field of withPairedFields(Object.keys(patch))) {
      versionCreateWrite.clearFieldError(field);
      setVersionCreateFieldErrors((prev) => {
        if (!(field in prev)) return prev;
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleSaveVersionCreate = () => {
    if (versionCreateValues === null) return;

    const errors = validateVersionForm(versionCreateValues);
    setVersionCreateFieldErrors(errors);

    if (Object.keys(errors).length > 0) return;

    versionCreateWrite.write(versionCreateValues);
  };

  const handleChangeVersionValues = (patch: Partial<VersionFormValues>) => {
    setVersionFormState((prev) =>
      prev === null ? prev : { ...prev, values: { ...prev.values, ...patch } },
    );

    for (const field of withPairedFields(Object.keys(patch))) {
      guideWrite.clearFieldError(field);
      setVersionFieldErrors((prev) => {
        if (!(field in prev)) return prev;
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleReloadVersionDetail = () => {
    guideWrite.reset();
    setVersionFieldErrors({});
    setVersionFormState(null);
    void versionDetail.refetch();
  };

  const activeValues = createValues ?? formState?.values ?? null;
  const activeItemId = Number(activeValues?.itemId ?? '') || null;

  const itemOptions = useItemOptions(activeItemId);
  const routingOptions = useRoutingOptions(activeItemId);

  const optionsNotice = (() => {
    const lookups: LookupResult[] = [itemOptions, routingOptions];

    if (lookups.some((lookup) => lookup.isError)) {
      return (
        <div className="banner-slot">
          <AlertBanner variant="warning">{t.optionsLoadFailed}</AlertBanner>
        </div>
      );
    }

    return null;
  })();

  const withItemChangeRule = (patch: Partial<PlanFormValues>): Partial<PlanFormValues> =>
    'itemId' in patch ? { ...patch, routingId: '' } : patch;

  const clearFieldErrors = (
    patch: Partial<PlanFormValues>,
    setErrors: (updater: (prev: Record<string, string>) => Record<string, string>) => void,
    clearServerError: (field: string) => void,
  ) => {
    for (const field of Object.keys(patch)) {
      clearServerError(field);
      setErrors((prev) => {
        if (!(field in prev)) return prev;
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const changePlanValues = (rawPatch: Partial<PlanFormValues>) => {
    const patch = withItemChangeRule(rawPatch);

    setFormState((prev) =>
      prev === null ? prev : { ...prev, values: { ...prev.values, ...patch } },
    );
    clearFieldErrors(patch, setPlanFieldErrors, planWrite.clearFieldError);
  };

  const refreshPlanRouting = (routingId: string) => {
    setFormState((prev) =>
      prev === null
        ? prev
        : {
            ...prev,
            values: { ...prev.values, routingId },
            baseline:
              prev.values.itemId === prev.baseline.itemId
                ? { ...prev.baseline, routingId }
                : prev.baseline,
          },
    );
  };

  const changeCreateValues = (rawPatch: Partial<PlanFormValues>) => {
    if (sheetForPqc && createMode === 'new' && rawPatch.inspectionTypeCode !== undefined) {
      setSheetBasics((prev) =>
        rawPatch.inspectionTypeCode === SHEET_TYPE
          ? (prev ?? {
              templateCode: '',
              templateName: '',
              itemId: null,
              itemLabel: '',
              businessUnitId: sheetScopeIds[0] ?? null,
              formLayoutCode: 'OP',
            })
          : null,
      );
    }
    const patch = withItemChangeRule(rawPatch);

    setCreateValues((prev) => (prev === null ? prev : { ...prev, ...patch }));
    clearFieldErrors(
      patch,
      setCreateFieldErrors,
      createMode === 'new' ? createWrite.clearFieldError : copyWrite.clearFieldError,
    );
  };

  const handleSavePlan = () => {
    if (formState === null) return;

    setPlanFieldErrors({});
    planWrite.write({
      values: formState.values,
      level: isLevelDirty
        ? { ...activeLevelDraft, versionNo: currentLevel.data?.versionNo ?? null }
        : null,
    });
  };

  const handleSaveCreate = () => {
    if (createValues === null) return;

    const errors = validatePlanForm(createValues, true);
    setCreateFieldErrors(errors);

    if (Object.keys(errors).length > 0) return;

    if (createMode === 'new') createWrite.write(createValues);
    else if (copySource?.versionId != null) copyWrite.write(createValues);
  };

  const handleReloadPlanDetail = () => {
    planWrite.reset();
    setPlanFieldErrors({});
    setFormState(null);
    setLevelDraft(null);
    void planDetail.refetch();
    void currentLevel.refetch();
  };

  const itemIds = [...plans.map((plan) => plan.itemId), planDetail.data?.inspectionPlan.itemId];
  const itemPartsOf = useItemNameParts(itemIds);
  const autoRequestPlantId = plant.plantId === '' ? null : Number(plant.plantId);
  const autoRequestOf = useAutoRequestCells(autoRequestPlantId, itemPartsOf);
  const routingDisabledReason = activeItemId === null ? t.actionReasons.routingNeedsItem : null;

  const optionsFor = (lookup: LookupResult, selected: string) =>
    selectableOptions(lookup, selected);

  const isDirtyExceptGuide =
    isPlanDirty ||
    isLevelDirty ||
    isVersionDirty ||
    isItemsDirty ||
    drawingDraft.isDirty ||
    fileDraft.isDirty;
  const isAnythingDirty = isDirtyExceptGuide || guideDraft !== null;

  const draftVersion = versions.find((version) => {
    const view = resolveVersionStatus(version.statusCode);
    return view.isRecognized && view.status === 'draft';
  });

  const newRevisionDisabledReason = isAnythingDirty
    ? t.actionReasons.newVersionBlockedByUnsaved
    : null;
  const newRevisionNotice =
    draftVersion === undefined
      ? null
      : t.actionReasons.newVersionBlockedByDraft(draftVersion.planVersion);

  const savedItemCount = itemSpecs.data?.items.length ?? 0;

  const confirmDisabledReason = ((): string | null => {
    if (versionStatus === null) return t.actionReasons.transitionNeedsVersion;
    if (!versionStatus.isEditable) return t.actionReasons.confirmNeedsDraft;
    if (savedItemCount === 0) return t.actionReasons.confirmNeedsItems;
    if (isDirtyExceptGuide) return t.actionReasons.confirmBlockedByUnsaved;

    return null;
  })();

  const obsoleteDisabledReason = ((): string | null => {
    if (versionStatus === null) return t.actionReasons.transitionNeedsVersion;

    return versionStatus.status === 'confirmed' ? null : t.actionReasons.obsoleteNeedsConfirmed;
  })();

  const discardDisabledReason = ((): string | null => {
    if (versionStatus === null) return t.actionReasons.transitionNeedsVersion;

    return versionStatus.isEditable ? null : t.actionReasons.discardNeedsDraft;
  })();

  const isVersionTransitionRunning =
    confirmWrite.isSaving ||
    obsoleteWrite.isSaving ||
    reactivateWrite.isSaving ||
    discardWrite.isSaving;

  const editChangedCount = ((): number => {
    if (!isEditing || itemDraftState === null || versionFormState === null) return 0;
    const itemFields: (keyof ItemDraft)[] = [
      'inspectionItemCode',
      'inspectionItemName',
      'dataTypeCode',
      'xrfMaterialId',
      'uomId',
      'targetValue',
      'lowerLimit',
      'upperLimit',
      'measurementCount',
      'inspectionMethodCode',
      'defaultInspectionEquipmentId',
      'requiredFlag',
      'automaticJudgment',
    ];
    const { drafts, baseline } = itemDraftState;
    let count = 0;
    for (const draft of drafts) {
      const base = baseline.find((each) => each.draftId === draft.draftId);
      if (base === undefined) {
        count += 1;
        continue;
      }
      const follows = base.targetValue !== '' && draft.targetValue !== '';
      count += itemFields.filter((key) =>
        follows && (key === 'lowerLimit' || key === 'upperLimit')
          ? false
          : base[key] !== draft[key],
      ).length;
      if (follows) {
        if (tolPlusOf(base) !== tolPlusOf(draft)) count += 1;
        if (tolMinusOf(base) !== tolMinusOf(draft)) count += 1;
      }
    }
    count += baseline.filter(
      (base) => !drafts.some((draft) => draft.draftId === base.draftId),
    ).length;
    const versionFields = Object.keys(versionFormState.values) as (keyof VersionFormValues)[];
    count += versionFields.filter(
      (key) =>
        key !== 'guideText' && versionFormState.values[key] !== versionFormState.baseline[key],
    ).length;
    if (guideDraft !== null) count += 1;
    if (drawingDraft.isDirty) count += 1;
    if (fileDraft.isDirty) count += 1;
    if (isPlanDirty) count += 1;
    if (isLevelDirty) count += 1;
    return count === 0 && isEditDirty ? 1 : count;
  })();

  const renderEditButtons = (): ReactNode => (
    <>
      <div className="field-cell">
        <Button variant="outlined" disabled={isEditSaving} onClick={cancelEditing}>
          {messages.common.cancel}
        </Button>
      </div>
      <div className="field-cell">
        <Button
          variant="filled"
          loading={isEditSaving}
          disabled={isEditSaving}
          onClick={handleTempSave}
        >
          {t.actions.tempSave}
        </Button>
      </div>
    </>
  );

  const renderEditActions = (): ReactNode => (
    <>
      {editChangedCount > 0 && (
        <span className="inspection-standard-edit-changed">
          {t.editMode.changed(editChangedCount)}
        </span>
      )}
      {renderEditButtons()}
    </>
  );

  const renderVersionTransitionActions = (): ReactNode =>
    isEditing ? (
      renderEditActions()
    ) : (
      <>
        {versionStatus !== null && !versionStatus.isEditable ? null : discardDisabledReason ===
          null ? (
          <div className="field-cell">
            <Button
              variant="outlined"
              leadingIcon={<Icon name="close" size={18} />}
              disabled={isVersionTransitionRunning}
              onClick={() => {
                discardWrite.reset();
                setVersionTransition('discard');
              }}
            >
              {t.actions.discard}
            </Button>
          </div>
        ) : (
          <DisabledAction label={t.actions.discard} reason={discardDisabledReason} />
        )}

        {versionStatus !== null && !versionStatus.isEditable ? null : confirmDisabledReason ===
          null ? (
          <div className="field-cell">
            <Button
              variant="filled"
              disabled={isVersionTransitionRunning}
              onClick={() => {
                confirmWrite.reset();
                setVersionTransition('confirm');
              }}
            >
              {t.actions.confirm}
            </Button>
          </div>
        ) : (
          <DisabledAction label={t.actions.confirm} reason={confirmDisabledReason} />
        )}
      </>
    );

  const renderVersionRetireAction = (): ReactNode =>
    versionStatus?.status === 'obsolete' ? (
      <div className="field-cell">
        <Button
          variant="outlined"
          aria-label={t.actions.reactivateVersion}
          disabled={isVersionTransitionRunning}
          onClick={() => {
            reactivateWrite.reset();
            setVersionTransition('reactivate');
          }}
        >
          {t.actions.reactivate}
        </Button>
      </div>
    ) : obsoleteDisabledReason === null ? (
      <div className="field-cell">
        <Button
          variant="outlined"
          aria-label={t.actions.obsoleteVersion}
          disabled={isVersionTransitionRunning}
          onClick={() => {
            obsoleteWrite.reset();
            setVersionTransition('obsolete');
          }}
        >
          {t.actions.obsolete}
        </Button>
      </div>
    ) : (
      <DisabledAction label={t.actions.obsolete} reason={obsoleteDisabledReason} />
    );

  const renderVersionBar = (): ReactNode => (
    <VersionBar
      title={t.detail.title}
      {...(planDetail.data !== undefined
        ? {
            planActive: {
              isActive: planDetail.data.inspectionPlan.isActive,
              disabled: deactivateWrite.isSaving || activateWrite.isSaving,
              onToggle: () => {
                if (planDetail.data?.inspectionPlan.isActive === true) {
                  deactivateWrite.reset();
                  setPlanAction('deactivate');
                } else {
                  activateWrite.reset();
                  setPlanAction('activate');
                }
              },
            },
          }
        : {})}
      {...(isEditing && versionDetail.data !== undefined
        ? {
            editing: {
              label: t.editMode.chip(versionDetail.data.inspectionPlanVersion.planVersion),
              actions: renderEditButtons(),
            },
          }
        : {})}
      onCompare={versions.length >= 2 ? () => setIsCompareOpen(true) : undefined}
      isListOpen={isVersionListOpen}
      onListOpenChange={setIsVersionListOpen}
      versionActions={
        versionStatus?.isEditable === true && versionCreateValues === null ? (
          isEditing ? (
            <Chip variant="status" size="sm" status="warning">
              {t.editMode.editing}
            </Chip>
          ) : (
            <Button
              variant="outlined"
              leadingIcon={<Icon name="edit" size={18} />}
              onClick={() => void startEditing()}
            >
              {t.editMode.start}
            </Button>
          )
        ) : versionStatus !== null && !isEditing && versionCreateValues === null ? (
          renderVersionRetireAction()
        ) : undefined
      }
      onHistory={historyVersionId !== null ? () => setIsHistoryOpen(true) : undefined}
      versions={versions}
      isLoading={versionList.isPending}
      isPlanSelected={selectedPlanId !== null}
      selectedVersionId={selectedVersionId}
      onSelect={(inspectionPlanVersionId) =>
        guardMove(() => handleSelectVersion(inspectionPlanVersionId))
      }
      loadError={
        versionList.isError ? (
          <LoadErrorBanner error={versionList.error} onRetry={() => void versionList.refetch()} />
        ) : null
      }
      newRevisionDisabledReason={newRevisionDisabledReason}
      newRevisionNotice={newRevisionNotice}
      isCreating={versionCreateValues !== null}
      isPublishing={newRevisionWrite.isSaving}
      onNewRevision={() => {
        newRevisionWrite.write();
      }}
      onCreateVersion={() => {
        resetVersionEditing();
        setVersionCreateValues(emptyVersionFormValues());
      }}
      banner={
        <>
          <PlanActionBanner error={versionCreateWrite.error} />
          <PlanActionBanner error={newRevisionWrite.error} />
        </>
      }
    />
  );

  const renderPlanCreateDialog = (): ReactNode => {
    if (createValues === null) return null;

    const closeCreate = () => {
      createWrite.reset();
      copyWrite.reset();
      setCreateValues(null);
      setCreateFieldErrors({});
      setCreateMode('new');
      setCopySource(null);
      setSheetBasics(null);
      createSeed.current = null;
    };

    const changeMode = (mode: PlanCreateMode) => {
      createWrite.reset();
      copyWrite.reset();
      setCreateFieldErrors({});
      setSheetBasics(null);
      setCopySource(null);
      setCreateMode(mode);
      setCreateValues(createSeed.current ?? emptyPlanFormValues());
    };

    const pickCopyPlan = (plan: InspectionPlan) => {
      copyWrite.reset();
      setCreateFieldErrors({});
      setCopySource({ planId: plan.inspectionPlanId, versionId: null, version: null });
      setCreateValues({
        ...planToFormValues(plan),
        inspectionPlanCode: '',
        ...(sheetForPqc && plan.inspectionTypeCode === SHEET_TYPE
          ? { inspectionTypeCode: '' }
          : {}),
        itemId: '',
        routingId: '',
      });
    };

    const sheet = sheetBasics;
    const startSheet = () => {
      if (sheet === null || createValues.itemId === '') return;
      const basics: TemplateBasics = {
        ...sheet,
        templateCode: createValues.inspectionPlanCode.trim(),
        templateName: createValues.inspectionPlanName.trim(),
        itemId: Number(createValues.itemId),
      };
      closeCreate();
      setSearchParams(new URLSearchParams({ type: SHEET_TYPE }), {
        state: { sheetBasics: basics },
      });
    };

    const write = createMode === 'new' ? createWrite : copyWrite;
    const copyVersion = copySource?.version ?? null;

    return (
      <Dialog
        className="dialog-icon-add"
        open
        size="lg"
        closeOnBackdropClick={false}
        showCloseButton={false}
        title={
          createMode === 'new' ? (
            t.detail.createTitle
          ) : (
            <span className="inspection-standard-dialog-title-tip">
              <span id={copyTitleId}>{t.detail.copyTitle}</span>
              {copyVersion !== null && <InfoTip text={t.detail.copyNote(copyVersion)} />}
            </span>
          )
        }
        {...(createMode === 'new' ? {} : { 'aria-labelledby': copyTitleId })}
        onClose={closeCreate}
      >
        <PlanCopySource
          mode={createMode}
          onModeChange={changeMode}
          plant={plant}
          planId={copySource?.planId ?? null}
          versionId={copySource?.versionId ?? null}
          onPickPlan={pickCopyPlan}
          onPickVersion={(version) =>
            setCopySource((prev) =>
              prev === null
                ? prev
                : {
                    ...prev,
                    versionId: version.inspectionPlanVersionId,
                    version: version.planVersion,
                  },
            )
          }
          disabled={write.isSaving}
        />
        <PlanPane
          embedded
          mode="create"
          plan={null}
          values={createValues}
          typeOptions={createMode === 'new' ? INSPECTION_TYPE_OPTIONS : planTypeOptions}
          onChange={changeCreateValues}
          fieldErrors={{ ...write.fieldErrors, ...createFieldErrors }}
          banner={<SaveErrorBanner error={write.error} />}
          optionsNotice={optionsNotice}
          itemOptions={optionsFor(itemOptions, createValues.itemId)}
          routingRevisions={routingOptions.revisions}
          autoRoutingId={routingOptions.autoRoutingId}
          routingDisabledReason={routingDisabledReason}
          codeLockReason={null}
          isDirty={copySource !== null || !isSamePlanValues(createValues, emptyPlanFormValues())}
          canSave={
            (createMode === 'new' || copySource?.versionId != null) &&
            createValues.inspectionPlanName.trim() !== '' &&
            createValues.inspectionTypeCode !== '' &&
            (sheet === null || (createValues.itemId !== '' && sheetScopeIds.length > 0))
          }
          isSaving={write.isSaving}
          onSave={sheet === null ? handleSaveCreate : startSheet}
          onCancel={closeCreate}
          {...(sheet === null
            ? {}
            : {
                sheetFields: (
                  <SheetBasicsFields
                    values={sheet}
                    onChange={(patch) =>
                      setSheetBasics((prev) => (prev === null ? prev : { ...prev, ...patch }))
                    }
                    businessUnitIds={sheetScopeIds}
                  />
                ),
                onItemChange: (item: { itemCode: string; itemName: string }) =>
                  setSheetBasics((prev) =>
                    prev === null
                      ? prev
                      : { ...prev, itemLabel: `${item.itemName} (${item.itemCode})` },
                  ),
              })}
        />
      </Dialog>
    );
  };

  const renderPlanPane = () => {
    if (selectedPlanId === null) {
      return (
        <section className="pane" aria-label={t.panes.planForm}>
          <EmptyState
            size="sm"
            icon={
              <span className="inspection-standard-empty-icon">
                <Icon name="assignment" size={20} />
              </span>
            }
            title={t.empty.detailNotSelectedTitle}
            description={t.empty.detailNotSelectedDescription}
          />
        </section>
      );
    }

    if (planDetail.isError) {
      return (
        <section className="pane" aria-label={t.panes.planForm}>
          <LoadErrorBanner error={planDetail.error} onRetry={() => void planDetail.refetch()} />
        </section>
      );
    }

    if (planDetail.data === undefined || formState === null) {
      return (
        <section className="pane" aria-label={t.panes.planForm}>
          <div role="status" aria-label={t.loading.planDetail}>
            <SkeletonText lines={5} />
          </div>
        </section>
      );
    }

    return (
      <section className="pane inspection-standard-detail-card" aria-label={t.detail.title}>
        {renderVersionBar()}
        <PlanDetailHead
          plan={planDetail.data.inspectionPlan}
          itemParts={itemPartsOf(planDetail.data.inspectionPlan.itemId)}
          routingRevision={routingOptions.revisions.find(
            (revision) =>
              revision.routingId === String(planDetail.data.inspectionPlan.routingId ?? ''),
          )}
        />
        {renderOperatingConditions()}

        <div className={`inspection-standard-version-card${isEditing ? ' is-editing' : ''}`}>
          {renderVersionBody(
            <PlanDefectCodes
              plan={planDetail.data.inspectionPlan}
              defectCodes={planDetail.data.defectCodes}
              canEdit={!isEditing}
            />,
          )}
        </div>

        {isLevelHistoryOpen && historyLevelItemId !== null && (
          <Dialog
            open
            size="lg"
            title={t.itemLevel.historyTitle}
            showCloseButton={false}
            onClose={() => setIsLevelHistoryOpen(false)}
            footer={
              <Button variant="outlined" onClick={() => setIsLevelHistoryOpen(false)}>
                {messages.common.close}
              </Button>
            }
          >
            <section aria-label={t.itemLevel.historyTitle}>
              <ItemLevelHistoryTable key={historyLevelItemId} itemId={historyLevelItemId} />
            </section>
          </Dialog>
        )}

        {isHistoryOpen && historyVersionId !== null && (
          <Dialog
            open
            size="lg"
            title={
              <span className="inspection-standard-dialog-title">
                {t.versionSection.history}
                <span className="inspection-standard-dialog-title-chips">
                  <Chip variant="status" size="sm" status="idle">
                    {t.history.range}
                  </Chip>
                </span>
              </span>
            }
            showCloseButton={false}
            onClose={closeHistory}
            footer={
              <Button variant="outlined" onClick={closeHistory}>
                {messages.common.close}
              </Button>
            }
          >
            <VersionHistoryTable
              inspectionPlanVersionId={historyVersionId}
              labels={compareLabels}
            />
          </Dialog>
        )}
      </section>
    );
  };

  const renderOperatingConditions = (): ReactNode => {
    if (planDetail.data === undefined || formState === null) return null;
    const plan = planDetail.data.inspectionPlan;
    const showAql = plan.inspectionTypeCode === 'IQC';
    const busy = isEditing;
    const planCells = planConditionCells({
      levelItemId: plan.inspectionTypeCode === 'IQC' && plan.itemId != null ? plan.itemId : null,
      onLevelHistory: () => setIsLevelHistoryOpen(true),
      defaultSkip: formState.values.defaultSkip,
      isActive: plan.isActive,
      rohsFlag: formState.values.rohsFlag,
      ...(isEditing
        ? {
            edit: {
              level:
                levelItemId === null
                  ? null
                  : {
                      current: currentLevel.data ?? null,
                      status: currentLevel.isSuccess
                        ? ('ready' as const)
                        : currentLevel.isError
                          ? ('error' as const)
                          : ('pending' as const),
                      canEdit: canEditLevel,
                      draft: activeLevelDraft,
                      onChange: (next: LevelDraft | null) => {
                        planWrite.clearFieldError('inspectionLevelCode');
                        planWrite.clearFieldError('inspectionLevelReason');
                        setLevelDraft(next);
                      },
                    },
              onDefaultSkip: (defaultSkip: boolean) => changePlanValues({ defaultSkip }),
              onRohs: (rohsFlag: boolean) => changePlanValues({ rohsFlag }),
              fieldErrors: { ...planWrite.fieldErrors, ...planFieldErrors },
            },
          }
        : {}),
    });

    const versionReady =
      versionCreateValues === null &&
      versionDetail.data !== undefined &&
      versionFormState !== null &&
      versionStatus !== null;
    const versionEdit =
      versionReady && isEditing
        ? versionConditionEditCells({
            values: versionFormState.values,
            baseline: versionFormState.baseline,
            onChange: handleChangeVersionValues,
            fieldErrors: { ...guideWrite.fieldErrors, ...versionFieldErrors },
            showAql,
          })
        : null;
    const versionCells =
      versionEdit !== null
        ? versionEdit.cells
        : versionReady
          ? versionSummaryCells(versionFormState.baseline)
          : [];
    const skipNotice =
      !formState.values.defaultSkip &&
      versionList.isSuccess &&
      (plan.inspectionTypeCode === 'IQC' || plan.inspectionTypeCode === 'OQC') &&
      !hasConfirmedOn(versions, plantToday())
        ? plan.inspectionTypeCode === 'IQC'
          ? t.detail.skippedNoConfirmedIqc
          : t.detail.skippedNoConfirmedOqc
        : null;
    const planFieldLabels: Record<string, string> = {
      inspectionLevelCode: t.itemLevel.label,
      inspectionLevelReason: t.itemLevel.reason,
      defaultSkip: t.detail.defaultSkipLabel,
      rohsFlag: t.detail.rohsLabel,
    };
    const planErrorLines = isEditing
      ? Object.entries({ ...planWrite.fieldErrors, ...planFieldErrors }).map(([key, text]) => ({
          key,
          text:
            text === t.validation.required && planFieldLabels[key] !== undefined
              ? `${planFieldLabels[key]} — ${text}`
              : text,
        }))
      : [];

    return (
      <OperatingConditions
        cells={[
          ...planCells.filter((cell) => !LEVEL_CELL_KEYS.has(cell.key)),
          ...versionCells,
          ...planCells.filter((cell) => LEVEL_CELL_KEYS.has(cell.key)),
        ]}
        isEditing={busy}
        {...(isEditing ? { ariaLabel: t.panes.versionForm } : {})}
        headNote={
          skipNotice !== null && (
            <p className="iqc-inspection-action-note" data-tone="info" role="status">
              <Icon name="info" size={16} aria-hidden />
              <span>{skipNotice}</span>
            </p>
          )
        }
        banner={
          <>
            {isEditing && (
              <PlanActionBanner error={guideWrite.error} onReload={handleReloadVersionDetail} />
            )}
            {isEditing && (
              <SaveErrorBanner error={planWrite.error} onReload={handleReloadPlanDetail} />
            )}
          </>
        }
        errorLines={[...planErrorLines, ...(versionEdit?.errorLines ?? [])]}
      />
    );
  };

  const renderVersionBody = (defectCodes: ReactNode): ReactNode => {
    if (versionCreateValues !== null) {
      return (
        <>
          {renderVersionFormPane()}
          {defectCodes}
        </>
      );
    }

    if (selectedVersionId === null) {
      return (
        <>
          {defectCodes}
          <EmptyState
            size="sm"
            icon={
              <span className="inspection-standard-empty-icon">
                <Icon name="layers" size={20} />
              </span>
            }
            title={t.empty.versionNotSelected}
            description={t.empty.versionNotSelectedDescription}
          />
        </>
      );
    }

    if (versionDetail.data === undefined || versionFormState === null || versionStatus === null) {
      return (
        <>
          {renderVersionFormPane()}
          {defectCodes}
        </>
      );
    }

    return (
      <>
        {renderVersionSettings(defectCodes)}

        {(versionStatus === null || versionStatus.isEditable) && (
          <div className="inspection-standard-version-actions inspection-standard-version-footer detail-foot-actions">
            {renderVersionTransitionActions()}
          </div>
        )}

        {isCompareOpen && renderCompareDialog()}
      </>
    );
  };

  const renderVersionSettings = (defectCodes: ReactNode): ReactNode => {
    if (versionStatus === null || versionFormState === null) return null;
    const isEditable = versionStatus.isEditable && isEditing;
    const baselineGuide = versionFormState.baseline.guideText;

    return (
      <section
        className="inspection-standard-version-settings"
        aria-label={t.versionSection.settingsTitle}
      >
        <div className="inspection-standard-setting-list">
          <VersionSettingRow
            plain
            title={t.versionSection.tabItems}
            summary={t.versionSection.rowItemsCount(itemDrafts.length)}
            {...(isEditable
              ? {
                  action: (
                    <ListAddButton
                      label={t.actions.addItemTarget}
                      className="inspection-standard-setting-add"
                      onClick={handleAddItem}
                    />
                  ),
                }
              : {})}
          >
            {renderItemPane()}
          </VersionSettingRow>
          {selectedVersionId !== null && (
            <VersionDrawings
              key={selectedVersionId}
              drawings={versionDrawings}
              draft={drawingDraft}
              isEditable={isEditable}
            />
          )}
          <VersionGuideRow
            values={
              guideDraft === null
                ? versionFormState.baseline
                : { ...versionFormState.baseline, guideText: guideDraft }
            }
            {...(isEditable
              ? {
                  edit: {
                    onChange: (text: string) =>
                      setGuideDraft(text.trim() === baselineGuide.trim() ? null : text),
                  },
                }
              : {})}
          />
          {defectCodes}
          {selectedVersionId !== null && (
            <VersionFiles
              key={selectedVersionId}
              files={versionFiles}
              draft={fileDraft}
              isEditable={isEditable}
            />
          )}
        </div>
      </section>
    );
  };

  const startEditing = async (): Promise<void> => {
    await planDetail.refetch();
    setIsEditing(true);
  };

  const cancelEditing = (): void => {
    guideWrite.reset();
    itemsWrite.reset();
    setVersionFieldErrors({});
    setVersionFormState((prev) => (prev === null ? prev : { ...prev, values: prev.baseline }));
    setGuideDraft(null);
    setItemDraftState((prev) => (prev === null ? prev : { ...prev, drafts: prev.baseline }));
    drawingDraft.reset();
    fileDraft.reset();
    setShowItemErrors(false);
    setExitAfterSave(false);
    setLevelDraft(null);
    planWrite.reset();
    setPlanFieldErrors({});
    setFormState((prev) => (prev === null ? prev : { ...prev, values: prev.baseline }));
    setIsEditing(false);
  };

  const renderVersionFormPane = (): ReactNode => {
    if (versionCreateValues !== null) {
      return (
        <VersionFormPane
          mode="create"
          planVersion={null}
          status={null}
          values={versionCreateValues}
          onChange={handleChangeVersionCreateValues}
          fieldErrors={{ ...versionCreateWrite.fieldErrors, ...versionCreateFieldErrors }}
          banner={<PlanActionBanner error={versionCreateWrite.error} />}
          isDirty={!isSameVersionValues(versionCreateValues, emptyVersionFormValues())}
          isSaving={versionCreateWrite.isSaving}
          onSave={handleSaveVersionCreate}
          onCancel={resetVersionEditing}
          showAql={planDetail.data?.inspectionPlan.inspectionTypeCode === 'IQC'}
        />
      );
    }

    if (selectedPlanId === null) return null;

    if (selectedVersionId === null) {
      return (
        <section className="pane" aria-label={t.panes.versionForm}>
          <EmptyState
            size="sm"
            icon={
              <span className="inspection-standard-empty-icon">
                <Icon name="layers" size={20} />
              </span>
            }
            title={t.empty.versionNotSelected}
            description={t.empty.versionNotSelectedDescription}
          />
        </section>
      );
    }

    if (versionDetail.isError) {
      return (
        <section className="pane" aria-label={t.panes.versionForm}>
          <LoadErrorBanner
            error={versionDetail.error}
            onRetry={() => void versionDetail.refetch()}
          />
        </section>
      );
    }

    if (versionDetail.data === undefined || versionFormState === null) {
      return (
        <section className="pane" aria-label={t.panes.versionForm}>
          <div role="status" aria-label={t.loading.versionDetail}>
            <SkeletonText lines={5} />
          </div>
        </section>
      );
    }

    return null;
  };

  const uomLabelOf = (uomId: string): string =>
    selectableOptions(uomOptions, uomId).find((option) => option.value === uomId)?.label ??
    lookupDisplayLabel(uomOptions, uomId);

  const lookupLabelOf = (lookup: LookupResult, value: string): string =>
    selectableOptions(lookup, value).find((option) => option.value === value)?.label ??
    lookupDisplayLabel(lookup, value);

  const compareLabels: Omit<CompareLabels, 'equipment'> = {
    samplingMethod: (code) =>
      ensureOption(SAMPLING_METHOD_OPTIONS, code).find((option) => option.value === code)?.label ??
      code,
    inspectionFrequency: (code) => lookupLabelOf(inspectionFrequencyOptions, code),
    frequencyIntervalUom: (code) => lookupLabelOf(frequencyIntervalUomOptions, code),
    dataType: (code) => dataTypeLabelOf(code),
    uom: (uomId) => uomLabelOf(uomId),
    inspectionMethod: (code) => lookupLabelOf(inspectionMethodOptions, code),
  };

  const renderCompareDialog = (): ReactNode => {
    const targetIndex = Math.max(
      0,
      versions.findIndex((version) => version.inspectionPlanVersionId === selectedVersionId),
    );
    const baseIndex = targetIndex + 1 < versions.length ? targetIndex + 1 : targetIndex - 1;
    const target = versions[targetIndex];
    const base = versions[baseIndex];
    if (target === undefined || base === undefined) return null;

    return (
      <VersionCompareDialog
        versions={versions}
        initialBaseId={base.inspectionPlanVersionId}
        initialTargetId={target.inspectionPlanVersionId}
        labels={compareLabels}
        onClose={() => setIsCompareOpen(false)}
      />
    );
  };

  const dataTypeLabelOf = (dataTypeCode: string): string =>
    selectableOptions(dataTypeOptions, dataTypeCode).find((option) => option.value === dataTypeCode)
      ?.label ?? lookupDisplayLabel(dataTypeOptions, dataTypeCode);

  const itemOptionsNotice = (() => {
    const lookups: LookupResult[] = [uomOptions, dataTypeOptions, inspectionMethodOptions];

    if (lookups.some((lookup) => lookup.isError)) {
      return (
        <div className="banner-slot">
          <AlertBanner variant="warning">{t.optionsLoadFailed}</AlertBanner>
        </div>
      );
    }

    if (lookups.some((lookup) => lookup.truncated)) {
      return (
        <div className="banner-slot">
          <AlertBanner variant="warning">{t.optionsTruncated}</AlertBanner>
        </div>
      );
    }

    return null;
  })();

  const renderItemPane = (): ReactNode => {
    if (selectedPlanId === null || versionCreateValues !== null) return null;

    return (
      <ItemPane
        drafts={itemDrafts}
        uomLabel={uomLabelOf}
        dataTypeLabel={dataTypeLabelOf}
        xrfMaterialLabel={(xrfMaterialId) => lookupLabelOf(xrfMaterialOptions, xrfMaterialId)}
        isLoading={itemSpecs.isPending}
        isVersionSelected={selectedVersionId !== null}
        loadError={
          itemSpecs.isError ? (
            <LoadErrorBanner error={itemSpecs.error} onRetry={() => void itemSpecs.refetch()} />
          ) : null
        }
        optionsNotice={itemOptionsNotice}
        isEditable={versionStatus?.isEditable === true && isEditing}
        banner={
          <>
            <PlanActionBanner error={itemsWrite.error} />
            {showItemErrors && hasInvalidItemDraft(itemDrafts) && (
              <AlertBanner variant="error">{t.editMode.invalid}</AlertBanner>
            )}
          </>
        }
        {...(versionStatus?.isEditable === true && isEditing && itemDraftState !== null
          ? {
              inlineEdit: {
                baseline: itemDraftState.baseline,
                showErrors: showItemErrors,
                errorsOf: (draft: ItemDraft) => validateItemDraft(draft, itemDrafts),
                warningsOf: warnItemDraft,
                onChange: (draftId: string, patch: Partial<ItemDraft>) =>
                  changeItemDrafts((drafts) =>
                    drafts.map((draft) =>
                      draft.draftId === draftId ? { ...draft, ...patch } : draft,
                    ),
                  ),
                options: {
                  dataType: (value: string) => optionsFor(dataTypeOptions, value),
                  uom: (value: string) =>
                    optionsFor(uomOptions, value).map((option) => ({
                      ...option,
                      label: displayUom(option.label.split(' · ')[0] ?? option.label),
                    })),
                  method: (value: string) => optionsFor(inspectionMethodOptions, value),
                  xrfMaterial: (value: string) => optionsFor(xrfMaterialOptions, value),
                },
              },
            }
          : {})}
        onRemove={(draftId) => {
          changeItemDrafts((drafts) => removeItemDraft(drafts, draftId));
        }}
        onReorder={(from, to) => {
          changeItemDrafts((drafts) => moveItemDraft(drafts, from, to));
        }}
      />
    );
  };

  return (
    <>
      <LeaveGuard
        when={isAnythingDirty}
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
      <section ref={aboveRef} className="pane inspection-standard-search" role="search">
        <PlanFilterBar
          appliedFilters={filters}
          sheetTypeCode={sheetForPqc ? SHEET_TYPE : null}
          onApplyFilters={applyFilters}
        />
      </section>

      <div
        ref={splitRef}
        className={`po-board-split inspection-split inspection-standard-split${layout.orientation === 'column' ? ' is-stacked' : ''}`}
        style={{ ...split.style, ...layout.style }}
        data-left-collapsed={split.collapsed ? 'true' : undefined}
      >
        <PlanListPane
          head={
            <PaneListHead
              title={t.panes.plan}
              collapse={{ ...listCollapse, count: planList.data?.page.total }}
              action={
                <ListAddButton
                  label={t.actions.addPlanTarget}
                  disabled={createValues !== null}
                  onClick={() =>
                    guardMove(() => {
                      resetPlanEditing();
                      setCreateValues(emptyPlanFormValues());
                    })
                  }
                />
              }
            />
          }
          itemPartsOf={itemPartsOf}
          versionStatusOf={latestVersionStatusOf}
          autoRequestOf={
            autoRequestPlantId !== null && showsAutoRequestColumn(filters.inspectionTypeCode)
              ? autoRequestOf
              : null
          }
          plans={plans}
          isLoading={planList.isPending}
          appliedFilters={filters}
          onApplyFilters={applyFilters}
          pageView={pageView}
          pageMeta={planList.data?.page ?? { page, size: pageSize, total: 0 }}
          onChangePageSize={changePageSize}
          onChangePage={changePage}
          selectedPlanId={selectedPlanId}
          onSelect={(inspectionPlanId) => guardMove(() => handleSelectPlan(inspectionPlanId))}
          loadError={
            planList.isError ? (
              <LoadErrorBanner error={planList.error} onRetry={() => void planList.refetch()} />
            ) : null
          }
        />

        <PaneSplitter
          label={hubText.splitter}
          ratio={split.ratio}
          onChange={split.commit}
          onReset={split.reset}
          collapse={{ ...listCollapse, count: planList.data?.page.total }}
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

        <div className="inspection-standard-detail">{renderPlanPane()}</div>
      </div>

      {renderPlanCreateDialog()}

      {planAction !== null && (
        <PlanActionDialog
          open
          kind={planAction}
          onClose={() => {
            setPlanAction(null);
            planActionWrite.reset();
          }}
          onConfirm={() => {
            planActionWrite.write();
          }}
          isSaving={planActionWrite.isSaving}
          banner={
            <PlanActionBanner error={planActionWrite.error} onReload={handleReloadPlanDetail} />
          }
          target={
            planDetail.data === undefined
              ? null
              : {
                  name: planDetail.data.inspectionPlan.inspectionPlanName,
                  meta: planDetail.data.inspectionPlan.inspectionPlanCode,
                }
          }
        />
      )}

      {versionTransition !== null && (
        <VersionTransitionDialog
          open
          kind={versionTransition}
          onClose={() => {
            setVersionTransition(null);
            afterGuideSave.current = null;
            guideWrite.reset();
            confirmWrite.reset();
            obsoleteWrite.reset();
            discardWrite.reset();
          }}
          onConfirm={() => {
            if (versionTransition === 'confirm') saveGuideThen(() => confirmWrite.write(), false);
            else versionTransitionWrite.write();
          }}
          isSaving={versionTransitionWrite.isSaving || guideWrite.isSaving}
          banner={
            <PlanActionBanner
              error={
                versionTransitionWrite.error ??
                (versionTransition === 'confirm' ? guideWrite.error : null)
              }
            />
          }
          planVersion={
            versionDetail.data?.inspectionPlanVersion.planVersion ??
            versions.find((version) => version.inspectionPlanVersionId === selectedVersionId)
              ?.planVersion ??
            0
          }
          planLabel={
            planDetail.data === undefined
              ? ''
              : `${planDetail.data.inspectionPlan.inspectionPlanCode} · ${planDetail.data.inspectionPlan.inspectionPlanName}`
          }
        />
      )}
    </>
  );
};
