import {
  AlertBanner,
  Button,
  Dialog,
  EmptyState,
  SkeletonText,
  Icon,
  Tabs,
  TextField,
  useToast,
} from '@crefle/web-ui';
import { type components, createIdempotencyKey } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';

import { useApiClient } from '../../patterns/api-context';
import {
  ListAddButton,
  PaneListHead,
  PaneSplitter,
  useFitToViewport,
  usePaneSplit,
} from '../../patterns/po-board';
import { PaneHeightSplitter, useSplitOrientation } from '../../patterns/split-orientation';
import { SaveErrorBanner, useMasterWrite } from '../../patterns/master';
import { runRequest } from '../../patterns/request';
import { sessionKeys } from '../../patterns/session';
import { lookupLabel, selectableOptions } from './code-options';
import { DeactivateDialog } from './deactivate-dialog';
import {
  createDataScopeDraft,
  isSameDataScopeDrafts,
  removeDataScopeDraft,
  toDataScopeDrafts,
  toDataScopesPayload,
  upsertDataScopeDraft,
  type DataScopeDraft,
} from './data-scope-draft';
import { DataScopeFormDialog } from './data-scope-form-dialog';
import { DataScopePane } from './data-scope-pane';
import {
  applySelection,
  isCreating,
  LIST_PAGE_SIZES,
  nextRoleCode,
  readPage,
  readPageSize,
  readRoleFilters,
  readSelectedAppUserId,
  readSelectedRoleId,
  readUserFilters,
  toRoleSearchParams,
  toUserSearchParams,
} from './filters';
import { validateInitialPassword } from './initial-password';
import { LeaveGuard } from '../routing/leave-guard';
import { isForbiddenLoadError, LoadErrorBanner } from './load-error-banner';
import {
  lookupKeys,
  useBusinessUnitOptions,
  useDepartmentOptions,
  usePlantOptions,
  useRoleOptions,
  useUserStatusOptions,
  type LookupResult,
} from './lookups';
import { toPageView } from './pagination';
import { flattenPermissionColumns, toPermissionGroups } from './permission-catalog';
import {
  isSamePermissionSelection,
  permissionCatalogOrder,
  toPermissionDraft,
  toPermissionsPayload,
  togglePermissionCode,
} from './permission-draft';
import { PermissionGridPane } from './permission-grid-pane';
import { PermissionSaveBanner } from './permission-save-banner';
import { ResetPasswordDialog, TemporaryPasswordDialog } from './reset-password-dialog';
import {
  isSameRoleSelection,
  roleCatalogOrder,
  toRoleAssignDraft,
  toRoleChoices,
  toRolesPayload,
  toggleRoleId,
} from './role-assign-draft';
import { RoleAssignPane } from './role-assign-pane';
import { RoleFormPane } from './role-form-pane';
import { RoleFilterBar } from './role-filter-bar';
import { RoleListPane } from './role-list-pane';
import {
  emptyRoleFormValues,
  isSameRoleValues,
  roleToFormValues,
  toRoleCreate,
  toRoleUpdate,
} from './role-mappers';
import {
  roleDetailPath,
  roleKeys,
  usePermissionCatalog,
  useRoleDetail,
  useRoleList,
  useRolePermissions,
} from './role-queries';
import { ROLE_FORM_FIELDS, validateRoleForm } from './role-validation';
import { USERS_ROLES_TABS, resolveTab, tabSearchParams } from './tabs';
import { UserFormPane } from './user-form-pane';
import { UserFilterBar } from './user-filter-bar';
import { UserListPane } from './user-list-pane';
import {
  appUserToFormValues,
  emptyUserFormValues,
  isSameUserValues,
  toAppUserCreate,
  toAppUserUpdate,
} from './user-mappers';
import {
  useUserDataScopes,
  useUserDetail,
  useUserList,
  useUserRoles,
  userDetailPath,
  userKeys,
} from './user-queries';
import { USER_CREATE_FORM_FIELDS, USER_FORM_FIELDS, validateUserForm } from './user-validation';
import type {
  AppUser,
  Role,
  RoleFilters,
  RoleFormValues,
  UserFilters,
  UserFormValues,
} from './types';
import { FieldLabel } from './field-label';
import {
  findLinkableWorker,
  WorkerLinkField,
  WorkerNoError,
  workerLinkKey,
} from './worker-link-field';

type AppUserDetailResponse = components['schemas']['AppUserDetailResponse'];
type UserRoleListResponse = components['schemas']['UserRoleListResponse'];
type UserDataScopeListResponse = components['schemas']['UserDataScopeListResponse'];
type AppUserPasswordReset = components['schemas']['AppUserPasswordReset'];
type RoleDetailResponse = components['schemas']['RoleDetailResponse'];
type RolePermissionListResponse = components['schemas']['RolePermissionListResponse'];

const t = messages.usersRoles;

type UserFormSource = string | AppUserDetailResponse;

interface UserFormState {
  source: UserFormSource;
  baseline: UserFormValues;
  values: UserFormValues;
  isPasswordTouched: boolean;
}

interface RoleAssignState {
  source: UserRoleListResponse;
  baseline: number[];
  selected: number[];
}

interface PermissionState {
  source: RolePermissionListResponse;
  baseline: string[];
  selected: string[];
}

interface DataScopeState {
  source: UserDataScopeListResponse;
  baseline: DataScopeDraft[];
  drafts: DataScopeDraft[];
}

type RoleFormSource = RoleDetailResponse;

interface RoleFormState {
  source: RoleFormSource;
  baseline: RoleFormValues;
  values: RoleFormValues;
}

export const UsersRolesScreen = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const refreshSession = (): void => {
    void queryClient.refetchQueries({ queryKey: sessionKeys.current });
  };

  const createWorkerInputId = useId();
  const [createWorkerNo, setCreateWorkerNo] = useState('');
  const [createWorkerError, setCreateWorkerError] = useState<string | null>(null);
  const [isCheckingWorker, setIsCheckingWorker] = useState(false);
  const pendingWorkerIdRef = useRef<number | null>(null);
  const pendingPlantIdRef = useRef<number | null>(null);

  const assignCreatedPlant = async (appUserId: number, plantId: number): Promise<void> => {
    try {
      const saved = await runRequest(() =>
        client.PUT('/app/users/{appUserId}/data-scopes', {
          params: { path: { appUserId }, header: { 'Idempotency-Key': createIdempotencyKey() } },
          body: { scopes: [{ businessUnitId: null, plantId }] },
        }),
      );
      queryClient.setQueryData(userKeys.dataScopes(appUserId), saved);
    } catch {
      toast.show({ variant: 'error', description: t.user.plantScopeFailed });
    }
  };

  const linkCreatedWorker = async (appUserId: number, workerId: number): Promise<void> => {
    try {
      const saved = await runRequest(() =>
        client.PUT('/app/users/{appUserId}/worker', {
          params: { path: { appUserId }, header: { 'Idempotency-Key': createIdempotencyKey() } },
          body: { workerId },
        }),
      );
      queryClient.setQueryData(workerLinkKey(appUserId), saved);
      refreshSession();
    } catch {
      toast.show({ variant: 'error', description: t.workerLink.createLinkFailed });
    }
  };

  const tab = resolveTab(searchParams.get('tab'));
  const isUsersTab = tab.id === 'users';
  const isRolesTab = tab.id === 'roles';

  const filters = useMemo<UserFilters>(() => readUserFilters(searchParams), [searchParams]);
  const page = readPage(searchParams);
  const pageSize = readPageSize(searchParams);

  const isCreatingUser = isUsersTab && isCreating(searchParams, 'user');
  const selectedParam = isUsersTab ? readSelectedAppUserId(searchParams) : null;
  const userList = useUserList(filters, page, isUsersTab, pageSize);
  const userListForbidden = userList.isError && isForbiddenLoadError(userList.error);
  const selectedAppUserId = userList.data === undefined || userListForbidden ? null : selectedParam;
  const users = userList.data?.items ?? [];

  const userPageView = toPageView(userList.data?.page ?? { page, size: 0, total: 0 }, users.length);

  const userDetail = useUserDetail(selectedAppUserId);

  const departmentOptions = useDepartmentOptions(isUsersTab);
  const userStatusOptions = useUserStatusOptions(isUsersTab);
  const { splitRef, aboveRef } = useFitToViewport(tab.id);
  const split = usePaneSplit('omf-mes:users-roles:split');
  const layout = useSplitOrientation('omf-mes:users-roles:split-orientation');
  const listCollapse = {
    collapsed: split.collapsed,
    onToggle: split.toggleCollapsed,
    collapseLabel: messages.common.inspectionHub.listCollapse,
    expandLabel: messages.common.inspectionHub.listExpand,
    detail: split.detail,
    layout: layout.control,
  };

  const [formState, setFormState] = useState<UserFormState | null>(null);

  const userFormSource: UserFormSource | null = userDetail.data ?? null;

  if (userFormSource === null) {
    if (formState !== null) setFormState(null);
  } else if (formState?.source !== userFormSource) {
    const seeded =
      typeof userFormSource === 'string'
        ? emptyUserFormValues()
        : appUserToFormValues(userFormSource.appUser);
    setFormState({
      source: userFormSource,
      baseline: seeded,
      values: seeded,
      isPasswordTouched: false,
    });
  }

  const [createFormState, setCreateFormState] = useState<UserFormState | null>(null);

  if (!isCreatingUser) {
    if (createFormState !== null) setCreateFormState(null);
  } else if (createFormState === null) {
    const seeded = emptyUserFormValues();
    setCreateFormState({
      source: 'create:user',
      baseline: seeded,
      values: seeded,
      isPasswordTouched: false,
    });
  }

  const isUserDirty = formState !== null && !isSameUserValues(formState.values, formState.baseline);
  const isCreateUserDirty =
    createFormState !== null && !isSameUserValues(createFormState.values, createFormState.baseline);

  const [userFieldErrors, setUserFieldErrors] = useState<Record<string, string>>({});
  const [createUserFieldErrors, setCreateUserFieldErrors] = useState<Record<string, string>>({});

  const liveInitialPasswordError = ((): string | undefined => {
    if (!isCreatingUser || createFormState === null) return undefined;

    const value = createFormState.values.password;

    if (value === '' && !createFormState.isPasswordTouched) return undefined;

    return validateInitialPassword(value);
  })();

  const [isDeactivateOpen, setIsDeactivateOpen] = useState(false);
  const [isActivateOpen, setIsActivateOpen] = useState(false);
  const [isResetPasswordOpen, setIsResetPasswordOpen] = useState(false);
  const [issuedPassword, setIssuedPassword] = useState<{
    loginId: string;
    temporaryPassword: string;
  } | null>(null);

  const userRoleList = useUserRoles(selectedAppUserId);
  const [roleCreateValues, setRoleCreateValues] = useState<RoleFormValues | null>(null);
  const [roleCreateFieldErrors, setRoleCreateFieldErrors] = useState<Record<string, string>>({});
  const isCreatingRole = isRolesTab && roleCreateValues !== null;
  if (!isRolesTab && roleCreateValues !== null) setRoleCreateValues(null);
  const roleOptions = useRoleOptions(selectedAppUserId !== null || isCreatingRole);
  const [roleCodeTouched, setRoleCodeTouched] = useState(false);
  if (
    roleCreateValues !== null &&
    !roleCodeTouched &&
    roleCreateValues.roleCode === '' &&
    !roleOptions.isLoading &&
    !roleOptions.isError &&
    !roleOptions.truncated
  ) {
    setRoleCodeTouched(true);
    setRoleCreateValues({
      ...roleCreateValues,
      roleCode: nextRoleCode(
        roleOptions.entries.map((entry) => entry.code ?? '').filter((code) => code !== ''),
      ),
    });
  }

  const [roleAssignState, setRoleAssignState] = useState<RoleAssignState | null>(null);

  const roleAssignSource = userRoleList.data ?? null;

  if (roleAssignSource === null) {
    if (roleAssignState !== null) setRoleAssignState(null);
  } else if (roleAssignState?.source !== roleAssignSource) {
    const seeded = toRoleAssignDraft(roleAssignSource.items);
    setRoleAssignState({ source: roleAssignSource, baseline: seeded, selected: seeded });
  }

  const roleSelection = roleAssignState?.selected ?? [];
  const isRoleAssignDirty =
    roleAssignState !== null &&
    !isSameRoleSelection(roleAssignState.selected, roleAssignState.baseline);

  const dataScopeList = useUserDataScopes(selectedAppUserId);
  const businessUnitOptions = useBusinessUnitOptions(selectedAppUserId !== null);
  const plantOptions = usePlantOptions(selectedAppUserId !== null || isCreatingUser);

  const [dataScopeState, setDataScopeState] = useState<DataScopeState | null>(null);

  const dataScopeSource = dataScopeList.data ?? null;

  if (dataScopeSource === null) {
    if (dataScopeState !== null) setDataScopeState(null);
  } else if (dataScopeState?.source !== dataScopeSource) {
    const seeded = toDataScopeDrafts(dataScopeSource.items);
    setDataScopeState({ source: dataScopeSource, baseline: seeded, drafts: seeded });
  }

  const dataScopeDrafts = dataScopeState?.drafts ?? [];
  const isDataScopeDirty =
    dataScopeState !== null &&
    !isSameDataScopeDrafts(dataScopeState.drafts, dataScopeState.baseline);

  const [editingDataScope, setEditingDataScope] = useState<DataScopeDraft | null>(null);
  const [isEditingNewDataScope, setIsEditingNewDataScope] = useState(false);

  const roleFilters = useMemo<RoleFilters>(() => readRoleFilters(searchParams), [searchParams]);

  const selectedRoleParam = isRolesTab ? readSelectedRoleId(searchParams) : null;
  const roleList = useRoleList(roleFilters, page, isRolesTab, pageSize);
  const roleListForbidden = roleList.isError && isForbiddenLoadError(roleList.error);
  const selectedRoleId =
    roleList.data === undefined || roleListForbidden ? null : selectedRoleParam;
  const roles = roleList.data?.items ?? [];

  const rolePageView = toPageView(roleList.data?.page ?? { page, size: 0, total: 0 }, roles.length);

  const roleDetail = useRoleDetail(selectedRoleId);
  const rolePermissions = useRolePermissions(selectedRoleId);
  const permissionCatalog = usePermissionCatalog();

  const [permissionState, setPermissionState] = useState<PermissionState | null>(null);

  const permissionSource = rolePermissions.data ?? null;

  if (permissionSource === null) {
    if (permissionState !== null) setPermissionState(null);
  } else if (permissionState?.source !== permissionSource) {
    const seeded = toPermissionDraft(permissionSource.items);
    setPermissionState({ source: permissionSource, baseline: seeded, selected: seeded });
  }

  const permissionSelection = permissionState?.selected ?? [];
  const isPermissionDirty =
    permissionState !== null &&
    !isSamePermissionSelection(permissionState.selected, permissionState.baseline);

  const permissionGroups = toPermissionGroups(
    permissionCatalog.data?.items ?? [],
    permissionSelection,
    permissionState?.baseline ?? [],
  );
  const permissionColumns = flattenPermissionColumns(permissionGroups);
  const hasUnlistedPermission =
    permissionCatalog.isSuccess && permissionColumns.some((column) => column.isUnlisted);

  const [roleFormState, setRoleFormState] = useState<RoleFormState | null>(null);

  const roleFormSource: RoleFormSource | null = roleDetail.data ?? null;

  if (roleFormSource === null) {
    if (roleFormState !== null) setRoleFormState(null);
  } else if (roleFormState?.source !== roleFormSource) {
    const seeded = roleToFormValues(roleFormSource.role);
    setRoleFormState({ source: roleFormSource, baseline: seeded, values: seeded });
  }

  const isRoleDirty =
    roleFormState !== null && !isSameRoleValues(roleFormState.values, roleFormState.baseline);

  const [roleFieldErrors, setRoleFieldErrors] = useState<Record<string, string>>({});

  const [isRoleDeactivateOpen, setIsRoleDeactivateOpen] = useState(false);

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

  const patchSearchParams = (patch: (next: URLSearchParams) => void) => {
    const next = new URLSearchParams(searchParams);
    patch(next);

    if (next.toString() === searchParams.toString()) return;

    setSearchParams(next);
  };

  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null);
  const hasUnsavedChanges = isRolesTab
    ? isRoleDirty || isPermissionDirty
    : isUserDirty || isRoleAssignDirty || isDataScopeDirty;
  const leaveSafely = (action: () => void) => {
    if (hasUnsavedChanges) {
      setPendingLeave(() => action);
      return;
    }

    action();
  };

  const openUser = (appUserId: number) => {
    patchSearchParams((next) => {
      applySelection(next, { kind: 'user', appUserId });
    });
  };

  const selectUser = (appUserId: number) => {
    if (appUserId === selectedAppUserId) {
      leaveSafely(() => {
        patchSearchParams((next) => {
          applySelection(next, { kind: 'none' });
        });
      });
      return;
    }

    leaveSafely(() => {
      openUser(appUserId);
    });
  };

  const openRole = (roleId: number) => {
    patchSearchParams((next) => {
      applySelection(next, { kind: 'role', roleId });
    });
  };

  const selectRole = (roleId: number) => {
    if (roleId === selectedRoleId) {
      leaveSafely(() => {
        patchSearchParams((next) => {
          applySelection(next, { kind: 'none' });
        });
      });
      return;
    }

    leaveSafely(() => {
      openRole(roleId);
    });
  };

  const reloadUserDetail = () => {
    void userDetail.refetch();
  };

  const reloadRoleDetail = () => {
    void roleDetail.refetch();
  };

  const saveAllBatchRef = useRef<{ pending: number } | null>(null);

  const announceSettingsSaved = () => {
    const batch = saveAllBatchRef.current;

    if (batch !== null) {
      batch.pending -= 1;
      if (batch.pending > 0) return;
      saveAllBatchRef.current = null;
    }

    toast.show({ variant: 'success', description: messages.common.saved });
  };

  const userWrite = useMasterWrite<UserFormValues, AppUser>({
    request: (values, headers) =>
      client.PUT('/app/users/{appUserId}', {
        params: {
          path: { appUserId: selectedAppUserId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
        body: toAppUserUpdate(values),
      }),
    etagPath: selectedAppUserId === null ? null : userDetailPath(selectedAppUserId),
    invalidateKeys: [userKeys.all],
    knownFields: USER_FORM_FIELDS,
    onSuccess: (saved) => {
      setUserFieldErrors({});
      const next = appUserToFormValues(saved);
      setFormState((prev) =>
        prev === null ? prev : { ...prev, baseline: next, values: next, isPasswordTouched: false },
      );
      announceSettingsSaved();
      refreshSession();
    },
  });

  const userCreateWrite = useMasterWrite<UserFormValues, AppUser>({
    request: (values, headers) =>
      client.POST('/app/users', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body: toAppUserCreate(values),
      }),
    etagPath: null,
    invalidateKeys: [userKeys.all],
    knownFields: USER_CREATE_FORM_FIELDS,
    onSuccess: (saved) => {
      setCreateUserFieldErrors({});
      openUser(saved.appUserId);
      toast.show({ variant: 'success', description: messages.common.created });
      const workerId = pendingWorkerIdRef.current;
      pendingWorkerIdRef.current = null;
      if (workerId !== null) void linkCreatedWorker(saved.appUserId, workerId);
      const plantId = pendingPlantIdRef.current;
      pendingPlantIdRef.current = null;
      if (plantId !== null) void assignCreatedPlant(saved.appUserId, plantId);
    },
  });

  const userDeactivateWrite = useMasterWrite<void, AppUser>({
    request: (_variables, headers) =>
      client.POST('/app/users/{appUserId}:deactivate', {
        params: {
          path: { appUserId: selectedAppUserId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
      }),
    etagPath: selectedAppUserId === null ? null : userDetailPath(selectedAppUserId),
    invalidateKeys: [userKeys.all],
    knownFields: [],
    onSuccess: () => {
      setIsDeactivateOpen(false);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const userActivateWrite = useMasterWrite<void, AppUser>({
    request: (_variables, headers) =>
      client.POST('/app/users/{appUserId}:activate', {
        params: {
          path: { appUserId: selectedAppUserId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
      }),
    etagPath: selectedAppUserId === null ? null : userDetailPath(selectedAppUserId),
    invalidateKeys: [userKeys.all],
    knownFields: [],
    onSuccess: () => {
      setIsActivateOpen(false);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const resetPasswordLoginId = userDetail.data?.appUser.loginId ?? '';
  const userResetPasswordWrite = useMasterWrite<void, AppUserPasswordReset>({
    request: (_variables, headers) =>
      client.POST('/app/users/{appUserId}:reset-password', {
        params: {
          path: { appUserId: selectedAppUserId ?? 0 },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
      }),
    etagPath: null,
    invalidateKeys: [],
    knownFields: [],
    onSuccess: (reset) => {
      setIsResetPasswordOpen(false);
      setIssuedPassword({
        loginId: resetPasswordLoginId,
        temporaryPassword: reset.temporaryPassword,
      });
    },
  });

  const roleAssignWrite = useMasterWrite<readonly number[], UserRoleListResponse>({
    request: (selected, headers) =>
      client.PUT('/app/users/{appUserId}/roles', {
        params: {
          path: { appUserId: selectedAppUserId ?? 0 },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
        body: toRolesPayload(selected, roleCatalogOrder(roleOptions.entries)),
      }),
    etagPath: null,
    invalidateKeys: [userKeys.roles(selectedAppUserId ?? 0)],
    knownFields: [],
    onSuccess: (saved) => {
      const next = toRoleAssignDraft(saved.items);
      setRoleAssignState({ source: saved, baseline: next, selected: next });
      announceSettingsSaved();
      refreshSession();
    },
  });

  const dataScopeWrite = useMasterWrite<readonly DataScopeDraft[], UserDataScopeListResponse>({
    request: (drafts, headers) =>
      client.PUT('/app/users/{appUserId}/data-scopes', {
        params: {
          path: { appUserId: selectedAppUserId ?? 0 },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
        body: { scopes: toDataScopesPayload(drafts) },
      }),
    etagPath: null,
    invalidateKeys: [userKeys.dataScopes(selectedAppUserId ?? 0)],
    knownFields: [],
    onSuccess: (saved) => {
      const next = toDataScopeDrafts(saved.items);
      setDataScopeState({ source: saved, baseline: next, drafts: next });
      announceSettingsSaved();
      refreshSession();
    },
  });

  const roleWriteInvalidateKeys = [roleKeys.all, lookupKeys.roles];

  const roleWrite = useMasterWrite<RoleFormValues, Role>({
    request: (values, headers) =>
      client.PUT('/app/roles/{roleId}', {
        params: {
          path: { roleId: selectedRoleId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
        body: toRoleUpdate(values),
      }),
    etagPath: selectedRoleId === null ? null : roleDetailPath(selectedRoleId),
    invalidateKeys: roleWriteInvalidateKeys,
    knownFields: ROLE_FORM_FIELDS,
    onSuccess: (saved) => {
      setRoleFieldErrors({});
      const next = roleToFormValues(saved);
      setRoleFormState((prev) =>
        prev === null ? prev : { ...prev, baseline: next, values: next },
      );
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const roleCreateWrite = useMasterWrite<RoleFormValues, Role>({
    request: (values, headers) =>
      client.POST('/app/roles', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body: toRoleCreate(values),
      }),
    etagPath: null,
    invalidateKeys: roleWriteInvalidateKeys,
    knownFields: ROLE_FORM_FIELDS,
    onSuccess: (saved) => {
      setRoleCreateValues(null);
      setRoleCreateFieldErrors({});
      openRole(saved.roleId);
      toast.show({ variant: 'success', description: messages.common.created });
    },
  });

  const roleDeactivateWrite = useMasterWrite<void, Role>({
    request: (_variables, headers) =>
      client.POST('/app/roles/{roleId}:deactivate', {
        params: {
          path: { roleId: selectedRoleId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
      }),
    etagPath: selectedRoleId === null ? null : roleDetailPath(selectedRoleId),
    invalidateKeys: roleWriteInvalidateKeys,
    knownFields: [],
    onSuccess: () => {
      setIsRoleDeactivateOpen(false);
      toast.show({ variant: 'success', description: messages.common.saved });
      refreshSession();
    },
  });

  const permissionWrite = useMasterWrite<readonly string[], RolePermissionListResponse>({
    request: (selected, headers) =>
      client.PUT('/app/roles/{roleId}/permissions', {
        params: {
          path: { roleId: selectedRoleId ?? 0 },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
        body: toPermissionsPayload(selected, permissionCatalogOrder(permissionColumns)),
      }),
    etagPath: null,
    invalidateKeys: [roleKeys.permissions(selectedRoleId ?? 0)],
    knownFields: [],
    onSuccess: (saved) => {
      const next = toPermissionDraft(saved.items);
      setPermissionState({ source: saved, baseline: next, selected: next });
      toast.show({ variant: 'success', description: messages.common.saved });
      refreshSession();
    },
  });

  const resetUserEditing = () => {
    userWrite.reset();
    userCreateWrite.reset();
    userDeactivateWrite.reset();
    userActivateWrite.reset();
    userResetPasswordWrite.reset();
    roleAssignWrite.reset();
    dataScopeWrite.reset();
    setIsDeactivateOpen(false);
    setIsActivateOpen(false);
    saveAllBatchRef.current = null;
    setIsResetPasswordOpen(false);
    setFormState(null);
    setUserFieldErrors({});
    setRoleAssignState(null);
    setDataScopeState(null);
    setEditingDataScope(null);
  };

  const resetUserEditingRef = useRef(resetUserEditing);
  resetUserEditingRef.current = resetUserEditing;

  const editingTargetKey = String(selectedAppUserId ?? '');

  useEffect(() => {
    resetUserEditingRef.current();
  }, [editingTargetKey]);

  const resetUserCreate = () => {
    userCreateWrite.reset();
    setCreateUserFieldErrors({});
  };
  const resetUserCreateRef = useRef(resetUserCreate);
  resetUserCreateRef.current = resetUserCreate;
  useEffect(() => {
    resetUserCreateRef.current();
  }, [isCreatingUser]);

  const resetRoleEditing = () => {
    roleWrite.reset();
    roleDeactivateWrite.reset();
    permissionWrite.reset();
    setIsRoleDeactivateOpen(false);
    setRoleFormState(null);
    setRoleFieldErrors({});
    setPermissionState(null);
  };

  const resetRoleEditingRef = useRef(resetRoleEditing);
  resetRoleEditingRef.current = resetRoleEditing;

  const editingRoleTargetKey = String(selectedRoleId ?? '');

  useEffect(() => {
    resetRoleEditingRef.current();
  }, [editingRoleTargetKey]);

  const applyFilters = (next: UserFilters) => {
    leaveSafely(() => {
      setSearchParams(toUserSearchParams(tab.id, next, 1, pageSize));
    });
  };

  const changeUserPage = (nextPage: number) => {
    leaveSafely(() => {
      setSearchParams(toUserSearchParams(tab.id, filters, nextPage, pageSize));
    });
  };

  const changeUserPageSize = (nextSize: number) => {
    leaveSafely(() => {
      setSearchParams(toUserSearchParams(tab.id, filters, 1, nextSize));
    });
  };

  const handleAddUser = () => {
    leaveSafely(() => {
      handleCancelAll();
      setCreateWorkerNo('');
      setCreateWorkerError(null);
      patchSearchParams((next) => {
        applySelection(next, { kind: 'createUser', appUserId: selectedParam });
      });
    });
  };

  const closeUserCreateForm = () => {
    patchSearchParams((next) => {
      applySelection(
        next,
        selectedParam === null ? { kind: 'none' } : { kind: 'user', appUserId: selectedParam },
      );
    });
  };

  const changeUserValues = (patch: Partial<UserFormValues>) => {
    setFormState((prev) =>
      prev === null
        ? prev
        : {
            ...prev,
            values: { ...prev.values, ...patch },
            isPasswordTouched: prev.isPasswordTouched || 'password' in patch,
          },
    );

    setUserFieldErrors((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(patch)) delete next[key];
      return next;
    });

    for (const key of Object.keys(patch)) userWrite.clearFieldError(key);
  };

  const changeCreateUserValues = (patch: Partial<UserFormValues>) => {
    setCreateFormState((prev) =>
      prev === null
        ? prev
        : {
            ...prev,
            values: { ...prev.values, ...patch },
            isPasswordTouched: prev.isPasswordTouched || 'password' in patch,
          },
    );

    setCreateUserFieldErrors((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(patch)) delete next[key];
      return next;
    });

    for (const key of Object.keys(patch)) userCreateWrite.clearFieldError(key);
  };

  const handleCreateUser = async (): Promise<void> => {
    if (createFormState === null || isCheckingWorker) return;

    const errors = validateUserForm(createFormState.values, 'create');
    setCreateUserFieldErrors(errors);
    pendingWorkerIdRef.current = null;
    setCreateWorkerError(null);

    if (Object.keys(errors).length > 0) return;

    const workerNo = createWorkerNo.trim();
    if (workerNo !== '') {
      setIsCheckingWorker(true);
      const result = await findLinkableWorker(client, workerNo, null);
      setIsCheckingWorker(false);
      if ('error' in result) {
        setCreateWorkerError(result.error);
        return;
      }
      pendingWorkerIdRef.current = result.workerId;
    }

    pendingPlantIdRef.current = Number(createFormState.values.plantId);
    userCreateWrite.write(createFormState.values);
  };

  const handleSaveUser = () => {
    if (createFormState === null) return;

    const errors = validateUserForm(createFormState.values, 'create');
    setCreateUserFieldErrors(errors);

    if (Object.keys(errors).length > 0) return;

    pendingPlantIdRef.current = Number(createFormState.values.plantId);
    userCreateWrite.write(createFormState.values);
  };

  const handleCancelUserEdit = () => {
    setUserFieldErrors({});
    userWrite.reset();
    setFormState((prev) => (prev === null ? prev : { ...prev, values: prev.baseline }));
  };

  const handleToggleRole = (roleId: number) => {
    setRoleAssignState((prev) =>
      prev === null ? prev : { ...prev, selected: toggleRoleId(prev.selected, roleId) },
    );
  };

  const handleSaveRoleAssign = () => {
    if (roleAssignState === null || selectedAppUserId === null) return;

    roleAssignWrite.write(roleAssignState.selected);
  };

  const handleCancelRoleAssign = () => {
    roleAssignWrite.reset();
    setRoleAssignState((prev) => (prev === null ? prev : { ...prev, selected: prev.baseline }));
  };

  const handleTogglePermission = (code: string) => {
    setPermissionState((prev) =>
      prev === null ? prev : { ...prev, selected: togglePermissionCode(prev.selected, code) },
    );
  };

  const handleSelectAllPermissions = () => {
    const everyCode = permissionColumns.map((column) => column.code);

    setPermissionState((prev) => (prev === null ? prev : { ...prev, selected: everyCode }));
  };

  const handleSetPermissionGroup = (codes: readonly string[], grant: boolean) => {
    setPermissionState((prev) => {
      if (prev === null) return prev;
      const rest = prev.selected.filter((code) => !codes.includes(code));

      return { ...prev, selected: grant ? [...rest, ...codes] : rest };
    });
  };

  const handleClearAllPermissions = () => {
    setPermissionState((prev) => (prev === null ? prev : { ...prev, selected: [] }));
  };

  const handleSavePermissions = () => {
    if (permissionState === null || selectedRoleId === null) return;

    permissionWrite.write(permissionState.selected);
  };

  const handleCancelPermissions = () => {
    permissionWrite.reset();
    setPermissionState((prev) => (prev === null ? prev : { ...prev, selected: prev.baseline }));
  };

  const changeDataScopeDrafts = (next: (drafts: DataScopeDraft[]) => DataScopeDraft[]) => {
    setDataScopeState((prev) => (prev === null ? prev : { ...prev, drafts: next(prev.drafts) }));
  };

  const openDataScopeDialog = (draft: DataScopeDraft, isNew: boolean) => {
    dataScopeWrite.reset();
    setIsEditingNewDataScope(isNew);
    setEditingDataScope(draft);
  };

  const handleSaveDataScopes = () => {
    if (dataScopeState === null || selectedAppUserId === null) return;

    dataScopeWrite.write(dataScopeState.drafts);
  };

  const handleCancelDataScopes = () => {
    dataScopeWrite.reset();
    setDataScopeState((prev) => (prev === null ? prev : { ...prev, drafts: prev.baseline }));
  };

  const isSettingsDirty = isUserDirty || isRoleAssignDirty || isDataScopeDirty;
  const isSettingsSaving =
    userWrite.isSaving || roleAssignWrite.isSaving || dataScopeWrite.isSaving;

  const handleSaveAll = () => {
    if (isUserDirty && formState !== null) {
      const errors = validateUserForm(formState.values, 'edit');
      setUserFieldErrors(errors);
      if (Object.keys(errors).length > 0) return;
    }

    const sends: (() => void)[] = [];
    if (isUserDirty && formState !== null) {
      const values = formState.values;
      sends.push(() => {
        userWrite.write(values);
      });
    }
    if (isRoleAssignDirty && roleAssignState !== null && selectedAppUserId !== null) {
      sends.push(handleSaveRoleAssign);
    }
    if (isDataScopeDirty && dataScopeState !== null && selectedAppUserId !== null) {
      sends.push(handleSaveDataScopes);
    }

    saveAllBatchRef.current = sends.length === 0 ? null : { pending: sends.length };
    for (const send of sends) send();
  };

  const handleCancelAll = () => {
    handleCancelUserEdit();
    handleCancelRoleAssign();
    handleCancelDataScopes();
  };

  const applyRoleFilters = (next: RoleFilters) => {
    leaveSafely(() => {
      setSearchParams(toRoleSearchParams(tab.id, next, 1, pageSize));
    });
  };

  const changeRolePage = (nextPage: number) => {
    leaveSafely(() => {
      setSearchParams(toRoleSearchParams(tab.id, roleFilters, nextPage, pageSize));
    });
  };

  const changeRolePageSize = (nextSize: number) => {
    leaveSafely(() => {
      setSearchParams(toRoleSearchParams(tab.id, roleFilters, 1, nextSize));
    });
  };

  const handleAddRole = () => {
    leaveSafely(() => {
      handleCancelRoleSettings();
      roleCreateWrite.reset();
      setRoleCreateFieldErrors({});
      setRoleCodeTouched(false);
      setRoleCreateValues(emptyRoleFormValues());
    });
  };

  const closeRoleCreateForm = () => {
    roleCreateWrite.reset();
    setRoleCreateFieldErrors({});
    setRoleCreateValues(null);
  };

  const changeRoleCreateValues = (patch: Partial<RoleFormValues>) => {
    if ('roleCode' in patch) setRoleCodeTouched(true);
    setRoleCreateValues((prev) => (prev === null ? prev : { ...prev, ...patch }));
    setRoleCreateFieldErrors((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(patch)) delete next[key];
      return next;
    });
    for (const key of Object.keys(patch)) roleCreateWrite.clearFieldError(key);
  };

  const handleCreateRole = () => {
    if (roleCreateValues === null) return;

    const errors = validateRoleForm(roleCreateValues);
    setRoleCreateFieldErrors(errors);

    if (Object.keys(errors).length > 0) return;

    roleCreateWrite.write(roleCreateValues);
  };

  const changeRoleValues = (patch: Partial<RoleFormValues>) => {
    setRoleFormState((prev) =>
      prev === null ? prev : { ...prev, values: { ...prev.values, ...patch } },
    );

    setRoleFieldErrors((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(patch)) delete next[key];
      return next;
    });

    for (const key of Object.keys(patch)) roleWrite.clearFieldError(key);
  };

  const handleSaveRole = () => {
    if (roleFormState === null) return;

    const errors = validateRoleForm(roleFormState.values);
    setRoleFieldErrors(errors);

    if (Object.keys(errors).length > 0) return;

    roleWrite.write(roleFormState.values);
  };

  const handleCancelRoleEdit = () => {
    setRoleFieldErrors({});
    roleWrite.reset();
    setRoleFormState((prev) => (prev === null ? prev : { ...prev, values: prev.baseline }));
  };

  const isRoleSettingsDirty = isRoleDirty || isPermissionDirty;
  const isRoleSettingsSaving = roleWrite.isSaving || permissionWrite.isSaving;

  const handleSaveRoleSettings = () => {
    if (isRoleDirty && roleFormState !== null) {
      const errors = validateRoleForm(roleFormState.values);
      setRoleFieldErrors(errors);
      if (Object.keys(errors).length > 0) return;
      roleWrite.write(roleFormState.values);
    }
    if (isPermissionDirty) handleSavePermissions();
  };

  const handleCancelRoleSettings = () => {
    handleCancelRoleEdit();
    handleCancelPermissions();
  };

  const changeTab = (nextTabId: string) => {
    leaveSafely(() => {
      setSearchParams(tabSearchParams(nextTabId));
    });
  };

  const userDepartmentOptionsFor = (values: UserFormValues | undefined) => [
    { value: '', label: t.user.departmentNone },
    ...selectableOptions(departmentOptions, values?.departmentId ?? ''),
  ];

  const statusDisabledReason = userStatusOptions.isError
    ? t.actionReasons.statusLookupFailed
    : userStatusOptions.isLoading
      ? t.actionReasons.statusLookupLoading
      : userStatusOptions.entries.length === 0
        ? t.actionReasons.statusLookupEmpty
        : null;

  const userStatusSelectOptionsFor = (values: UserFormValues | undefined) =>
    selectableOptions(userStatusOptions, values?.statusCode ?? '');

  const renderUserCreateForm = (): ReactNode => {
    if (createFormState === null) return null;

    return (
      <UserFormPane
        mode="create"
        values={createFormState.values}
        onChange={changeCreateUserValues}
        fieldErrors={{
          ...userCreateWrite.fieldErrors,
          ...createUserFieldErrors,
          ...(liveInitialPasswordError === undefined ? {} : { password: liveInitialPasswordError }),
        }}
        banner={<SaveErrorBanner error={userCreateWrite.error} />}
        departmentOptions={userDepartmentOptionsFor(createFormState.values)}
        plantOptions={selectableOptions(plantOptions, createFormState.values.plantId)}
        statusOptions={userStatusSelectOptionsFor(createFormState.values)}
        statusDisabledReason={statusDisabledReason}
        isActive
        isDirty={isCreateUserDirty}
        isSaving={userCreateWrite.isSaving}
        onSave={handleSaveUser}
        onCancel={closeUserCreateForm}
        showHeading={false}
        createExtraField={
          <>
            <div className="field-cell users-roles-create-worker">
              <FieldLabel
                htmlFor={createWorkerInputId}
                label={t.workerLink.createLabel}
                optionalMark={t.user.optionalMark}
              />
              <TextField
                id={createWorkerInputId}
                fullWidth
                value={createWorkerNo}
                placeholder={t.workerLink.inputPlaceholderConnect}
                onChange={(event) => {
                  setCreateWorkerNo(event.target.value);
                  setCreateWorkerError(null);
                }}
                error={
                  createWorkerError === null ? undefined : (
                    <span className="visually-hidden">{createWorkerError}</span>
                  )
                }
              />
            </div>
            {createWorkerError !== null && (
              <div className="users-roles-create-worker-error" aria-hidden>
                <WorkerNoError message={createWorkerError} />
              </div>
            )}
          </>
        }
        showActions={false}
        onDeactivate={() => undefined}
        onActivate={() => undefined}
        onResetPassword={() => undefined}
      />
    );
  };

  const renderUserFormPane = (): ReactNode => {
    if (selectedAppUserId === null) {
      return <p className="users-roles-select-hint">{t.user.empty.notSelected}</p>;
    }

    if (userDetail.isError) {
      return (
        <section className="pane" aria-label={t.panes.userForm}>
          <LoadErrorBanner error={userDetail.error} onRetry={reloadUserDetail} />
        </section>
      );
    }

    if (userDetail.data === undefined || formState === null) {
      return (
        <section className="pane" aria-label={t.panes.userForm}>
          <div role="status" aria-label={t.loading.userDetail}>
            <SkeletonText lines={4} />
          </div>
        </section>
      );
    }

    return (
      <UserFormPane
        mode="edit"
        values={formState.values}
        onChange={changeUserValues}
        fieldErrors={{ ...userWrite.fieldErrors, ...userFieldErrors }}
        banner={<SaveErrorBanner error={userWrite.error} onReload={reloadUserDetail} />}
        departmentOptions={userDepartmentOptionsFor(formState.values)}
        statusOptions={userStatusSelectOptionsFor(formState.values)}
        statusDisabledReason={statusDisabledReason}
        isActive={userDetail.data.appUser.isActive}
        isDirty={isUserDirty}
        isSaving={userWrite.isSaving}
        onSave={handleSaveAll}
        onCancel={handleCancelUserEdit}
        showActions={false}
        onDeactivate={() => {
          userDeactivateWrite.reset();
          setIsDeactivateOpen(true);
        }}
        onActivate={() => {
          userActivateWrite.reset();
          setIsActivateOpen(true);
        }}
        onResetPassword={() => {
          userResetPasswordWrite.reset();
          setIsResetPasswordOpen(true);
        }}
        workerField={
          <WorkerLinkField
            key={selectedAppUserId}
            appUserId={selectedAppUserId}
            departmentLabel={(departmentId) => lookupLabel(departmentOptions, departmentId)}
          />
        }
      />
    );
  };

  const renderRoleAssignPane = (): ReactNode => {
    if (selectedAppUserId === null) return null;

    const roleAssignFailure = userRoleList.isError
      ? { error: userRoleList.error, retry: () => void userRoleList.refetch() }
      : roleOptions.isError
        ? { error: roleOptions.error, retry: roleOptions.refetch }
        : null;

    return (
      <RoleAssignPane
        choices={toRoleChoices(roleOptions.entries, roleSelection)}
        isLoading={userRoleList.isPending || roleOptions.isLoading}
        optionsNotice={roleAssignFailure === null ? renderOptionsNotice([roleOptions]) : null}
        loadError={
          roleAssignFailure === null ? null : (
            <LoadErrorBanner error={roleAssignFailure.error} onRetry={roleAssignFailure.retry} />
          )
        }
        banner={<SaveErrorBanner error={roleAssignWrite.error} />}
        isDirty={isRoleAssignDirty}
        isSaving={roleAssignWrite.isSaving}
        onToggle={handleToggleRole}
        onSave={handleSaveRoleAssign}
        onCancel={handleCancelRoleAssign}
        showActions={false}
      />
    );
  };

  const renderDataScopePane = (): ReactNode => {
    if (selectedAppUserId === null) return null;

    return (
      <DataScopePane
        drafts={dataScopeDrafts}
        isLoading={dataScopeList.isPending}
        businessUnitEntries={businessUnitOptions.entries}
        plantEntries={plantOptions.entries}
        optionsNotice={renderOptionsNotice([businessUnitOptions, plantOptions])}
        loadError={
          dataScopeList.isError ? (
            <LoadErrorBanner
              error={dataScopeList.error}
              onRetry={() => void dataScopeList.refetch()}
            />
          ) : null
        }
        banner={<SaveErrorBanner error={dataScopeWrite.error} />}
        isDirty={isDataScopeDirty}
        isSaving={dataScopeWrite.isSaving}
        onAdd={() => {
          openDataScopeDialog(createDataScopeDraft(), true);
        }}
        onEdit={(draftId) => {
          const found = dataScopeDrafts.find((draft) => draft.draftId === draftId);

          if (found !== undefined) openDataScopeDialog(found, false);
        }}
        onRemove={(draftId) => {
          changeDataScopeDrafts((drafts) => removeDataScopeDraft(drafts, draftId));
        }}
        onSave={handleSaveDataScopes}
        showActions={false}
        onCancel={handleCancelDataScopes}
      />
    );
  };

  const usersTabContent = userListForbidden ? (
    <section className="pane" aria-label={t.panes.userList}>
      <LoadErrorBanner error={userList.error} onRetry={() => void userList.refetch()} />
    </section>
  ) : (
    <div className="users-roles-workspace">
      <section ref={aboveRef} className="pane users-roles-search" aria-label={t.filters.pane}>
        <UserFilterBar
          appliedFilters={filters}
          onApplyFilters={applyFilters}
          departmentOptions={selectableOptions(departmentOptions, filters.departmentId)}
          optionsNotice={renderOptionsNotice([departmentOptions, userStatusOptions])}
        />
      </section>

      <div
        ref={splitRef}
        className={`po-board-split inspection-split users-roles-split${layout.orientation === 'column' ? ' is-stacked' : ''}`}
        style={{ ...split.style, ...layout.style }}
        data-left-collapsed={split.collapsed ? 'true' : undefined}
      >
        <UserListPane
          head={
            <PaneListHead
              title={t.panes.userList}
              collapse={{ ...listCollapse, count: userList.data?.page.total }}
              action={
                <ListAddButton
                  label={t.actions.addUserTarget}
                  disabled={isCreatingUser}
                  onClick={handleAddUser}
                />
              }
            />
          }
          users={users}
          isLoading={userList.isPending}
          appliedFilters={filters}
          onApplyFilters={applyFilters}
          departmentNameOf={(departmentId) => lookupLabel(departmentOptions, departmentId)}
          statusNameOf={(statusCode) => lookupLabel(userStatusOptions, statusCode)}
          pageView={userPageView}
          pageMeta={userList.data?.page ?? null}
          onChangePage={changeUserPage}
          pageSizes={LIST_PAGE_SIZES}
          onChangePageSize={changeUserPageSize}
          selectedAppUserId={selectedAppUserId}
          onSelect={selectUser}
          loadError={
            userList.isError ? (
              <LoadErrorBanner error={userList.error} onRetry={() => void userList.refetch()} />
            ) : null
          }
        />

        <PaneSplitter
          label={messages.common.inspectionHub.splitter}
          ratio={split.ratio}
          onChange={split.commit}
          onReset={split.reset}
          collapse={{ ...listCollapse, count: userList.data?.page.total }}
        />
        {layout.orientation === 'column' && (
          <PaneHeightSplitter
            label={messages.common.inspectionHub.heightSplitter}
            height={layout.listHeight}
            onChange={layout.changeListHeight}
            onReset={layout.resetListHeight}
            collapse={listCollapse}
          />
        )}

        <section
          className="pane users-roles-settings detail-foot-fill"
          aria-label={t.panes.userSettings}
        >
          {selectedAppUserId === null ? (
            userList.data !== undefined && users.length === 0 ? (
              <EmptyState
                size="sm"
                className="users-roles-pick-empty"
                icon={
                  <span className="inspection-standard-empty-icon">
                    <Icon name="person_search" size={20} />
                  </span>
                }
                title={t.pickUser.noUsersTitle}
                description={t.pickUser.noUsersHint}
              />
            ) : (
              <EmptyState
                size="sm"
                className="users-roles-pick-empty"
                icon={
                  <span className="inspection-standard-empty-icon">
                    <Icon name="person" size={20} />
                  </span>
                }
                title={t.pickUser.title}
                description={t.pickUser.hint}
              />
            )
          ) : (
            <>
              {renderUserFormPane()}
              {renderRoleAssignPane()}
              {renderDataScopePane()}
              {userDetail.data !== undefined && (
                <div className="form-actions users-roles-settings-actions detail-foot-actions">
                  <Button
                    variant="outlined"
                    disabled={!isSettingsDirty || isSettingsSaving}
                    onClick={handleCancelAll}
                  >
                    {messages.common.cancel}
                  </Button>
                  <Button
                    disabled={!isSettingsDirty || isSettingsSaving}
                    loading={isSettingsSaving}
                    onClick={handleSaveAll}
                  >
                    {messages.common.save}
                  </Button>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {isCreatingUser && createFormState !== null && (
        <Dialog
          className="dialog-icon-add"
          open
          onClose={closeUserCreateForm}
          size="lg"
          title={t.actions.addUser}
          closeOnBackdropClick={false}
          showCloseButton={false}
          footer={
            <>
              <Button variant="outlined" onClick={closeUserCreateForm}>
                {messages.common.cancel}
              </Button>
              <Button
                disabled={
                  createFormState.values.loginId.trim() === '' ||
                  createFormState.values.password === '' ||
                  createFormState.values.userName.trim() === '' ||
                  createFormState.values.plantId === '' ||
                  userCreateWrite.isSaving ||
                  isCheckingWorker
                }
                loading={userCreateWrite.isSaving || isCheckingWorker}
                onClick={() => void handleCreateUser()}
              >
                {t.actions.addUser}
              </Button>
            </>
          }
        >
          <div className="users-roles-create-dialog">{renderUserCreateForm()}</div>
        </Dialog>
      )}
    </div>
  );

  const renderRoleCreatePane = (): ReactNode => {
    if (roleCreateValues === null) return null;

    return (
      <RoleFormPane
        mode="create"
        values={roleCreateValues}
        onChange={changeRoleCreateValues}
        fieldErrors={{ ...roleCreateWrite.fieldErrors, ...roleCreateFieldErrors }}
        banner={<SaveErrorBanner error={roleCreateWrite.error} />}
        editability={null}
        deactivateDisabledReason={null}
        isDirty
        isSaving={roleCreateWrite.isSaving}
        onSave={handleCreateRole}
        onCancel={closeRoleCreateForm}
        onDeactivate={() => undefined}
        showActions={false}
      />
    );
  };

  const renderRoleFormPane = (): ReactNode => {
    if (selectedRoleId === null) return null;

    if (roleDetail.isError) {
      return (
        <section className="pane" aria-label={t.panes.roleForm}>
          <LoadErrorBanner error={roleDetail.error} onRetry={reloadRoleDetail} />
        </section>
      );
    }

    if (roleDetail.data === undefined || roleFormState === null) {
      return (
        <section className="pane" aria-label={t.panes.roleForm}>
          <div role="status" aria-label={t.loading.roleDetail}>
            <SkeletonText lines={3} />
          </div>
        </section>
      );
    }

    return (
      <RoleFormPane
        mode="edit"
        values={roleFormState.values}
        onChange={changeRoleValues}
        fieldErrors={{ ...roleWrite.fieldErrors, ...roleFieldErrors }}
        banner={<SaveErrorBanner error={roleWrite.error} onReload={reloadRoleDetail} />}
        editability={roleDetail.data.editability}
        deactivateDisabledReason={
          roleDetail.data.role.isActive === false ? t.actionReasons.deactivateRoleAlreadyDone : null
        }
        isDirty={isRoleDirty}
        isSaving={roleWrite.isSaving}
        onSave={handleSaveRole}
        onCancel={handleCancelRoleEdit}
        onDeactivate={() => {
          roleDeactivateWrite.reset();
          setIsRoleDeactivateOpen(true);
        }}
        showHeading
        showActions={false}
      />
    );
  };

  const renderPermissionGridPane = (): ReactNode => {
    if (selectedRoleId === null) return null;

    const selectedRole =
      roleDetail.data?.role ?? roles.find((row) => row.roleId === selectedRoleId);

    if (selectedRole === undefined && roleDetail.isError) return null;

    const permissionFailure = rolePermissions.isError
      ? { error: rolePermissions.error, retry: () => void rolePermissions.refetch() }
      : permissionCatalog.isError
        ? { error: permissionCatalog.error, retry: () => void permissionCatalog.refetch() }
        : null;

    return (
      <PermissionGridPane
        roleLabel={selectedRole?.roleCode ?? ''}
        groups={permissionGroups}
        isLoading={
          rolePermissions.isPending || permissionCatalog.isPending || selectedRole === undefined
        }
        loadError={
          permissionFailure === null ? null : (
            <LoadErrorBanner error={permissionFailure.error} onRetry={permissionFailure.retry} />
          )
        }
        banner={<PermissionSaveBanner error={permissionWrite.error} />}
        unlistedNotice={
          hasUnlistedPermission ? <p className="field-note">{t.permission.unlistedNotice}</p> : null
        }
        isDirty={isPermissionDirty}
        isSaving={permissionWrite.isSaving}
        onToggle={handleTogglePermission}
        onSetGroup={handleSetPermissionGroup}
        onSelectAll={handleSelectAllPermissions}
        onClearAll={handleClearAllPermissions}
        onSave={handleSavePermissions}
        onCancel={handleCancelPermissions}
        showActions={false}
      />
    );
  };

  const rolesTabContent = roleListForbidden ? (
    <section className="pane" aria-label={t.panes.roleList}>
      <LoadErrorBanner error={roleList.error} onRetry={() => void roleList.refetch()} />
    </section>
  ) : (
    <div className="users-roles-workspace">
      <section ref={aboveRef} className="pane users-roles-search" aria-label={t.filters.rolePane}>
        <RoleFilterBar appliedFilters={roleFilters} onApplyFilters={applyRoleFilters} />
      </section>

      <div
        ref={splitRef}
        className={`po-board-split inspection-split users-roles-split${layout.orientation === 'column' ? ' is-stacked' : ''}`}
        style={{ ...split.style, ...layout.style }}
        data-left-collapsed={split.collapsed ? 'true' : undefined}
      >
        <RoleListPane
          head={
            <PaneListHead
              title={t.panes.roleList}
              collapse={{ ...listCollapse, count: roleList.data?.page.total }}
              action={
                <ListAddButton
                  label={t.actions.addRoleTarget}
                  disabled={isCreatingRole}
                  onClick={handleAddRole}
                />
              }
            />
          }
          roles={roles}
          isLoading={roleList.isPending}
          appliedFilters={roleFilters}
          onApplyFilters={applyRoleFilters}
          pageView={rolePageView}
          pageMeta={roleList.data?.page ?? null}
          onChangePage={changeRolePage}
          pageSizes={LIST_PAGE_SIZES}
          onChangePageSize={changeRolePageSize}
          selectedRoleId={selectedRoleId}
          onSelect={selectRole}
          loadError={
            roleList.isError ? (
              <LoadErrorBanner error={roleList.error} onRetry={() => void roleList.refetch()} />
            ) : null
          }
        />

        <PaneSplitter
          label={messages.common.inspectionHub.splitter}
          ratio={split.ratio}
          onChange={split.commit}
          onReset={split.reset}
          collapse={{ ...listCollapse, count: roleList.data?.page.total }}
        />
        {layout.orientation === 'column' && (
          <PaneHeightSplitter
            label={messages.common.inspectionHub.heightSplitter}
            height={layout.listHeight}
            onChange={layout.changeListHeight}
            onReset={layout.resetListHeight}
            collapse={listCollapse}
          />
        )}

        <section
          className="pane users-roles-settings users-roles-role-settings"
          aria-label={t.panes.roleSettings}
        >
          {selectedRoleId === null ? (
            roleList.data !== undefined && roles.length === 0 ? (
              <EmptyState
                size="sm"
                className="users-roles-pick-empty"
                icon={
                  <span className="inspection-standard-empty-icon">
                    <Icon name="search_off" size={20} />
                  </span>
                }
                title={t.pickRole.noRolesTitle}
                description={t.pickRole.noRolesHint}
              />
            ) : (
              <EmptyState
                size="sm"
                className="users-roles-pick-empty"
                icon={
                  <span className="inspection-standard-empty-icon">
                    <Icon name="badge" size={20} />
                  </span>
                }
                title={t.pickRole.title}
                description={t.pickRole.hint}
              />
            )
          ) : (
            <>
              {renderRoleFormPane()}
              {renderPermissionGridPane()}
              {roleDetail.data !== undefined && (
                <div className="form-actions users-roles-settings-actions">
                  <Button
                    variant="outlined"
                    disabled={!isRoleSettingsDirty || isRoleSettingsSaving}
                    onClick={handleCancelRoleSettings}
                  >
                    {messages.common.cancel}
                  </Button>
                  <Button
                    disabled={!isRoleSettingsDirty || isRoleSettingsSaving}
                    loading={isRoleSettingsSaving}
                    onClick={handleSaveRoleSettings}
                  >
                    {messages.common.save}
                  </Button>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {isCreatingRole && roleCreateValues !== null && (
        <Dialog
          className="dialog-icon-add"
          open
          onClose={closeRoleCreateForm}
          size="lg"
          title={t.actions.addRole}
          closeOnBackdropClick={false}
          showCloseButton={false}
          footer={
            <>
              <Button variant="outlined" onClick={closeRoleCreateForm}>
                {messages.common.cancel}
              </Button>
              <Button
                disabled={
                  roleCreateValues.roleCode.trim() === '' ||
                  roleCreateValues.roleName.trim() === '' ||
                  roleCreateWrite.isSaving
                }
                loading={roleCreateWrite.isSaving}
                onClick={handleCreateRole}
              >
                {t.actions.addRole}
              </Button>
            </>
          }
        >
          <div className="users-roles-create-dialog">{renderRoleCreatePane()}</div>
        </Dialog>
      )}
    </div>
  );

  const tabContentOf = (tabId: string): ReactNode => {
    if (tabId === 'users') return usersTabContent;
    if (tabId === 'roles') return rolesTabContent;

    return null;
  };

  return (
    <>
      <div className="users-roles-tabs">
        <Tabs
          className="users-roles-tab-strip"
          aria-label={t.tabs.label}
          value={tab.id}
          onChange={changeTab}
          items={USERS_ROLES_TABS.map((definition) => ({
            value: definition.id,
            label: definition.label,
            content: definition.id === tab.id ? tabContentOf(definition.id) : null,
          }))}
        />
      </div>

      <LeaveGuard
        when={hasUnsavedChanges || isCreateUserDirty}
        discardTitle={t.discard.title}
        discardBody={t.discard.body}
        stayLabel={t.discard.keep}
        leaveLabel={t.discard.confirm}
        showCloseButton={false}
        size="sm"
      />
      {pendingLeave !== null && (
        <Dialog
          className="dialog-icon-undo"
          open
          size="sm"
          title={t.discard.title}
          onClose={() => {
            setPendingLeave(null);
          }}
          closeOnBackdropClick={false}
          showCloseButton={false}
          footer={
            <>
              <Button
                variant="outlined"
                onClick={() => {
                  setPendingLeave(null);
                }}
              >
                {t.discard.keep}
              </Button>
              <Button
                onClick={() => {
                  const action = pendingLeave;
                  setPendingLeave(null);
                  action();
                }}
              >
                {t.discard.confirm}
              </Button>
            </>
          }
        >
          <p>{t.discard.body}</p>
        </Dialog>
      )}

      {isDeactivateOpen && selectedAppUserId !== null && (
        <DeactivateDialog
          open
          title={t.dialog.deactivateUserTitle}
          description={t.dialog.deactivateUserDescription}
          warning={t.dialog.deactivateUserWarning}
          target={
            userDetail.data === undefined
              ? undefined
              : {
                  caption: t.dialog.deactivateUserCaption,
                  name: userDetail.data.appUser.userName,
                  meta: t.dialog.deactivateUserLoginId(userDetail.data.appUser.loginId),
                }
          }
          showCloseButton={false}
          onClose={() => {
            setIsDeactivateOpen(false);
            userDeactivateWrite.reset();
          }}
          onConfirm={() => {
            if (selectedAppUserId === null) return;

            userDeactivateWrite.write(undefined);
          }}
          isSaving={userDeactivateWrite.isSaving}
          banner={<SaveErrorBanner error={userDeactivateWrite.error} onReload={reloadUserDetail} />}
        />
      )}

      {isActivateOpen && selectedAppUserId !== null && (
        <DeactivateDialog
          open
          title={t.dialog.activateUserTitle}
          description={t.dialog.activateUserDescription}
          warning={t.dialog.activateUserNote}
          noteTone="info"
          confirmLabel={t.actions.activate}
          iconClassName="dialog-icon-restart"
          target={
            userDetail.data === undefined
              ? undefined
              : {
                  caption: t.dialog.activateUserCaption,
                  name: userDetail.data.appUser.userName,
                  meta: t.dialog.deactivateUserLoginId(userDetail.data.appUser.loginId),
                }
          }
          showCloseButton={false}
          onClose={() => {
            setIsActivateOpen(false);
            userActivateWrite.reset();
          }}
          onConfirm={() => {
            if (selectedAppUserId === null) return;

            userActivateWrite.write(undefined);
          }}
          isSaving={userActivateWrite.isSaving}
          banner={<SaveErrorBanner error={userActivateWrite.error} onReload={reloadUserDetail} />}
        />
      )}

      {isResetPasswordOpen && selectedAppUserId !== null && (
        <ResetPasswordDialog
          open
          onClose={() => {
            setIsResetPasswordOpen(false);
            userResetPasswordWrite.reset();
          }}
          onConfirm={() => {
            if (selectedAppUserId === null) return;

            userResetPasswordWrite.write(undefined);
          }}
          isSaving={userResetPasswordWrite.isSaving}
          banner={<SaveErrorBanner error={userResetPasswordWrite.error} />}
        />
      )}

      <TemporaryPasswordDialog issued={issuedPassword} onClose={() => setIssuedPassword(null)} />

      {isRoleDeactivateOpen && selectedRoleId !== null && (
        <DeactivateDialog
          open
          title={t.dialog.deactivateRoleTitle}
          description={t.dialog.deactivateRoleDescription}
          warning={t.dialog.deactivateRoleWarning}
          target={
            roleDetail.data === undefined
              ? undefined
              : {
                  caption: t.dialog.deactivateRoleCaption,
                  name:
                    messages.roleNames[roleDetail.data.role.roleCode] ??
                    roleDetail.data.role.roleName,
                  meta: t.dialog.deactivateRoleCode(roleDetail.data.role.roleCode),
                }
          }
          showCloseButton={false}
          onClose={() => {
            setIsRoleDeactivateOpen(false);
            roleDeactivateWrite.reset();
          }}
          onConfirm={() => {
            if (selectedRoleId === null) return;

            roleDeactivateWrite.write(undefined);
          }}
          isSaving={roleDeactivateWrite.isSaving}
          banner={<SaveErrorBanner error={roleDeactivateWrite.error} onReload={reloadRoleDetail} />}
        />
      )}

      {editingDataScope !== null && selectedAppUserId !== null && (
        <DataScopeFormDialog
          draft={editingDataScope}
          isNew={isEditingNewDataScope}
          otherDrafts={dataScopeDrafts}
          businessUnitOptions={selectableOptions(
            businessUnitOptions,
            editingDataScope.businessUnitId,
          )}
          plantOptions={selectableOptions(plantOptions, editingDataScope.plantId)}
          onClose={() => {
            setEditingDataScope(null);
          }}
          onConfirm={(next) => {
            changeDataScopeDrafts((drafts) => upsertDataScopeDraft(drafts, next));
            setEditingDataScope(null);
          }}
        />
      )}
    </>
  );
};
