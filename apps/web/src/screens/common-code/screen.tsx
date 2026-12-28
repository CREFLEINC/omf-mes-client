import { AlertBanner, EmptyState, Icon, SkeletonText, useToast } from '@crefle/web-ui';
import type { ApiError, components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';

import { useApiClient } from '../../patterns/api-context';
import { DEPARTMENT_LIST_KEY } from '../../patterns/department-list';
import { CODE_VALUE_LIST_KEY } from '../../patterns/code-value-list';
import { HUB_ACTIONS_ID } from '../../patterns/hub-actions';
import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import { inPlant } from '../../patterns/master-data-plant';
import {
  SaveErrorBanner,
  codeLockMessage,
  requireIfMatch,
  useMasterWrite,
} from '../../patterns/master';
import { CodeGroupFormPane } from './code-group-form-pane';
import { CodeGroupListPane } from './code-group-list-pane';
import {
  codeGroupToFormValues,
  emptyCodeGroupFormValues,
  isSameCodeGroupValues,
  toCodeGroupCreate,
  toCodeGroupUpdate,
} from './code-group-mappers';
import {
  codeGroupDetailPath,
  codeGroupKeys,
  useCodeGroupDetail,
  useCodeGroupList,
} from './code-group-queries';
import { CODE_GROUP_FORM_FIELDS, validateCodeGroupForm } from './code-group-validation';
import { selectableOptions } from './code-options';
import { CodeValueSection } from './code-value-section';
import { DeactivateDialog } from './deactivate-dialog';
import { DepartmentFormPane } from './department-form-pane';
import { indexById, orderForGrouping, parentOptionsFor } from './department-hierarchy';
import { DepartmentListPane } from './department-list-pane';
import {
  departmentToFormValues,
  emptyDepartmentFormValues,
  isSameDepartmentValues,
  toDepartmentCreate,
  toDepartmentRows,
  toDepartmentUpdate,
} from './department-mappers';
import {
  departmentDetailPath,
  departmentKeys,
  useDepartmentDetail,
  useDepartmentList,
} from './department-queries';
import { DEPARTMENT_FORM_FIELDS, validateDepartmentForm } from './department-validation';
import {
  PARTNER_SELECT_KEY,
  SCOPE_KEYS,
  readCodeGroupFilters,
  readPage,
  readPartnerFilters,
  readScopedFilters,
  readSelectedId,
  readSize,
  type ListPageSize,
  toPartnerSearchParams,
  toScopedSearchParams,
  toSearchParams,
} from './filters';
import { LoadErrorBanner } from '../../patterns/load-error-banner';
import { DiscardDialog, LeaveGuard } from '../routing/leave-guard';
import {
  useActiveUserOptions,
  useBusinessUnitOptions,
  useDepartmentOptions,
  usePlantOptions,
  useProcessOptions,
  type LookupResult,
} from './lookups';
import { PartnerListPane } from './partner-list-pane';
import {
  isPartnerNotFound,
  partnerKeys,
  partnerRolesPath,
  usePartnerDetail,
  usePartnerList,
  usePartnerRoles,
} from './partner-queries';
import { PartnerRoleConfirmDialog } from './partner-role-confirm-dialog';
import {
  isSamePartnerRoleSelection,
  releasedPartnerRoles,
  toPartnerRoleChoices,
  toPartnerRoleDraft,
  toPartnerRolesPayload,
  togglePartnerRole,
  type PartnerRoleRow,
} from './partner-role-draft';
import { PartnerRolePane } from './partner-role-pane';
import { toPageView } from './pagination';
import {
  createQualificationDraft,
  isSameQualificationDrafts,
  removeQualificationDraft,
  toQualificationDrafts,
  toQualificationsPayload,
  upsertQualificationDraft,
  type QualificationDraft,
} from './qualification-draft';
import { QualificationFormDialog } from './qualification-form-dialog';
import { QualificationPane } from './qualification-pane';
import { COMMON_CODE_TABS, resolveTab, tabSearchParams } from './tabs';
import { WorkerDetailPane } from './worker-detail-pane';
import { WorkerListPane } from './worker-list-pane';
import {
  useWorkerDetail,
  useWorkerList,
  useWorkerQualifications,
  workerKeys,
  workerQualificationsPath,
} from './worker-queries';
import type {
  CodeGroupFilters,
  CodeGroupFormValues,
  DepartmentFormValues,
  PartnerFilters,
  ScopedFilters,
} from './types';
import './layout.css';
import { ListAddButton } from '../../patterns/po-board';

type CodeGroup = components['schemas']['CodeGroup'];
type CodeGroupDetailResponse = components['schemas']['CodeGroupDetailResponse'];
type Department = components['schemas']['Department'];
type DepartmentDetailResponse = components['schemas']['DepartmentDetailResponse'];
type WorkerQualificationListResponse = components['schemas']['WorkerQualificationListResponse'];

const t = messages.commonCode;
const leave = messages.common.unsavedLeave;

const ORIENTATION_KEY = 'omf-mes:common-code:split-orientation';

const ERP_PARTNER_LIST_KEY = ['erp-partner', 'list'] as const;

type CodeGroupFormSource = string | CodeGroupDetailResponse;

interface CodeGroupFormState {
  source: CodeGroupFormSource;
  baseline: CodeGroupFormValues;
  values: CodeGroupFormValues;
}

type DepartmentFormSource = string | DepartmentDetailResponse;

interface DepartmentFormState {
  source: DepartmentFormSource;
  baseline: DepartmentFormValues;
  values: DepartmentFormValues;
}

interface QualificationState {
  source: WorkerQualificationListResponse;
  baseline: QualificationDraft[];
  drafts: QualificationDraft[];
}

interface PartnerRoleState {
  source: PartnerRoleRow[];
  baseline: string[];
  selected: string[];
}

const STALE_TOKEN_CODE = 'STALE_TOKEN';

const toPartnerRoleSaveError = (error: ApiError | null): ApiError | null => {
  if (error === null || error.kind !== 'validation') return error;

  return {
    ...error,
    errors: error.errors.map((item) =>
      item.code === STALE_TOKEN_CODE
        ? { ...item, message: messages.commonCode.partnerRole.saveTokenUnavailable }
        : item,
    ),
  };
};

export const CommonCodeScreen = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  const tab = resolveTab(searchParams.get('tab'));
  const isCodeTab = tab.id === 'code';
  const isOrgTab = tab.id === 'org';
  const isWorkerTab = tab.id === 'worker';
  const isPartnerTab = tab.id === 'partner';

  const filters = useMemo<CodeGroupFilters>(
    () => readCodeGroupFilters(searchParams),
    [searchParams],
  );
  const page = readPage(searchParams);
  const size = readSize(searchParams);

  const isCreatingCodeGroup = isCodeTab && searchParams.get('new') === 'group';
  const selectedParam = isCodeTab ? readSelectedId(searchParams, 'grp') : null;
  const selectedCodeGroupId = isCreatingCodeGroup ? null : selectedParam;

  const currentCodeGroupIdRef = useRef<number | null>(selectedCodeGroupId);
  const isCreatingCodeGroupRef = useRef<boolean>(isCreatingCodeGroup);

  currentCodeGroupIdRef.current = selectedCodeGroupId;
  isCreatingCodeGroupRef.current = isCreatingCodeGroup;

  const codeGroupList = useCodeGroupList(filters, page, size, isCodeTab);
  const codeGroups = codeGroupList.data?.items ?? [];

  const codeGroupPageView = toPageView(
    codeGroupList.data?.page ?? { page, size: 0, total: 0 },
    codeGroups.length,
  );

  const codeGroupDetail = useCodeGroupDetail(selectedParam);

  const codeValueIncludeInactive = searchParams.get('vinactive') === '1';
  const codeValuePage = readPage(searchParams, 'vpage');
  const selectedCodeValueId = readSelectedId(searchParams, 'val');
  const isCreatingCodeValue = searchParams.get('new') === 'value' && selectedCodeGroupId !== null;

  const [formState, setFormState] = useState<CodeGroupFormState | null>(null);

  const [createDraftSession, setCreateDraftSession] = useState(0);

  const currentCreateDraftSessionRef = useRef<number>(createDraftSession);

  currentCreateDraftSessionRef.current = createDraftSession;

  const codeGroupFormSource: CodeGroupFormSource | null = isCreatingCodeGroup
    ? 'create:group'
    : (codeGroupDetail.data ?? null);

  if (codeGroupFormSource === null) {
    if (formState !== null) setFormState(null);
  } else if (formState?.source !== codeGroupFormSource) {
    const isCreateDraft = typeof codeGroupFormSource === 'string';
    const seeded = isCreateDraft
      ? emptyCodeGroupFormValues()
      : codeGroupToFormValues(codeGroupFormSource.codeGroup);
    setFormState({ source: codeGroupFormSource, baseline: seeded, values: seeded });
    if (isCreateDraft) setCreateDraftSession((session) => session + 1);
  }

  const isCodeGroupDirty =
    formState !== null && !isSameCodeGroupValues(formState.values, formState.baseline);
  const [isCodeValueDirty, setIsCodeValueDirty] = useState(false);

  const [codeGroupFieldErrors, setCodeGroupFieldErrors] = useState<Record<string, string>>({});

  const [isDeactivateOpen, setIsDeactivateOpen] = useState(false);

  const patchSearchParams = (patch: (next: URLSearchParams) => void) => {
    const next = new URLSearchParams(searchParams);
    patch(next);

    if (next.toString() === searchParams.toString()) return;

    setSearchParams(next);
  };

  const resetIfIdle = (write: { isSaving: boolean; reset: () => void }): void => {
    if (write.isSaving) return;

    write.reset();
  };

  const selectCodeGroup = (codeGroupId: number) => {
    patchSearchParams((next) => {
      next.set('grp', String(codeGroupId));
      next.delete('val');
      next.delete('vpage');
      next.delete('new');
    });
  };

  const codeGroupWrite = useMasterWrite<CodeGroupFormValues, CodeGroup>({
    request: (values, headers) =>
      client.PUT('/mdm/code-groups/{codeGroupId}', {
        params: {
          path: { codeGroupId: selectedCodeGroupId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
        body: toCodeGroupUpdate(values),
      }),
    etagPath: selectedCodeGroupId === null ? null : codeGroupDetailPath(selectedCodeGroupId),
    invalidateKeys: [codeGroupKeys.all],
    knownFields: CODE_GROUP_FORM_FIELDS,
    onSuccess: (saved) => {
      toast.show({ variant: 'success', description: messages.common.saved });

      if (selectedCodeGroupId !== currentCodeGroupIdRef.current) return;

      setCodeGroupFieldErrors({});
      const next = codeGroupToFormValues(saved);
      setFormState((prev) => (prev === null ? prev : { ...prev, baseline: next, values: next }));
    },
  });

  const codeGroupCreateWrite = useMasterWrite<CodeGroupFormValues, CodeGroup>({
    request: (values, headers) =>
      client.POST('/mdm/code-groups', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body: toCodeGroupCreate(values),
      }),
    etagPath: null,
    invalidateKeys: [codeGroupKeys.all],
    knownFields: CODE_GROUP_FORM_FIELDS,
    onSuccess: (saved) => {
      toast.show({ variant: 'success', description: messages.common.created });

      const isSameCreateDraft =
        isCreatingCodeGroupRef.current &&
        createDraftSession === currentCreateDraftSessionRef.current;

      if (!isSameCreateDraft) return;

      setCodeGroupFieldErrors({});
      selectCodeGroup(saved.codeGroupId);
    },
  });

  const codeGroupDeactivateWrite = useMasterWrite<void, CodeGroup>({
    request: (_variables, headers) =>
      client.POST('/mdm/code-groups/{codeGroupId}:deactivate', {
        params: {
          path: { codeGroupId: selectedCodeGroupId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
      }),
    etagPath: selectedCodeGroupId === null ? null : codeGroupDetailPath(selectedCodeGroupId),
    invalidateKeys: [codeGroupKeys.all, CODE_VALUE_LIST_KEY],
    knownFields: [],
    onSuccess: () => {
      setIsDeactivateOpen(false);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const activeCodeGroupWrite = isCreatingCodeGroup ? codeGroupCreateWrite : codeGroupWrite;

  const [codeGroupWriteTargetId, setCodeGroupWriteTargetId] = useState<number | null>(null);

  const isCodeGroupWriteMine = codeGroupWriteTargetId === selectedCodeGroupId;

  const [codeGroupCreateWriteSession, setCodeGroupCreateWriteSession] = useState<number | null>(
    null,
  );

  const isCodeGroupCreateWriteMine = codeGroupCreateWriteSession === createDraftSession;

  const isCodeGroupLocked = codeGroupWrite.isSaving || codeGroupCreateWrite.isSaving;

  const writeCodeGroup = (values: CodeGroupFormValues): void => {
    if (isCodeGroupLocked) return;

    setCodeGroupWriteTargetId(selectedCodeGroupId);
    setCodeGroupCreateWriteSession(createDraftSession);
    activeCodeGroupWrite.write(values);
  };

  const resetCodeGroupEditing = () => {
    resetIfIdle(codeGroupWrite);
    resetIfIdle(codeGroupCreateWrite);
    resetIfIdle(codeGroupDeactivateWrite);
    setIsDeactivateOpen(false);
    setFormState(null);
    setCodeGroupFieldErrors({});
  };

  const applyFilters = (next: CodeGroupFilters) => {
    resetCodeGroupEditing();
    setSearchParams(toSearchParams(tab.id, next, 1, size));
  };

  const changeCodeGroupPage = (nextPage: number) => {
    resetCodeGroupEditing();
    setSearchParams(toSearchParams(tab.id, filters, nextPage, size));
  };

  const changeCodeGroupPageSize = (nextSize: ListPageSize) => {
    resetCodeGroupEditing();
    setSearchParams(toSearchParams(tab.id, filters, 1, nextSize));
  };

  const handleSelectCodeGroup = (codeGroupId: number) => {
    resetCodeGroupEditing();
    if (codeGroupId === selectedCodeGroupId) {
      patchSearchParams((next) => {
        next.delete('grp');
        next.delete('val');
        next.delete('vpage');
      });
      return;
    }
    selectCodeGroup(codeGroupId);
  };

  const handleAddCodeGroup = () => {
    resetCodeGroupEditing();

    patchSearchParams((next) => {
      next.set('new', 'group');
    });
  };

  const closeCodeGroupCreateForm = () => {
    resetIfIdle(codeGroupCreateWrite);
    setCodeGroupFieldErrors({});

    patchSearchParams((next) => {
      next.delete('new');
    });
  };

  const clearCodeValueCreating = (next: URLSearchParams) => {
    if (next.get('new') === 'value') next.delete('new');
  };

  const selectCodeValue = (codeValueId: number) => {
    patchSearchParams((next) => {
      if (next.get('val') === String(codeValueId)) {
        next.delete('val');
        return;
      }
      next.set('val', String(codeValueId));
      clearCodeValueCreating(next);
    });
  };

  const openCodeValueCreate = () => {
    patchSearchParams((next) => {
      next.set('new', 'value');
    });
  };

  const closeCodeValueCreate = () => {
    patchSearchParams(clearCodeValueCreating);
  };

  const changeCodeValueIncludeInactive = (includeInactive: boolean) => {
    patchSearchParams((next) => {
      if (includeInactive) {
        next.set('vinactive', '1');
      } else {
        next.delete('vinactive');
      }

      next.delete('val');
      next.delete('vpage');
      clearCodeValueCreating(next);
    });
  };

  const changeCodeValuePage = (nextPage: number) => {
    patchSearchParams((next) => {
      if (nextPage > 1) {
        next.set('vpage', String(nextPage));
      } else {
        next.delete('vpage');
      }

      next.delete('val');
      clearCodeValueCreating(next);
    });
  };

  const departmentFilters = useMemo(
    () => readScopedFilters(searchParams, SCOPE_KEYS.businessUnit),
    [searchParams],
  );

  const isCreatingDepartment = isOrgTab && searchParams.get('new') === 'dept';
  const selectedDepartmentParam = isOrgTab ? readSelectedId(searchParams, 'dep') : null;
  const selectedDepartmentId = isCreatingDepartment ? null : selectedDepartmentParam;

  const currentDepartmentIdRef = useRef<number | null>(selectedDepartmentId);
  const isCreatingDepartmentRef = useRef<boolean>(isCreatingDepartment);

  currentDepartmentIdRef.current = selectedDepartmentId;
  isCreatingDepartmentRef.current = isCreatingDepartment;

  const departmentList = useDepartmentList(departmentFilters, page, size, isOrgTab);

  const departmentRows = useMemo(
    () => toDepartmentRows(departmentList.data?.items ?? []),
    [departmentList.data],
  );
  const departmentById = useMemo(() => indexById(departmentRows), [departmentRows]);
  const orderedDepartments = useMemo(
    () => orderForGrouping(departmentRows, departmentById),
    [departmentRows, departmentById],
  );

  const departmentPageView = toPageView(
    departmentList.data?.page ?? { page, size: 0, total: 0 },
    departmentRows.length,
  );

  const departmentDetail = useDepartmentDetail(selectedDepartmentParam);

  const isDepartmentFormOpen = isCreatingDepartment || selectedDepartmentId !== null;

  const businessUnitOptions = useBusinessUnitOptions(isOrgTab);
  const departmentOptions = useDepartmentOptions(isOrgTab && isDepartmentFormOpen);

  const renderOptionsNotice = (lookups: LookupResult[]): ReactNode => {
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
  };

  const renderOptionsNote = (lookups: LookupResult[]): ReactNode => {
    const text = lookups.some((lookup) => lookup.isError)
      ? t.optionsLoadFailed
      : lookups.some((lookup) => lookup.truncated)
        ? t.optionsTruncated
        : null;
    if (text === null) return null;

    return (
      <p
        className="iqc-inspection-action-note common-code-heading-note"
        data-tone="warning"
        role="note"
      >
        <Icon name="warning" size={14} aria-hidden />
        {text}
      </p>
    );
  };

  const handleSelectDepartment = (departmentId: number) => {
    patchSearchParams((next) => {
      next.set('dep', String(departmentId));
      next.delete('new');
    });
  };

  const [departmentFormState, setDepartmentFormState] = useState<DepartmentFormState | null>(null);

  const [departmentCreateDraftSession, setDepartmentCreateDraftSession] = useState(0);

  const currentDepartmentCreateDraftSessionRef = useRef<number>(departmentCreateDraftSession);

  currentDepartmentCreateDraftSessionRef.current = departmentCreateDraftSession;

  const departmentFormSource: DepartmentFormSource | null = isCreatingDepartment
    ? 'create:department'
    : (departmentDetail.data ?? null);

  if (departmentFormSource === null) {
    if (departmentFormState !== null) setDepartmentFormState(null);
  } else if (departmentFormState?.source !== departmentFormSource) {
    const isCreateDraft = typeof departmentFormSource === 'string';
    const seeded = isCreateDraft
      ? emptyDepartmentFormValues()
      : departmentToFormValues(departmentFormSource.department);
    setDepartmentFormState({ source: departmentFormSource, baseline: seeded, values: seeded });
    if (isCreateDraft) setDepartmentCreateDraftSession((session) => session + 1);
  }

  const isDepartmentDirty =
    departmentFormState !== null &&
    !isSameDepartmentValues(departmentFormState.values, departmentFormState.baseline);

  const [departmentFieldErrors, setDepartmentFieldErrors] = useState<Record<string, string>>({});
  const [isDepartmentDeactivateOpen, setIsDepartmentDeactivateOpen] = useState(false);

  const departmentWrite = useMasterWrite<DepartmentFormValues, Department>({
    request: (values, headers) =>
      client.PUT('/mdm/departments/{departmentId}', {
        params: {
          path: { departmentId: selectedDepartmentId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
        body: toDepartmentUpdate(values),
      }),
    etagPath: selectedDepartmentId === null ? null : departmentDetailPath(selectedDepartmentId),
    invalidateKeys: [departmentKeys.all, DEPARTMENT_LIST_KEY],
    knownFields: DEPARTMENT_FORM_FIELDS,
    onSuccess: (saved) => {
      toast.show({ variant: 'success', description: messages.common.saved });

      if (selectedDepartmentId !== currentDepartmentIdRef.current) return;

      setDepartmentFieldErrors({});
      const next = departmentToFormValues(saved);
      setDepartmentFormState((prev) =>
        prev === null ? prev : { ...prev, baseline: next, values: next },
      );
    },
  });

  const departmentCreateWrite = useMasterWrite<DepartmentFormValues, Department>({
    request: (values, headers) =>
      client.POST('/mdm/departments', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body: toDepartmentCreate(values),
      }),
    etagPath: null,
    invalidateKeys: [departmentKeys.all, DEPARTMENT_LIST_KEY],
    knownFields: DEPARTMENT_FORM_FIELDS,
    onSuccess: (saved) => {
      toast.show({ variant: 'success', description: messages.common.created });

      const isSameCreateDraft =
        isCreatingDepartmentRef.current &&
        departmentCreateDraftSession === currentDepartmentCreateDraftSessionRef.current;

      if (!isSameCreateDraft) return;

      setDepartmentFieldErrors({});
      handleSelectDepartment(saved.departmentId);
    },
  });

  const departmentDeactivateWrite = useMasterWrite<void, Department>({
    request: (_variables, headers) =>
      client.POST('/mdm/departments/{departmentId}:deactivate', {
        params: {
          path: { departmentId: selectedDepartmentId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
      }),
    etagPath: selectedDepartmentId === null ? null : departmentDetailPath(selectedDepartmentId),
    invalidateKeys: [departmentKeys.all, DEPARTMENT_LIST_KEY],
    knownFields: [],
    onSuccess: () => {
      setIsDepartmentDeactivateOpen(false);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const activeDepartmentWrite = isCreatingDepartment ? departmentCreateWrite : departmentWrite;

  const [departmentWriteTargetId, setDepartmentWriteTargetId] = useState<number | null>(null);

  const isDepartmentWriteMine = departmentWriteTargetId === selectedDepartmentId;

  const [departmentCreateWriteSession, setDepartmentCreateWriteSession] = useState<number | null>(
    null,
  );

  const isDepartmentCreateWriteMine = departmentCreateWriteSession === departmentCreateDraftSession;

  const isDepartmentLocked = departmentWrite.isSaving || departmentCreateWrite.isSaving;

  const writeDepartment = (values: DepartmentFormValues): void => {
    if (isDepartmentLocked) return;

    setDepartmentWriteTargetId(selectedDepartmentId);
    setDepartmentCreateWriteSession(departmentCreateDraftSession);
    activeDepartmentWrite.write(values);
  };

  const resetDepartmentEditing = () => {
    resetIfIdle(departmentWrite);
    resetIfIdle(departmentCreateWrite);
    resetIfIdle(departmentDeactivateWrite);
    setIsDepartmentDeactivateOpen(false);
    setDepartmentFormState(null);
    setDepartmentFieldErrors({});
  };

  const applyDepartmentFilters = (next: ScopedFilters) => {
    resetDepartmentEditing();
    setSearchParams(toScopedSearchParams(tab.id, SCOPE_KEYS.businessUnit, next, 1, size));
  };

  const changeDepartmentPage = (nextPage: number) => {
    resetDepartmentEditing();
    setSearchParams(
      toScopedSearchParams(tab.id, SCOPE_KEYS.businessUnit, departmentFilters, nextPage, size),
    );
  };

  const changeDepartmentPageSize = (nextSize: ListPageSize) => {
    resetDepartmentEditing();
    setSearchParams(
      toScopedSearchParams(tab.id, SCOPE_KEYS.businessUnit, departmentFilters, 1, nextSize),
    );
  };

  const handleSelectDepartmentRow = (departmentId: number) => {
    resetDepartmentEditing();
    if (departmentId === selectedDepartmentId) {
      patchSearchParams((next) => {
        next.delete('dep');
      });
      return;
    }
    handleSelectDepartment(departmentId);
  };

  const handleAddDepartment = () => {
    resetDepartmentEditing();

    patchSearchParams((next) => {
      next.set('new', 'dept');
    });
  };

  const closeDepartmentCreateForm = () => {
    resetIfIdle(departmentCreateWrite);
    setDepartmentFieldErrors({});

    patchSearchParams((next) => {
      if (next.get('new') === 'dept') next.delete('new');
    });
  };

  const changeDepartmentValues = (patch: Partial<DepartmentFormValues>) => {
    setDepartmentFormState((prev) =>
      prev === null ? prev : { ...prev, values: { ...prev.values, ...patch } },
    );

    for (const field of Object.keys(patch)) {
      activeDepartmentWrite.clearFieldError(field);
      setDepartmentFieldErrors((prev) => {
        if (!(field in prev)) return prev;
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleSaveDepartment = () => {
    if (departmentFormState === null) return;

    const errors = validateDepartmentForm(departmentFormState.values);
    setDepartmentFieldErrors(errors);

    if (Object.keys(errors).length > 0) return;

    writeDepartment(departmentFormState.values);
  };

  const reloadDepartmentDetail = () => {
    resetIfIdle(departmentWrite);
    resetIfIdle(departmentDeactivateWrite);
    setDepartmentFieldErrors({});
    setDepartmentFormState(null);
    void departmentDetail.refetch();
  };

  const workerFilters = useMemo(
    () => readScopedFilters(searchParams, SCOPE_KEYS.department),
    [searchParams],
  );

  const selectedWorkerId = isWorkerTab ? readSelectedId(searchParams, 'wkr') : null;

  const workerList = useWorkerList(workerFilters, page, size, isWorkerTab);
  const workers = workerList.data?.items ?? [];

  const workerPageView = toPageView(
    workerList.data?.page ?? { page, size: 0, total: 0 },
    workers.length,
  );

  const workerDetail = useWorkerDetail(selectedWorkerId);

  const workerDepartmentOptions = useDepartmentOptions(isWorkerTab);
  const workerBusinessUnits = useBusinessUnitOptions(isOrgTab || selectedWorkerId !== null);
  const plantOptions = usePlantOptions(selectedWorkerId !== null);

  const qualificationList = useWorkerQualifications(selectedWorkerId);
  const processOptions = useProcessOptions(selectedWorkerId !== null);
  const certifierOptions = useActiveUserOptions(selectedWorkerId !== null);

  const certifierDisabledReason = certifierOptions.isError
    ? messages.commonCode.qualification.actionReasons.certifierLookupFailed
    : certifierOptions.isLoading
      ? messages.commonCode.qualification.actionReasons.certifierLookupLoading
      : certifierOptions.entries.length === 0
        ? messages.commonCode.qualification.actionReasons.certifierLookupEmpty
        : undefined;

  const [qualificationState, setQualificationState] = useState<QualificationState | null>(null);

  const qualificationSource = qualificationList.data ?? null;

  if (qualificationSource === null) {
    if (qualificationState !== null) setQualificationState(null);
  } else if (qualificationState?.source !== qualificationSource) {
    const seeded = toQualificationDrafts(qualificationSource.items);
    setQualificationState({ source: qualificationSource, baseline: seeded, drafts: seeded });
  }

  const qualificationDrafts = qualificationState?.drafts ?? [];
  const isQualificationDirty =
    qualificationState !== null &&
    !isSameQualificationDrafts(qualificationState.drafts, qualificationState.baseline);

  const [editingQualification, setEditingQualification] = useState<QualificationDraft | null>(null);
  const [isEditingNewQualification, setIsEditingNewQualification] = useState(false);

  const qualificationWrite = useMasterWrite<QualificationDraft[], WorkerQualificationListResponse>({
    request: (drafts, headers) =>
      client.PUT('/mdm/workers/{workerId}/qualifications', {
        params: {
          path: { workerId: selectedWorkerId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': requireIfMatch(headers),
          },
        },
        body: { qualifications: toQualificationsPayload(drafts) },
      }),
    etagPath: selectedWorkerId === null ? null : workerQualificationsPath(selectedWorkerId),
    invalidateKeys: [workerKeys.all],
    knownFields: [],
    onSuccess: (saved) => {
      queryClient.setQueryData(workerKeys.qualifications(selectedWorkerId ?? 0), saved);
      setQualificationState(null);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const [qualificationWriteTargetId, setQualificationWriteTargetId] = useState<number | null>(null);

  const isQualificationWriteMine = qualificationWriteTargetId === selectedWorkerId;

  const writeQualifications = (drafts: QualificationDraft[]): void => {
    if (qualificationWrite.isSaving) return;

    setQualificationWriteTargetId(selectedWorkerId);
    qualificationWrite.write(drafts);
  };

  const isQualificationLocked = qualificationWrite.isSaving;

  const resetQualificationEditing = () => {
    resetIfIdle(qualificationWrite);
    setEditingQualification(null);
    setQualificationState(null);
  };

  const handleSelectWorker = (workerId: number) => {
    resetQualificationEditing();

    patchSearchParams((next) => {
      if (workerId === selectedWorkerId) next.delete('wkr');
      else next.set('wkr', String(workerId));
    });
  };

  const applyWorkerFilters = (next: ScopedFilters) => {
    resetQualificationEditing();
    setSearchParams(toScopedSearchParams(tab.id, SCOPE_KEYS.department, next, 1, size));
  };

  const changeWorkerPage = (nextPage: number) => {
    resetQualificationEditing();
    setSearchParams(
      toScopedSearchParams(tab.id, SCOPE_KEYS.department, workerFilters, nextPage, size),
    );
  };

  const changeWorkerPageSize = (nextSize: ListPageSize) => {
    resetQualificationEditing();
    setSearchParams(
      toScopedSearchParams(tab.id, SCOPE_KEYS.department, workerFilters, 1, nextSize),
    );
  };

  const changeQualificationDrafts = (
    next: (drafts: QualificationDraft[]) => QualificationDraft[],
  ) => {
    setQualificationState((prev) =>
      prev === null ? prev : { ...prev, drafts: next(prev.drafts) },
    );
  };

  const openQualificationDialog = (draft: QualificationDraft, isNew: boolean) => {
    resetIfIdle(qualificationWrite);
    setIsEditingNewQualification(isNew);
    setEditingQualification(draft);
  };

  const handleSaveQualifications = () => {
    if (qualificationState === null) return;

    writeQualifications(qualificationState.drafts);
  };

  const partnerFilters = useMemo<PartnerFilters>(
    () => readPartnerFilters(searchParams),
    [searchParams],
  );

  const selectedPartnerId = isPartnerTab ? readSelectedId(searchParams, PARTNER_SELECT_KEY) : null;

  const partnerList = usePartnerList(partnerFilters, page, size, isPartnerTab);
  const partners = partnerList.data?.items ?? [];

  const partnerPageView = toPageView(
    partnerList.data?.page ?? { page, size: 0, total: 0 },
    partners.length,
  );

  const partnerDetail = usePartnerDetail(selectedPartnerId, isPartnerTab);

  const partnerRoles = usePartnerRoles(selectedPartnerId);

  const [partnerRoleState, setPartnerRoleState] = useState<PartnerRoleState | null>(null);

  const partnerRoleSource = partnerRoles.data ?? null;

  if (partnerRoleSource === null) {
    if (partnerRoleState !== null) setPartnerRoleState(null);
  } else if (partnerRoleState?.source !== partnerRoleSource) {
    const seeded = toPartnerRoleDraft(partnerRoleSource);
    setPartnerRoleState({ source: partnerRoleSource, baseline: seeded, selected: seeded });
  }

  const partnerRoleChoices =
    partnerRoleState === null
      ? []
      : toPartnerRoleChoices(partnerRoleState.source, partnerRoleState.selected);

  const isPartnerRoleDirty =
    partnerRoleState !== null &&
    !isSamePartnerRoleSelection(partnerRoleState.selected, partnerRoleState.baseline);

  const releasedRoles =
    partnerRoleState === null
      ? []
      : releasedPartnerRoles(partnerRoleState.source, partnerRoleState.selected);

  const [isPartnerRoleConfirmOpen, setIsPartnerRoleConfirmOpen] = useState(false);

  const partnerRoleWrite = useMasterWrite<readonly string[], PartnerRoleRow[]>({
    request: (selected, headers) => {
      const ifMatch = headers['If-Match'];

      if (selectedPartnerId === null || ifMatch === undefined) {
        throw new Error('잠금 토큰 없이 거래처 역할을 저장하지 않습니다.');
      }

      return client.PUT('/mdm/partners/{partnerId}/roles', {
        params: {
          path: { partnerId: selectedPartnerId },
          header: { 'Idempotency-Key': headers['Idempotency-Key'], 'If-Match': ifMatch },
        },
        body: toPartnerRolesPayload(partnerRoleState?.source ?? [], selected),
      });
    },
    etagPath: selectedPartnerId === null ? null : partnerRolesPath(selectedPartnerId),
    invalidateKeys: [
      partnerKeys.roles(selectedPartnerId ?? 0),
      [...ERP_PARTNER_LIST_KEY, selectedPartnerId ?? 0],
    ],
    knownFields: [],
    onSuccess: (saved) => {
      queryClient.setQueryData(partnerKeys.roles(selectedPartnerId ?? 0), saved);
      setPartnerRoleState(null);
      setIsPartnerRoleConfirmOpen(false);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const [roleWriteTargetId, setRoleWriteTargetId] = useState<number | null>(null);

  const isRoleWriteMine = roleWriteTargetId === selectedPartnerId;

  const writePartnerRoles = (selected: readonly string[]) => {
    if (partnerRoleWrite.isSaving) return;

    setRoleWriteTargetId(selectedPartnerId);
    partnerRoleWrite.write(selected);
  };

  const isPartnerRoleLocked = partnerRoleWrite.isSaving;

  const resetPartnerRoleEditing = () => {
    resetIfIdle(partnerRoleWrite);
    setIsPartnerRoleConfirmOpen(false);
    setPartnerRoleState(null);
  };

  const reloadPartnerRoles = () => {
    resetPartnerRoleEditing();
    void partnerRoles.refetch();
  };

  const handleSelectPartner = (partnerId: number) => {
    resetPartnerRoleEditing();

    patchSearchParams((next) => {
      if (partnerId === selectedPartnerId) next.delete(PARTNER_SELECT_KEY);
      else next.set(PARTNER_SELECT_KEY, String(partnerId));
    });
  };

  const applyPartnerFilters = (next: PartnerFilters) => {
    resetPartnerRoleEditing();
    setSearchParams(toPartnerSearchParams(tab.id, next, 1, size));
  };

  const changePartnerPage = (nextPage: number) => {
    resetPartnerRoleEditing();
    setSearchParams(toPartnerSearchParams(tab.id, partnerFilters, nextPage, size));
  };

  const changePartnerPageSize = (nextSize: ListPageSize) => {
    resetPartnerRoleEditing();
    setSearchParams(toPartnerSearchParams(tab.id, partnerFilters, 1, nextSize));
  };

  const togglePartnerRoleChoice = (roleTypeCode: string) => {
    setPartnerRoleState((prev) =>
      prev === null ? prev : { ...prev, selected: togglePartnerRole(prev.selected, roleTypeCode) },
    );
  };

  const handleSavePartnerRoles = () => {
    if (partnerRoleState === null) return;
    if (isPartnerRoleLocked) return;

    if (releasedRoles.length > 0) {
      setIsPartnerRoleConfirmOpen(true);
      return;
    }

    writePartnerRoles(partnerRoleState.selected);
  };

  const confirmSavePartnerRoles = () => {
    if (partnerRoleState === null) return;

    writePartnerRoles(partnerRoleState.selected);
  };

  const hasUnsavedChanges =
    isCodeGroupDirty ||
    isCodeValueDirty ||
    isDepartmentDirty ||
    isQualificationDirty ||
    isPartnerRoleDirty;

  const [pendingSwitch, setPendingSwitch] = useState<(() => void) | null>(null);

  const isCodeGroupSwitchDirty = (isCodeGroupDirty && !isCodeGroupLocked) || isCodeValueDirty;
  const isDepartmentSwitchDirty = isDepartmentDirty && !isDepartmentLocked;
  const isQualificationSwitchDirty = isQualificationDirty && !isQualificationLocked;
  const isPartnerRoleSwitchDirty = isPartnerRoleDirty && !isPartnerRoleLocked;

  const confirmSwitch = (isDirty: boolean, action: () => void) => {
    if (!isDirty) {
      action();
      return;
    }
    setPendingSwitch(() => action);
  };

  const guarded =
    <A extends unknown[]>(isDirty: boolean, action: (...args: A) => void) =>
    (...args: A) => {
      confirmSwitch(isDirty, () => action(...args));
    };

  const changeTab = (value: string) => {
    const isDirty =
      isCodeGroupSwitchDirty ||
      isDepartmentSwitchDirty ||
      isQualificationSwitchDirty ||
      isPartnerRoleSwitchDirty;
    confirmSwitch(isDirty, () => {
      resetCodeGroupEditing();
      resetDepartmentEditing();
      resetQualificationEditing();
      resetPartnerRoleEditing();
      setSearchParams(tabSearchParams(value));
    });
  };

  const changeCodeGroupValues = (patch: Partial<CodeGroupFormValues>) => {
    setFormState((prev) =>
      prev === null ? prev : { ...prev, values: { ...prev.values, ...patch } },
    );

    for (const field of Object.keys(patch)) {
      activeCodeGroupWrite.clearFieldError(field);
      setCodeGroupFieldErrors((prev) => {
        if (!(field in prev)) return prev;
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleSaveCodeGroup = () => {
    if (formState === null) return;

    const errors = validateCodeGroupForm(formState.values);
    setCodeGroupFieldErrors(errors);

    if (Object.keys(errors).length > 0) return;

    writeCodeGroup(formState.values);
  };

  const reloadCodeGroupDetail = () => {
    resetIfIdle(codeGroupWrite);
    resetIfIdle(codeGroupDeactivateWrite);
    setCodeGroupFieldErrors({});
    setFormState(null);
    void codeGroupDetail.refetch();
  };

  const deactivateDisabledReason =
    codeGroupDetail.data?.codeGroup.isActive === false
      ? t.actionReasons.deactivateAlreadyDone(t.targets.codeGroup)
      : null;

  const codeGroupEmptyPane = (
    <section className="pane" aria-label={t.panes.codeGroupForm}>
      <EmptyState
        size="sm"
        className="users-roles-pick-empty"
        icon={
          <span className="inspection-standard-empty-icon">
            <Icon name="category" size={20} />
          </span>
        }
        title={t.codeGroup.empty.notSelected}
        description={t.codeGroup.empty.notSelectedDescription}
      />
    </section>
  );

  const renderCodeGroupPaneBehindCreate = (): ReactNode => {
    if (selectedParam === null || codeGroupDetail.data === undefined) return codeGroupEmptyPane;

    return (
      <CodeGroupFormPane
        mode="edit"
        values={codeGroupToFormValues(codeGroupDetail.data.codeGroup)}
        onChange={() => undefined}
        fieldErrors={{}}
        banner={null}
        codeLockReason={codeLockMessage(codeGroupDetail.data.editability)}
        deactivateDisabledReason={deactivateDisabledReason}
        isDirty={false}
        isLocked={isCodeGroupLocked}
        isSaving={false}
        onSave={() => undefined}
        onCancel={() => undefined}
        onDeactivate={() => undefined}
      />
    );
  };

  const renderCodeGroupFormPane = (): ReactNode => {
    if (isCreatingCodeGroup) {
      if (formState === null) return null;

      return (
        <>
          {renderCodeGroupPaneBehindCreate()}
          <CodeGroupFormPane
            mode="create"
            values={formState.values}
            onChange={changeCodeGroupValues}
            fieldErrors={{
              ...(isCodeGroupCreateWriteMine ? codeGroupCreateWrite.fieldErrors : {}),
              ...codeGroupFieldErrors,
            }}
            banner={
              isCodeGroupCreateWriteMine ? (
                <SaveErrorBanner error={codeGroupCreateWrite.error} />
              ) : null
            }
            codeLockReason={null}
            deactivateDisabledReason={null}
            isDirty={isCodeGroupDirty}
            isLocked={isCodeGroupLocked}
            isSaving={isCodeGroupCreateWriteMine && codeGroupCreateWrite.isSaving}
            onSave={handleSaveCodeGroup}
            onCancel={closeCodeGroupCreateForm}
            onDeactivate={() => undefined}
          />
        </>
      );
    }

    if (selectedCodeGroupId === null) return codeGroupEmptyPane;

    if (codeGroupDetail.isError) {
      return (
        <LoadErrorBanner
          error={codeGroupDetail.error}
          onRetry={() => void codeGroupDetail.refetch()}
        />
      );
    }

    if (codeGroupDetail.data === undefined || formState === null) {
      return (
        <div role="status" aria-label={t.loading.codeGroupDetail}>
          <SkeletonText lines={4} />
        </div>
      );
    }

    return (
      <CodeGroupFormPane
        mode="edit"
        values={formState.values}
        onChange={changeCodeGroupValues}
        fieldErrors={{
          ...(isCodeGroupWriteMine ? codeGroupWrite.fieldErrors : {}),
          ...codeGroupFieldErrors,
        }}
        banner={
          isCodeGroupWriteMine ? (
            <SaveErrorBanner error={codeGroupWrite.error} onReload={reloadCodeGroupDetail} />
          ) : null
        }
        codeLockReason={codeLockMessage(codeGroupDetail.data.editability)}
        deactivateDisabledReason={deactivateDisabledReason}
        isDirty={isCodeGroupDirty}
        isLocked={isCodeGroupLocked}
        isSaving={isCodeGroupWriteMine && codeGroupWrite.isSaving}
        onSave={handleSaveCodeGroup}
        onCancel={() => {
          setCodeGroupFieldErrors({});
          resetIfIdle(codeGroupWrite);
          setFormState((prev) => (prev === null ? prev : { ...prev, values: prev.baseline }));
        }}
        onDeactivate={() => {
          resetIfIdle(codeGroupDeactivateWrite);
          setIsDeactivateOpen(true);
        }}
      />
    );
  };

  const codeTabContent = (
    <CodeGroupListPane
      codeGroups={codeGroups}
      isLoading={codeGroupList.isPending}
      appliedFilters={filters}
      onApplyFilters={guarded(isCodeGroupSwitchDirty, applyFilters)}
      pageView={codeGroupPageView}
      pageMeta={codeGroupList.data?.page ?? null}
      onChangePage={guarded(isCodeGroupSwitchDirty, changeCodeGroupPage)}
      onChangePageSize={guarded(isCodeGroupSwitchDirty, changeCodeGroupPageSize)}
      selectedCodeGroupId={selectedParam}
      onSelect={(codeGroupId) => {
        confirmSwitch(isCodeGroupSwitchDirty, () => handleSelectCodeGroup(codeGroupId));
      }}
      loadError={
        codeGroupList.isError ? (
          <LoadErrorBanner
            error={codeGroupList.error}
            onRetry={() => void codeGroupList.refetch()}
          />
        ) : null
      }
      layout={({ filter, list }) => (
        <ListDetailWorkspace
          storageKey="omf-mes:common-code:code"
          orientationKey={ORIENTATION_KEY}
          filter={{ label: messages.common.paneList.filter, content: filter }}
          list={{
            label: t.panes.codeGroup,
            title: t.panes.codeGroup,
            count: codeGroupList.data?.page.total,
            add: (
              <ListAddButton
                label={t.actions.addCodeGroupTarget}
                disabled={isCreatingCodeGroup}
                onClick={guarded(isCodeGroupSwitchDirty, handleAddCodeGroup)}
              />
            ),
            content: list,
          }}
          detail={{
            label: t.panes.detail,
            className: 'common-code-detail',
            content: (
              <>
                <div className="pane-stack">
                  {renderCodeGroupFormPane()}

                  {selectedParam !== null && (
                    <CodeValueSection
                      codeGroupId={selectedParam}
                      selectedCodeValueId={selectedCodeValueId}
                      onSelectCodeValue={selectCodeValue}
                      isCreating={isCreatingCodeValue}
                      onOpenCreate={openCodeValueCreate}
                      onCloseCreate={closeCodeValueCreate}
                      includeInactive={codeValueIncludeInactive}
                      onIncludeInactiveChange={changeCodeValueIncludeInactive}
                      page={codeValuePage}
                      onPageChange={changeCodeValuePage}
                      onDirtyChange={setIsCodeValueDirty}
                      confirmSwitch={(action) => confirmSwitch(isCodeValueDirty, action)}
                    />
                  )}
                </div>
              </>
            ),
          }}
        />
      )}
    />
  );

  const selectedParentId = departmentFormState?.values.parentDepartmentId ?? '';
  const parentDepartmentOptions = useMemo(
    () =>
      selectableOptions(
        {
          ...departmentOptions,
          entries: parentOptionsFor(departmentOptions.entries, selectedDepartmentId),
        },
        selectedParentId,
      ),
    [
      departmentOptions.entries,
      departmentOptions.isError,
      departmentOptions.isLoading,
      selectedDepartmentId,
      selectedParentId,
    ],
  );

  const departmentEmptyPane = (
    <section className="pane" aria-label={t.panes.departmentForm}>
      <EmptyState
        size="sm"
        className="users-roles-pick-empty"
        icon={
          <span className="inspection-standard-empty-icon">
            <Icon name="apartment" size={20} />
          </span>
        }
        title={t.department.empty.notSelected}
        description={t.department.empty.notSelectedDescription}
      />
    </section>
  );

  const renderDepartmentPaneBehindCreate = (): ReactNode => {
    if (selectedDepartmentParam === null || departmentDetail.data === undefined) {
      return departmentEmptyPane;
    }

    const values = departmentToFormValues(departmentDetail.data.department);
    return (
      <DepartmentFormPane
        mode="edit"
        values={values}
        onChange={() => undefined}
        fieldErrors={{}}
        banner={null}
        codeLockReason={codeLockMessage(departmentDetail.data.editability)}
        deactivateDisabledReason={
          departmentDetail.data.department.isActive === false
            ? t.actionReasons.deactivateAlreadyDone(t.targets.department)
            : null
        }
        parentOptions={selectableOptions(
          {
            ...departmentOptions,
            entries: parentOptionsFor(departmentOptions.entries, selectedDepartmentParam),
          },
          values.parentDepartmentId,
        )}
        parentDisabledReason={null}
        businessUnitOptions={selectableOptions(businessUnitOptions, values.businessUnitId)}
        isDirty={false}
        isLocked={isDepartmentLocked}
        isSaving={false}
        onSave={() => undefined}
        onCancel={() => undefined}
        onDeactivate={() => undefined}
      />
    );
  };

  const renderDepartmentFormPane = (): ReactNode => {
    if (isCreatingDepartment) {
      if (departmentFormState === null) return null;

      return (
        <>
          {renderDepartmentPaneBehindCreate()}
          <DepartmentFormPane
            mode="create"
            values={departmentFormState.values}
            onChange={changeDepartmentValues}
            fieldErrors={{
              ...(isDepartmentCreateWriteMine ? departmentCreateWrite.fieldErrors : {}),
              ...departmentFieldErrors,
            }}
            banner={
              isDepartmentCreateWriteMine ? (
                <SaveErrorBanner error={departmentCreateWrite.error} />
              ) : null
            }
            codeLockReason={null}
            deactivateDisabledReason={null}
            parentOptions={parentDepartmentOptions}
            parentDisabledReason={
              parentDepartmentOptions.length === 0
                ? t.department.actionReasons.parentNeedsOthers
                : null
            }
            businessUnitOptions={selectableOptions(
              businessUnitOptions,
              departmentFormState.values.businessUnitId,
            )}
            isDirty={isDepartmentDirty}
            isLocked={isDepartmentLocked}
            isSaving={isDepartmentCreateWriteMine && departmentCreateWrite.isSaving}
            onSave={handleSaveDepartment}
            onCancel={closeDepartmentCreateForm}
            onDeactivate={() => undefined}
          />
        </>
      );
    }

    if (selectedDepartmentId === null) return departmentEmptyPane;

    if (departmentDetail.isError) {
      return (
        <section className="pane" aria-label={t.panes.departmentForm}>
          <LoadErrorBanner
            error={departmentDetail.error}
            onRetry={() => void departmentDetail.refetch()}
          />
        </section>
      );
    }

    if (departmentDetail.data === undefined || departmentFormState === null) {
      return (
        <section className="pane" aria-label={t.panes.departmentForm}>
          <div role="status" aria-label={t.loading.departmentDetail}>
            <SkeletonText lines={4} />
          </div>
        </section>
      );
    }

    return (
      <DepartmentFormPane
        mode="edit"
        values={departmentFormState.values}
        onChange={changeDepartmentValues}
        fieldErrors={{
          ...(isDepartmentWriteMine ? departmentWrite.fieldErrors : {}),
          ...departmentFieldErrors,
        }}
        banner={
          isDepartmentWriteMine ? (
            <SaveErrorBanner error={departmentWrite.error} onReload={reloadDepartmentDetail} />
          ) : null
        }
        codeLockReason={codeLockMessage(departmentDetail.data.editability)}
        deactivateDisabledReason={
          departmentDetail.data.department.isActive === false
            ? t.actionReasons.deactivateAlreadyDone(t.targets.department)
            : null
        }
        parentOptions={parentDepartmentOptions}
        parentDisabledReason={
          parentDepartmentOptions.length === 0 ? t.department.actionReasons.parentNeedsOthers : null
        }
        businessUnitOptions={selectableOptions(
          businessUnitOptions,
          departmentFormState.values.businessUnitId,
        )}
        isDirty={isDepartmentDirty}
        isLocked={isDepartmentLocked}
        isSaving={isDepartmentWriteMine && departmentWrite.isSaving}
        onSave={handleSaveDepartment}
        onCancel={() => {
          setDepartmentFieldErrors({});
          resetIfIdle(departmentWrite);
          setDepartmentFormState((prev) =>
            prev === null ? prev : { ...prev, values: prev.baseline },
          );
        }}
        onDeactivate={() => {
          resetIfIdle(departmentDeactivateWrite);
          setIsDepartmentDeactivateOpen(true);
        }}
      />
    );
  };

  const orgTabContent = (
    <DepartmentListPane
      rows={orderedDepartments}
      byId={departmentById}
      isLoading={departmentList.isPending}
      appliedFilters={departmentFilters}
      onApplyFilters={guarded(isDepartmentSwitchDirty, applyDepartmentFilters)}
      businessUnitOptions={selectableOptions(businessUnitOptions, departmentFilters.scopeId)}
      optionsNotice={renderOptionsNotice([businessUnitOptions])}
      pageView={departmentPageView}
      pageMeta={departmentList.data?.page ?? null}
      onChangePage={guarded(isDepartmentSwitchDirty, changeDepartmentPage)}
      onChangePageSize={guarded(isDepartmentSwitchDirty, changeDepartmentPageSize)}
      selectedDepartmentId={selectedDepartmentParam}
      onSelect={(departmentId) => {
        confirmSwitch(isDepartmentSwitchDirty, () => handleSelectDepartmentRow(departmentId));
      }}
      loadError={
        departmentList.isError ? (
          <LoadErrorBanner
            error={departmentList.error}
            onRetry={() => void departmentList.refetch()}
          />
        ) : null
      }
      layout={({ filter, list }) => (
        <ListDetailWorkspace
          storageKey="omf-mes:common-code:org"
          orientationKey={ORIENTATION_KEY}
          filter={{ label: messages.common.paneList.filter, content: filter }}
          list={{
            label: t.panes.department,
            title: t.panes.department,
            count: departmentList.data?.page.total,
            add: (
              <ListAddButton
                label={t.actions.addDepartmentTarget}
                disabled={isCreatingDepartment}
                onClick={guarded(isDepartmentSwitchDirty, handleAddDepartment)}
              />
            ),
            content: list,
          }}
          detail={{
            label: t.panes.detail,
            className: 'common-code-detail',
            content: renderDepartmentFormPane(),
          }}
        />
      )}
    />
  );

  const renderWorkerDetailPane = (): ReactNode => {
    if (selectedWorkerId === null) {
      return (
        <section className="pane" aria-label={t.panes.workerDetail}>
          <EmptyState
            size="sm"
            className="users-roles-pick-empty"
            icon={
              <span className="inspection-standard-empty-icon">
                <Icon name="badge" size={20} />
              </span>
            }
            title={t.worker.empty.notSelected}
            description={t.worker.empty.notSelectedDescription}
          />
        </section>
      );
    }

    if (workerDetail.isError) {
      return (
        <section className="pane" aria-label={t.panes.workerDetail}>
          <LoadErrorBanner error={workerDetail.error} onRetry={() => void workerDetail.refetch()} />
        </section>
      );
    }

    if (workerDetail.data === undefined) {
      return (
        <section className="pane" aria-label={t.panes.workerDetail}>
          <div role="status" aria-label={t.loading.workerDetail}>
            <SkeletonText lines={4} />
          </div>
        </section>
      );
    }

    return (
      <WorkerDetailPane
        worker={workerDetail.data.worker}
        businessUnits={workerBusinessUnits}
        plants={plantOptions}
        departments={workerDepartmentOptions}
        headingNote={renderOptionsNote([processOptions, certifierOptions])}
      />
    );
  };

  const workerTabContent = (
    <WorkerListPane
      workers={workers}
      isLoading={workerList.isPending}
      appliedFilters={workerFilters}
      onApplyFilters={guarded(isQualificationSwitchDirty, applyWorkerFilters)}
      departmentOptions={selectableOptions(workerDepartmentOptions, workerFilters.scopeId)}
      optionsNotice={renderOptionsNotice([workerDepartmentOptions])}
      pageView={workerPageView}
      pageMeta={workerList.data?.page ?? null}
      onChangePage={guarded(isQualificationSwitchDirty, changeWorkerPage)}
      onChangePageSize={guarded(isQualificationSwitchDirty, changeWorkerPageSize)}
      selectedWorkerId={selectedWorkerId}
      onSelect={(workerId) => {
        confirmSwitch(isQualificationSwitchDirty, () => handleSelectWorker(workerId));
      }}
      loadError={
        workerList.isError ? (
          <LoadErrorBanner error={workerList.error} onRetry={() => void workerList.refetch()} />
        ) : null
      }
      layout={({ filter, list }) => (
        <ListDetailWorkspace
          storageKey="omf-mes:common-code:worker"
          orientationKey={ORIENTATION_KEY}
          filter={{ label: messages.common.paneList.filter, content: filter }}
          list={{
            label: t.panes.worker,
            title: t.panes.worker,
            count: workerList.data?.page.total,
            content: list,
          }}
          detail={{
            label: t.panes.detail,
            className: 'common-code-detail',
            content: (
              <div className="pane-stack">
                {renderWorkerDetailPane()}

                {selectedWorkerId !== null && (
                  <QualificationPane
                    drafts={qualificationDrafts}
                    isLoading={qualificationList.isPending}
                    processes={processOptions}
                    certifiers={certifierOptions}
                    loadError={
                      qualificationList.isError ? (
                        <LoadErrorBanner
                          error={qualificationList.error}
                          onRetry={() => void qualificationList.refetch()}
                        />
                      ) : null
                    }
                    banner={
                      isQualificationWriteMine ? (
                        <SaveErrorBanner error={qualificationWrite.error} />
                      ) : null
                    }
                    isDirty={isQualificationDirty}
                    isLocked={isQualificationLocked}
                    isSaving={isQualificationWriteMine && qualificationWrite.isSaving}
                    onAdd={() => openQualificationDialog(createQualificationDraft(), true)}
                    onEdit={(draftId) => {
                      const found = qualificationDrafts.find((item) => item.draftId === draftId);
                      if (found !== undefined) openQualificationDialog(found, false);
                    }}
                    onRemove={(draftId) => {
                      changeQualificationDrafts((drafts) =>
                        removeQualificationDraft(drafts, draftId),
                      );
                    }}
                    onSave={handleSaveQualifications}
                    onCancel={() => {
                      resetIfIdle(qualificationWrite);
                      setQualificationState((prev) =>
                        prev === null ? prev : { ...prev, drafts: prev.baseline },
                      );
                    }}
                  />
                )}
              </div>
            ),
          }}
        />
      )}
    />
  );

  const renderPartnerRolePane = (): ReactNode => {
    if (selectedPartnerId === null) {
      return (
        <section className="pane" aria-label={t.panes.partnerRoles}>
          <EmptyState
            size="sm"
            className="users-roles-pick-empty"
            icon={
              <span className="inspection-standard-empty-icon">
                <Icon name="handshake" size={20} />
              </span>
            }
            title={t.partner.empty.notSelected}
            description={t.partner.empty.notSelectedDescription}
          />
        </section>
      );
    }

    if (partnerDetail.isError) {
      return (
        <section className="pane" aria-label={t.panes.partnerRoles}>
          {isPartnerNotFound(partnerDetail.error) ? (
            <EmptyState
              size="sm"
              live
              title={t.partner.empty.notFoundTitle}
              description={t.partner.empty.notFoundDescription}
            />
          ) : (
            <LoadErrorBanner
              error={partnerDetail.error}
              onRetry={() => void partnerDetail.refetch()}
            />
          )}
        </section>
      );
    }

    if (partnerDetail.data === undefined) {
      return (
        <section className="pane" aria-label={t.panes.partnerRoles}>
          <div role="status" aria-label={t.loading.partnerDetail}>
            <SkeletonText lines={4} />
          </div>
        </section>
      );
    }

    return (
      <PartnerRolePane
        partner={partnerDetail.data}
        choices={partnerRoleChoices}
        hasSavedRole={partnerRoleState !== null && partnerRoleState.baseline.length > 0}
        isRolesLoading={partnerRoles.isPending}
        rolesLoadError={
          partnerRoles.isError ? (
            <LoadErrorBanner
              error={partnerRoles.error}
              onRetry={() => void partnerRoles.refetch()}
            />
          ) : null
        }
        banner={
          isPartnerRoleConfirmOpen || !isRoleWriteMine ? null : (
            <SaveErrorBanner
              error={toPartnerRoleSaveError(partnerRoleWrite.error)}
              onReload={reloadPartnerRoles}
            />
          )
        }
        isDirty={isPartnerRoleDirty}
        isLocked={isPartnerRoleLocked}
        isSaving={isRoleWriteMine && partnerRoleWrite.isSaving}
        onToggleRole={togglePartnerRoleChoice}
        onSave={handleSavePartnerRoles}
        onCancel={() => {
          resetIfIdle(partnerRoleWrite);
          setPartnerRoleState((prev) =>
            prev === null ? prev : { ...prev, selected: prev.baseline },
          );
        }}
      />
    );
  };

  const partnerTabContent = (
    <PartnerListPane
      partners={partners}
      isLoading={partnerList.isPending}
      appliedFilters={partnerFilters}
      onApplyFilters={guarded(isPartnerRoleSwitchDirty, applyPartnerFilters)}
      pageView={partnerPageView}
      pageMeta={partnerList.data?.page ?? null}
      onChangePage={guarded(isPartnerRoleSwitchDirty, changePartnerPage)}
      onChangePageSize={guarded(isPartnerRoleSwitchDirty, changePartnerPageSize)}
      selectedPartnerId={selectedPartnerId}
      onSelect={(partnerId) => {
        confirmSwitch(isPartnerRoleSwitchDirty, () => handleSelectPartner(partnerId));
      }}
      loadError={
        partnerList.isError ? (
          <LoadErrorBanner error={partnerList.error} onRetry={() => void partnerList.refetch()} />
        ) : null
      }
      layout={({ filter, list }) => (
        <ListDetailWorkspace
          storageKey="omf-mes:common-code:partner"
          orientationKey={ORIENTATION_KEY}
          filter={{ label: messages.common.paneList.filter, content: filter }}
          list={{
            label: t.panes.partner,
            title: t.panes.partner,
            count: partnerList.data?.page.total,
            content: list,
          }}
          detail={{
            label: t.panes.detail,
            className: 'common-code-detail',
            content: <div className="pane-stack">{renderPartnerRolePane()}</div>,
          }}
        />
      )}
    />
  );

  const tabContentOf = (tabId: string): ReactNode => {
    if (tabId === 'code') return codeTabContent;
    if (tabId === 'org') return orgTabContent;
    if (tabId === 'worker') return workerTabContent;
    return partnerTabContent;
  };

  return (
    <>
      <LeaveGuard
        when={hasUnsavedChanges}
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
            pendingSwitch();
          }}
        />
      )}
      <div className="hub-bar common-code-tab-bar">
        <div
          className="hub-tabs"
          role="tablist"
          aria-label={t.tabs.label}
          onKeyDown={(event) => {
            const index = COMMON_CODE_TABS.findIndex((definition) => definition.id === tab.id);
            const count = COMMON_CODE_TABS.length;
            const nextIndex =
              event.key === 'ArrowRight'
                ? (index + 1) % count
                : event.key === 'ArrowLeft'
                  ? (index - 1 + count) % count
                  : event.key === 'Home'
                    ? 0
                    : event.key === 'End'
                      ? count - 1
                      : null;
            if (nextIndex === null) return;
            const next = COMMON_CODE_TABS[nextIndex];
            if (next === undefined) return;
            event.preventDefault();
            changeTab(next.id);
            document.getElementById(`common-code-tab-${next.id}`)?.focus();
          }}
        >
          {COMMON_CODE_TABS.map((definition) => {
            const isActive = definition.id === tab.id;
            return (
              <button
                key={definition.id}
                type="button"
                role="tab"
                id={`common-code-tab-${definition.id}`}
                className="hub-tab"
                aria-selected={isActive}
                aria-controls="common-code-tab-panel"
                tabIndex={isActive ? 0 : -1}
                onClick={() => {
                  if (!isActive) changeTab(definition.id);
                }}
              >
                {definition.label}
              </button>
            );
          })}
        </div>
        <div id={HUB_ACTIONS_ID} className="hub-actions" />
      </div>
      <div
        role="tabpanel"
        id="common-code-tab-panel"
        className="common-code-tab-panel"
        aria-labelledby={`common-code-tab-${tab.id}`}
      >
        {tabContentOf(tab.id)}
      </div>

      {editingQualification !== null && (
        <QualificationFormDialog
          draft={editingQualification}
          isNew={isEditingNewQualification}
          otherDrafts={qualificationDrafts}
          processOptions={selectableOptions(
            processOptions,
            editingQualification.processId,
            inPlant(workerDetail.data?.worker.plantId ?? null),
          )}
          certifierOptions={selectableOptions(
            certifierOptions,
            editingQualification.certifiedBy === null
              ? ''
              : String(editingQualification.certifiedBy),
          )}
          certifierDisabledReason={certifierDisabledReason}
          onClose={() => setEditingQualification(null)}
          onConfirm={(next) => {
            changeQualificationDrafts((drafts) => upsertQualificationDraft(drafts, next));
            setEditingQualification(null);
          }}
        />
      )}

      {isDepartmentDeactivateOpen && (
        <DeactivateDialog
          open
          title={t.dialog.deactivateDepartmentTitle}
          question={t.dialog.deactivateDepartmentQuestion}
          description={t.dialog.deactivateDepartmentDescription}
          onClose={() => {
            setIsDepartmentDeactivateOpen(false);
            resetIfIdle(departmentDeactivateWrite);
          }}
          onConfirm={() => {
            departmentDeactivateWrite.write(undefined);
          }}
          isSaving={departmentDeactivateWrite.isSaving}
          banner={
            <SaveErrorBanner
              error={departmentDeactivateWrite.error}
              onReload={reloadDepartmentDetail}
            />
          }
        />
      )}

      {isDeactivateOpen && (
        <DeactivateDialog
          open
          title={t.dialog.deactivateCodeGroupTitle}
          question={t.dialog.deactivateCodeGroupQuestion}
          description={t.dialog.deactivateCodeGroupDescription}
          onClose={() => {
            setIsDeactivateOpen(false);
            resetIfIdle(codeGroupDeactivateWrite);
          }}
          onConfirm={() => {
            codeGroupDeactivateWrite.write(undefined);
          }}
          isSaving={codeGroupDeactivateWrite.isSaving}
          banner={
            <SaveErrorBanner
              error={codeGroupDeactivateWrite.error}
              onReload={reloadCodeGroupDetail}
            />
          }
        />
      )}

      {isPartnerRoleConfirmOpen && (
        <PartnerRoleConfirmDialog
          released={releasedRoles}
          willHaveNoRole={partnerRoleState !== null && partnerRoleState.selected.length === 0}
          isSaving={partnerRoleWrite.isSaving}
          banner={
            <SaveErrorBanner
              error={toPartnerRoleSaveError(partnerRoleWrite.error)}
              onReload={reloadPartnerRoles}
            />
          }
          onConfirm={confirmSavePartnerRoles}
          onClose={() => {
            setIsPartnerRoleConfirmOpen(false);
            resetIfIdle(partnerRoleWrite);
          }}
        />
      )}
    </>
  );
};
