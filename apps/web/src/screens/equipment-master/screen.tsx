import { AlertBanner, Button, SkeletonText, Tabs, useToast } from '@crefle/web-ui';
import { createIdempotencyKey, type ApiError, type components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';

import './layout.css';

import {
  inPlant,
  useMasterDataPlant,
  useOnMasterDataPlantChange,
} from '../../patterns/master-data-plant';
import { useApiClient } from '../../patterns/api-context';
import { lookupDisplayLabel, type LookupSource } from '../../patterns/lookup-display';
import { SaveErrorBanner, codeLockMessage, useMasterWrite } from '../../patterns/master';
import { runRequest, toApiError } from '../../patterns/request';
import { BoardFrame } from '../../patterns/board-frame';
import {
  CODE_GROUPS,
  type CodeOption,
  defaultEquipmentFilters,
  groupDeactivateImpact,
  lineLocationOptions,
  lookupLabel,
  selectableOptions,
  statusLabel,
  toCodeLabels,
} from './code-options';
import { DeactivateConfirmDialog } from './deactivate-confirm-dialog';
import {
  DetailNotSelected,
  EquipmentDetailHead,
  InspectionItemDetailHead,
  LineFacts,
} from './detail-panes';
import { DiscardConfirmDialog } from './discard-confirm-dialog';
import { EquipmentFormDialog } from './equipment-form-dialog';
import { EquipmentPickDialog } from './equipment-pick-dialog';
import { ItemLinesView } from './item-lines-view';
import { LineEquipmentPane } from './line-equipment-pane';
import { LineItemsPane } from './line-items-pane';
import { useEquipmentListPane } from './equipment-list-pane';
import { EQUIPMENT_FORM_FIELDS, validateEquipment } from './equipment-validation';
import {
  LINE_LOCATION_WAREHOUSE_TYPES,
  useWorkOrderLocations,
} from '../work-order/resource-queries';
import { GroupFormDialog } from './group-form-dialog';
import { GroupFormPane, type LocationField } from './group-form-pane';
import { InspectionAssignDialog } from './inspection-assign-dialog';
import { InspectionItemDialog } from './inspection-item-dialog';
import { useInspectionItemPane } from './inspection-item-pane';
import { INSPECTION_ITEM_FIELDS, validateInspectionItem } from './inspection-item-validation';
import { InspectionItemsPane } from './inspection-items-pane';
import { resolutionText } from './inspection-resolution';
import {
  toAssignmentInput,
  toDraftRow,
  validateRows,
  type RowErrors,
} from './inspection-assignment';
import { useGroupListPane } from './group-list-pane';
import { buildGroupRows, selfAndDescendantIds } from './group-tree';
import { GROUP_FORM_FIELDS, validateGroup } from './group-validation';
import { LoadErrorBanner } from './load-error-banner';
import {
  carriedFrom,
  emptyCarriedValues,
  emptyEquipmentFormValues,
  emptyGroupFormValues,
  equipmentToFormValues,
  emptyInspectionItemValues,
  groupToFormValues,
  inspectionItemToFormValues,
  isSameEquipmentValues,
  isSameGroupValues,
  toEquipmentCreate,
  toEquipmentUpdate,
  toGroupCreate,
  toGroupUpdate,
  toInspectionItemCreate,
  toInspectionItemUpdate,
} from './mappers';
import {
  FIRST_PAGE,
  type ListPaging,
  equipmentDetailPath,
  equipmentInspectionPath,
  equipmentKeys,
  groupDetailPath,
  groupInspectionPath,
  groupKeys,
  inspectionItemDetailPath,
  inspectionKeys,
  useCodeValues,
  useEquipmentDetail,
  useEquipmentInspectionItems,
  useEquipmentList,
  useGroupDetail,
  useGroupInspectionItems,
  useGroupList,
  useGroupOptions,
  useInspectionItemDetail,
  useInspectionItemList,
  useInspectionItemMaster,
  useDepartmentOptions,
  useLookupOptions,
  useUomOptions,
} from './queries';
import type {
  AssignmentDraftRow,
  CarriedEquipmentValues,
  Equipment,
  EquipmentFilters,
  EquipmentFormValues,
  EquipmentGroup,
  EquipmentInspectionItem,
  GroupFilters,
  GroupFormValues,
  InspectionItemFilters,
  InspectionItemFormValues,
  LookupEntry,
} from './types';
import { ListAddButton } from '../../patterns/po-board';

const t = messages.equipmentMaster;

type EquipmentGroupDetailResponse = components['schemas']['EquipmentGroupDetailResponse'];

const CREATE_FORM_SOURCE = Symbol('equipment-group-create');

type GroupFormSource = EquipmentGroupDetailResponse | typeof CREATE_FORM_SOURCE;

interface GroupFormState {
  source: GroupFormSource;
  baseline: GroupFormValues;
  values: GroupFormValues;
}

const NO_EXPANDED_IDS: ReadonlySet<number> = new Set();
const NO_BLOCKED_IDS: ReadonlySet<number> = new Set();

const parentOptionLabel = (group: EquipmentGroup): string => {
  const name = `${group.groupCode} · ${group.groupName}`;
  return group.isActive ? name : `${name}${t.values.inactiveSuffix}`;
};

const ensureCurrentParent = (
  selectable: CodeOption[],
  current: string,
  all: EquipmentGroup[],
  source: LookupSource<LookupEntry>,
): CodeOption[] => {
  if (current === '' || selectable.some((option) => option.value === current)) return selectable;

  const found = all.find((group) => String(group.equipmentGroupId) === current);

  return [
    ...selectable,
    {
      value: current,
      label:
        found === undefined
          ? lookupDisplayLabel(source, current)
          : `${parentOptionLabel(found)}${t.values.parentCycleSuffix}`,
    },
  ];
};

const ensureNumericOption = (
  options: CodeOption[],
  current: string,
  source: LookupSource<LookupEntry>,
): CodeOption[] =>
  current === '' || options.some((option) => option.value === current)
    ? options
    : [...options, { value: current, label: lookupDisplayLabel(source, current) }];

export const EquipmentMasterScreen = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();
  const { client, etags } = useApiClient();
  const queryClient = useQueryClient();

  const plant = useMasterDataPlant(searchParams.get('plant') ?? '');
  const filters = useMemo<GroupFilters>(
    () => ({
      q: searchParams.get('q') ?? '',
      plantId: plant.picked,
      includeInactive: searchParams.get('inactive') === '1',
    }),
    [searchParams, plant.picked],
  );

  const viewParam = searchParams.get('view');
  const activeView =
    viewParam === 'inspection-items' || viewParam === 'equipment' || viewParam === 'items'
      ? viewParam
      : 'assets';
  const tabParam = searchParams.get('tab');
  const activeTab =
    tabParam === 'inspection' || tabParam === 'equipment' || tabParam === 'items'
      ? tabParam
      : 'group';

  const equipmentFilters = useMemo<EquipmentFilters>(
    () => ({
      q: searchParams.get('eq') ?? '',
      equipmentTypeCode: searchParams.get('eqtype') ?? '',
      productionLineId: searchParams.get('eqline') ?? '',
      calibrationRequired: false,
      includeInactive: searchParams.get('eqinactive') === '1',
      includeDisposed: searchParams.get('disposed') === '1',
    }),
    [searchParams],
  );

  const isCreateMode = searchParams.get('mode') === 'create';
  const listSelectedGroupId = Number(searchParams.get('grp') ?? '') || null;
  const selectedGroupId = isCreateMode ? null : listSelectedGroupId;

  const [groupPaging, setGroupPaging] = useState<ListPaging>(FIRST_PAGE);
  const [equipmentPaging, setEquipmentPaging] = useState<ListPaging>(FIRST_PAGE);
  const [inspectionItemPaging, setInspectionItemPaging] = useState<ListPaging>(FIRST_PAGE);
  const toFirstPage = (paging: ListPaging): ListPaging =>
    paging.page === 1 ? paging : { ...paging, page: 1 };

  const groupList = useGroupList(
    { ...filters, plantId: plant.plantId },
    groupPaging,
    !plant.isChecking,
  );
  const groupItems = useMemo(() => groupList.data?.items ?? [], [groupList.data]);
  const lookups = useLookupOptions();
  const departments = useDepartmentOptions();
  const detail = useGroupDetail(selectedGroupId);
  const equipmentTypeValues = useCodeValues(CODE_GROUPS.equipmentType);
  const equipmentTypeOptions = useMemo(
    () => toCodeLabels(equipmentTypeValues.data ?? []),
    [equipmentTypeValues.data],
  );
  const equipmentTypeCodes = useMemo(
    () => (equipmentTypeValues.data ?? []).map((value) => value.code),
    [equipmentTypeValues.data],
  );

  const equipmentList = useEquipmentList(
    plant.plantId,
    equipmentFilters,
    equipmentTypeCodes,
    equipmentTypeValues.data !== undefined,
    activeView === 'equipment' && !plant.isChecking,
    equipmentPaging,
  );
  const [selectedEquipmentId, setSelectedEquipmentId] = useState<number | null>(null);
  const pickedEquipment = useEquipmentDetail(selectedEquipmentId);
  const pickedEquipmentInspections = useEquipmentInspectionItems(
    activeView === 'equipment' ? selectedEquipmentId : null,
  );
  const lineMembers = useEquipmentList(
    '',
    { ...defaultEquipmentFilters, productionLineId: String(selectedGroupId ?? '') },
    equipmentTypeCodes,
    equipmentTypeValues.data !== undefined,
    activeView === 'assets' && activeTab === 'equipment' && selectedGroupId !== null,
  );
  const plantLines = useGroupOptions(
    activeView === 'equipment' || activeView === 'items' ? plant.plantId : '',
  );
  const plantLineOptions = useMemo<CodeOption[]>(
    () =>
      plantLines.groups.map((group) => ({
        value: String(group.equipmentGroupId),
        label: group.isActive ? group.groupName : `${group.groupName}${t.values.inactiveSuffix}`,
      })),
    [plantLines.groups],
  );
  const itemLineOptions = useMemo<CodeOption[]>(
    () =>
      plantLines.groups.map((group) => ({
        value: String(group.equipmentGroupId),
        label: `${group.groupCode} ${group.groupName}${group.isActive ? '' : t.values.inactiveSuffix}`,
      })),
    [plantLines.groups],
  );
  const activeItemLineOptions = useMemo<CodeOption[]>(
    () =>
      itemLineOptions.filter((option) =>
        plantLines.groups.some(
          (group) => group.isActive && String(group.equipmentGroupId) === option.value,
        ),
      ),
    [itemLineOptions, plantLines.groups],
  );
  const statusValues = useCodeValues(CODE_GROUPS.equipmentStatus);
  const statusOptions = useMemo(() => toCodeLabels(statusValues.data ?? []), [statusValues.data]);
  const cycleValues = useCodeValues(CODE_GROUPS.cycleType);
  const cycleOptions = useMemo(() => toCodeLabels(cycleValues.data ?? []), [cycleValues.data]);
  const inspectionTypeValues = useCodeValues(CODE_GROUPS.equipmentInspectionType);
  const labelMapOf = (options: readonly CodeOption[]): ReadonlyMap<string, string> =>
    new Map(options.map((option) => [option.value, option.label]));
  const cycleLabels = labelMapOf(cycleOptions);
  const groupLabels = useMemo(
    () =>
      new Map(
        [...groupItems, ...plantLines.groups].map((group) => [
          group.equipmentGroupId,
          `${group.groupCode} · ${group.groupName}`,
        ]),
      ),
    [groupItems, plantLines.groups],
  );
  const inspectionTypeLabels = labelMapOf(toCodeLabels(inspectionTypeValues.data ?? []));
  const equipmentItems = equipmentList.data?.items ?? [];

  const expandableIds = useMemo(() => {
    const known = new Set(groupItems.map((item) => item.equipmentGroupId));
    const parents = new Set<number>();

    for (const item of groupItems) {
      const parentId = item.parentGroupId;
      if (
        parentId !== null &&
        parentId !== undefined &&
        parentId !== item.equipmentGroupId &&
        known.has(parentId)
      ) {
        parents.add(parentId);
      }
    }

    return parents;
  }, [groupItems]);

  const [expansion, setExpansion] = useState<{
    key: string;
    ids: ReadonlySet<number>;
  } | null>(null);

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

  const expansionKey = JSON.stringify(filters);

  if (groupList.data !== undefined && expansion?.key !== expansionKey) {
    setExpansion({ key: expansionKey, ids: expandableIds });
  }

  const expandedIds = expansion?.ids ?? NO_EXPANDED_IDS;

  const groupRows = useMemo(
    () => buildGroupRows(groupItems, expandedIds),
    [groupItems, expandedIds],
  );

  const [formState, setFormState] = useState<GroupFormState | null>(null);

  const formSource: GroupFormSource | null = isCreateMode
    ? CREATE_FORM_SOURCE
    : (detail.data ?? null);

  if (formSource !== null && formState?.source !== formSource) {
    const seeded =
      formSource === CREATE_FORM_SOURCE
        ? emptyGroupFormValues()
        : groupToFormValues(formSource.equipmentGroup);
    setFormState({ source: formSource, baseline: seeded, values: seeded });
  }

  const formValues = formState?.values ?? emptyGroupFormValues();
  const isDirty = formState !== null && !isSameGroupValues(formState.values, formState.baseline);
  const deactivateNoteId = useId();

  const groupOptions = useGroupOptions(formValues.plantId);
  const groupLookupSource = useMemo<LookupSource<LookupEntry>>(
    () => ({
      entries: groupOptions.groups.map((group) => ({
        value: String(group.equipmentGroupId),
        label: `${group.groupCode} · ${group.groupName}`,
        isActive: group.isActive,
      })),
      isError: groupOptions.isError,
      isLoading: groupOptions.isLoading,
    }),
    [groupOptions.groups, groupOptions.isError, groupOptions.isLoading],
  );

  const cycleBlockedIds = useMemo(
    () =>
      selectedGroupId === null
        ? NO_BLOCKED_IDS
        : selfAndDescendantIds(groupOptions.groups, selectedGroupId),
    [groupOptions.groups, selectedGroupId],
  );

  const formPlantId = formValues.plantId === '' ? null : Number(formValues.plantId);
  const lineLocations = useWorkOrderLocations(formPlantId);
  const locationOptions = (field: LocationField): CodeOption[] => [
    { value: '', label: t.form.locationNone },
    ...lineLocationOptions(lineLocations, LINE_LOCATION_WAREHOUSE_TYPES[field], formValues[field]),
  ];
  const locationNote =
    formPlantId !== null && lineLocations.truncated ? t.optionsTruncated : undefined;

  const parentOptions: CodeOption[] = useMemo(() => {
    const selectable = groupOptions.groups
      .filter((group) => !cycleBlockedIds.has(group.equipmentGroupId))
      .map((group) => ({
        value: String(group.equipmentGroupId),
        label: parentOptionLabel(group),
      }));

    return [
      { value: '', label: t.form.parentNone },
      ...ensureCurrentParent(
        selectable,
        formValues.parentGroupId,
        groupOptions.groups,
        groupLookupSource,
      ),
    ];
  }, [groupOptions.groups, groupLookupSource, cycleBlockedIds, formValues.parentGroupId]);

  const [localFieldErrors, setLocalFieldErrors] = useState<Record<string, string>>({});

  const codeEditable = detail.data?.editability.codeEditable ?? true;

  const groupWrite = useMasterWrite<GroupFormValues, EquipmentGroup>({
    request: (values, headers) =>
      isCreateMode
        ? client.POST('/mdm/equipment-groups', {
            params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
            body: toGroupCreate(values),
          })
        : client.PUT('/mdm/equipment-groups/{equipmentGroupId}', {
            params: {
              path: { equipmentGroupId: selectedGroupId ?? 0 },
              header: {
                'Idempotency-Key': headers['Idempotency-Key'],
                'If-Match': headers['If-Match'] ?? '',
              },
            },
            body: toGroupUpdate(values, codeEditable),
          }),
    etagPath: selectedGroupId === null ? null : groupDetailPath(selectedGroupId),
    invalidateKeys: [groupKeys.all],
    knownFields: GROUP_FORM_FIELDS,
    onSuccess: (saved) => {
      setLocalFieldErrors({});

      if (isCreateMode) {
        toast.show({ variant: 'success', description: messages.common.created });
        updateParams({ mode: null, grp: String(saved.equipmentGroupId), tab: null });
        return;
      }

      const next = groupToFormValues(saved);
      setFormState((prev) => (prev === null ? prev : { ...prev, baseline: next, values: next }));
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const [assignRows, setAssignRows] = useState<AssignmentDraftRow[] | null>(null);

  const groupInspections = useGroupInspectionItems(selectedGroupId);
  const [inspectionItemFilters, setInspectionItemFilters] = useState<InspectionItemFilters>({
    q: '',
    inspectionTypeCode: '',
    includeInactive: false,
  });
  const [inspectionItemDialog, setInspectionItemDialog] = useState<
    { mode: 'create' } | { mode: 'edit'; equipmentInspectionItemId: number } | null
  >(null);
  const [inspectionItemValues, setInspectionItemValues] =
    useState<InspectionItemFormValues>(emptyInspectionItemValues);
  const [inspectionItemErrors, setInspectionItemErrors] = useState<Record<string, string>>({});

  const inspectionItemList = useInspectionItemList(
    inspectionItemFilters,
    activeView === 'inspection-items' && !plant.isChecking,
    plant.plantId,
    inspectionItemPaging,
  );
  const [selectedInspectionItemId, setSelectedInspectionItemId] = useState<number | null>(null);
  const pickedInspectionItem = useInspectionItemDetail(selectedInspectionItemId);
  const applyInspectionItemFilters = (next: InspectionItemFilters): void => {
    setInspectionItemFilters(next);
    setInspectionItemPaging(toFirstPage);
  };
  const editingItemId =
    inspectionItemDialog?.mode === 'edit' ? inspectionItemDialog.equipmentInspectionItemId : null;
  const inspectionItemDetail = useInspectionItemDetail(editingItemId);
  const judgmentMethodValues = useCodeValues(CODE_GROUPS.inspectionJudgmentMethod);
  const inspectionTypeOptions = useMemo(
    () => toCodeLabels(inspectionTypeValues.data ?? []),
    [inspectionTypeValues.data],
  );
  const judgmentMethodOptions = useMemo(
    () => toCodeLabels(judgmentMethodValues.data ?? []),
    [judgmentMethodValues.data],
  );

  const uomList = useUomOptions();
  const uomSource = useMemo<LookupSource<LookupEntry>>(
    () => ({
      entries: (uomList.data ?? []).map((uom) => ({
        value: String(uom.uomId),
        label: uom.uomName,
        isActive: true,
      })),
      isError: uomList.isError,
      isLoading: uomList.isPending,
    }),
    [uomList.data, uomList.isError, uomList.isPending],
  );
  const uomOptions = useMemo(
    () => selectableOptions(uomSource, inspectionItemValues.uomId),
    [uomSource, inspectionItemValues.uomId],
  );

  const inspectionItemWrite = useMasterWrite<InspectionItemFormValues, EquipmentInspectionItem>({
    request: (values, headers) =>
      editingItemId === null
        ? client.POST('/mdm/equipment-inspection-items', {
            params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
            body: toInspectionItemCreate(values),
          })
        : client.PUT('/mdm/equipment-inspection-items/{equipmentInspectionItemId}', {
            params: {
              path: { equipmentInspectionItemId: editingItemId },
              header: {
                'Idempotency-Key': headers['Idempotency-Key'],
                'If-Match': headers['If-Match'] ?? '',
              },
            },
            body: toInspectionItemUpdate(
              values,
              inspectionItemDetail.data?.editability.codeEditable ?? false,
            ),
          }),
    etagPath: editingItemId === null ? null : inspectionItemDetailPath(editingItemId),
    invalidateKeys: [inspectionKeys.all],
    knownFields: INSPECTION_ITEM_FIELDS,
    onSuccess: (saved) => {
      if (editingItemId === null) setSelectedInspectionItemId(saved.equipmentInspectionItemId);
      setInspectionItemDialog(null);
      setInspectionItemErrors({});
      toast.show({
        variant: 'success',
        description: editingItemId === null ? messages.common.created : messages.common.saved,
      });
    },
  });

  const openInspectionItemCreate = (): void => {
    resetIfIdle(inspectionItemWrite);
    setInspectionItemErrors({});
    setInspectionItemValues(emptyInspectionItemValues(plant.plantId));
    setInspectionItemDialog({ mode: 'create' });
  };

  const openInspectionItemEdit = (item: EquipmentInspectionItem): void => {
    resetIfIdle(inspectionItemWrite);
    setInspectionItemErrors({});
    setInspectionItemValues(inspectionItemToFormValues(item));
    setInspectionItemDialog({
      mode: 'edit',
      equipmentInspectionItemId: item.equipmentInspectionItemId,
    });
  };

  const changeInspectionItemValues = (patch: Partial<InspectionItemFormValues>): void => {
    setInspectionItemValues((prev) => ({ ...prev, ...patch }));

    for (const field of Object.keys(patch)) {
      setInspectionItemErrors((prev) => {
        if (!(field in prev)) return prev;

        const next = { ...prev };

        delete next[field];

        return next;
      });
      inspectionItemWrite.clearFieldError(field);
    }
  };

  const handleSaveInspectionItem = (): void => {
    const errors = validateInspectionItem(inspectionItemValues, {
      isCreate: inspectionItemDialog?.mode === 'create',
    });

    setInspectionItemErrors(errors);

    if (Object.keys(errors).length > 0) return;

    inspectionItemWrite.write(inspectionItemValues);
  };

  const [inspectionTarget, setInspectionTarget] = useState<Equipment | null>(null);

  const inspectionMaster = useInspectionItemMaster(
    assignRows !== null || inspectionTarget !== null,
  );

  const inspectionWrite = useMasterWrite<AssignmentDraftRow[], unknown>({
    request: (rows, headers) =>
      client.PUT('/mdm/equipment-groups/{equipmentGroupId}/inspection-items', {
        params: {
          path: { equipmentGroupId: selectedGroupId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
        body: { items: rows.map(toAssignmentInput) },
      }),
    etagPath: selectedGroupId === null ? null : groupInspectionPath(selectedGroupId),
    invalidateKeys: [inspectionKeys.all],
    knownFields: [],
    onSuccess: () => {
      setAssignRows(null);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const [assignRowErrors, setAssignRowErrors] = useState<Map<number, RowErrors>>(new Map());

  const [equipmentAssignRows, setEquipmentAssignRows] = useState<AssignmentDraftRow[] | null>(null);

  const equipmentInspections = useEquipmentInspectionItems(inspectionTarget?.equipmentId ?? null);

  const equipmentInspectionWrite = useMasterWrite<AssignmentDraftRow[], unknown>({
    request: (rows, headers) =>
      client.PUT('/mdm/equipments/{equipmentId}/inspection-items', {
        params: {
          path: { equipmentId: inspectionTarget?.equipmentId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
        body: { items: rows.map(toAssignmentInput) },
      }),
    etagPath:
      inspectionTarget === null ? null : equipmentInspectionPath(inspectionTarget.equipmentId),
    invalidateKeys: [inspectionKeys.all],
    knownFields: [],
    onSuccess: () => {
      setInspectionTarget(null);
      setEquipmentAssignRows(null);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const [equipmentAssignErrors, setEquipmentAssignErrors] = useState<Map<number, RowErrors>>(
    new Map(),
  );

  const equipmentRows =
    equipmentAssignRows ?? (equipmentInspections.data?.assigned ?? []).map(toDraftRow);

  const handleSaveEquipmentAssignments = (): void => {
    const errors = validateRows(equipmentRows);

    setEquipmentAssignErrors(errors);

    if (errors.size > 0) return;

    equipmentInspectionWrite.write(equipmentRows);
  };

  const openEquipmentInspection = (equipment: Equipment): void => {
    resetIfIdle(equipmentInspectionWrite);
    setEquipmentAssignErrors(new Map());
    setInspectionTarget(equipment);
    setEquipmentAssignRows(null);
  };

  const handleSaveAssignments = (): void => {
    if (assignRows === null) return;

    const errors = validateRows(assignRows);

    setAssignRowErrors(errors);

    if (errors.size > 0) return;

    inspectionWrite.write(assignRows);
  };

  const [isDeactivateOpen, setIsDeactivateOpen] = useState(false);

  const deactivateWrite = useMasterWrite<void, EquipmentGroup>({
    request: (_variables, headers) =>
      client.POST('/mdm/equipment-groups/{equipmentGroupId}:deactivate', {
        params: {
          path: { equipmentGroupId: selectedGroupId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
      }),
    etagPath: selectedGroupId === null ? null : groupDetailPath(selectedGroupId),
    invalidateKeys: [groupKeys.all],
    knownFields: [],
    onSuccess: () => {
      setIsDeactivateOpen(false);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const resetIfIdle = (write: { isSaving: boolean; reset: () => void }): void => {
    if (write.isSaving) return;

    write.reset();
  };

  const [equipmentDialog, setEquipmentDialog] = useState<{
    mode: 'create' | 'edit';
    equipmentId: number | null;
    plantId: string;
  } | null>(null);

  const equipmentDetail = useEquipmentDetail(equipmentDialog?.equipmentId ?? null);

  const [equipmentValues, setEquipmentValues] = useState<EquipmentFormValues>(() =>
    emptyEquipmentFormValues(''),
  );
  const carried: CarriedEquipmentValues =
    equipmentDetail.data === undefined
      ? emptyCarriedValues()
      : carriedFrom(equipmentDetail.data.equipment);
  const [equipmentFieldErrors, setEquipmentFieldErrors] = useState<Record<string, string>>({});

  const equipmentLines = useGroupOptions(equipmentDialog?.plantId ?? '');
  const equipmentLineSource = useMemo<LookupSource<LookupEntry>>(
    () => ({
      entries: equipmentLines.groups.map((group) => ({
        value: String(group.equipmentGroupId),
        label: parentOptionLabel(group),
        isActive: group.isActive,
      })),
      isError: equipmentLines.isError,
      isLoading: equipmentLines.isLoading,
    }),
    [equipmentLines.groups, equipmentLines.isError, equipmentLines.isLoading],
  );
  const equipmentGroupOptions: CodeOption[] = useMemo(
    () => [
      { value: '', label: t.equipmentForm.groupNone },
      ...ensureNumericOption(
        equipmentLines.groups.map((group) => ({
          value: String(group.equipmentGroupId),
          label: parentOptionLabel(group),
        })),
        equipmentValues.productionLineId,
        equipmentLineSource,
      ),
    ],
    [equipmentLines.groups, equipmentLineSource, equipmentValues.productionLineId],
  );

  const equipmentWriteKeys = isDirty ? [equipmentKeys.all] : [equipmentKeys.all, groupKeys.all];
  const groupRefreshPending = useRef(false);
  const markGroupsStaleWhileEditing = () => {
    if (!isDirty) return;
    groupRefreshPending.current = true;
    void queryClient.invalidateQueries({ queryKey: groupKeys.all, refetchType: 'none' });
  };
  useEffect(() => {
    if (isDirty || !groupRefreshPending.current) return;
    groupRefreshPending.current = false;
    void queryClient.invalidateQueries({ queryKey: groupKeys.all });
  }, [isDirty, queryClient]);

  const equipmentWrite = useMasterWrite<EquipmentFormValues, Equipment>({
    request: (values, headers) =>
      equipmentDialog?.mode === 'create'
        ? client.POST('/mdm/equipments', {
            params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
            body: toEquipmentCreate(values, carried, Number(equipmentDialog.plantId || 0)),
          })
        : client.PUT('/mdm/equipments/{equipmentId}', {
            params: {
              path: { equipmentId: equipmentDialog?.equipmentId ?? 0 },
              header: {
                'Idempotency-Key': headers['Idempotency-Key'],
                'If-Match': headers['If-Match'] ?? '',
              },
            },
            body: toEquipmentUpdate(
              values,
              carried,
              equipmentDetail.data?.editability.codeEditable ?? true,
            ),
          }),
    etagPath:
      equipmentDialog?.mode === 'edit' && equipmentDialog.equipmentId !== null
        ? equipmentDetailPath(equipmentDialog.equipmentId)
        : null,
    invalidateKeys: equipmentWriteKeys,
    knownFields: EQUIPMENT_FORM_FIELDS,
    onSuccess: (saved) => {
      markGroupsStaleWhileEditing();
      if (equipmentDialog?.mode === 'create') setSelectedEquipmentId(saved.equipmentId);
      setEquipmentDialog(null);
      setEquipmentFieldErrors({});
      toast.show({
        variant: 'success',
        description:
          equipmentDialog?.mode === 'create' ? messages.common.created : messages.common.saved,
      });
    },
  });

  const [deactivateTarget, setDeactivateTarget] = useState<Equipment | null>(null);

  const equipmentDeactivateWrite = useMasterWrite<void, Equipment>({
    request: (_variables, headers) =>
      client.POST('/mdm/equipments/{equipmentId}:deactivate', {
        params: {
          path: { equipmentId: deactivateTarget?.equipmentId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
      }),
    etagPath: deactivateTarget === null ? null : equipmentDetailPath(deactivateTarget.equipmentId),
    invalidateKeys: equipmentWriteKeys,
    knownFields: [],
    onSuccess: () => {
      markGroupsStaleWhileEditing();
      setDeactivateTarget(null);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const reloadEquipmentDetail = () => {
    void equipmentDetail.refetch();
  };

  const [disposeTarget, setDisposeTarget] = useState<Equipment | null>(null);

  const disposeWrite = useMasterWrite<void, Equipment>({
    request: (_variables, headers) =>
      client.POST('/mdm/equipments/{equipmentId}:dispose', {
        params: {
          path: { equipmentId: disposeTarget?.equipmentId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
      }),
    etagPath: disposeTarget === null ? null : equipmentDetailPath(disposeTarget.equipmentId),
    invalidateKeys: equipmentWriteKeys,
    knownFields: [],
    onSuccess: () => {
      markGroupsStaleWhileEditing();
      setDisposeTarget(null);
      setEquipmentDialog(null);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const resetEditing = () => {
    resetIfIdle(groupWrite);
    resetIfIdle(deactivateWrite);
    resetIfIdle(equipmentWrite);
    resetIfIdle(equipmentDeactivateWrite);
    resetIfIdle(disposeWrite);
    setLocalFieldErrors({});
  };

  const changeFormValues = (patch: Partial<GroupFormValues>) => {
    const plantChanged = patch.plantId !== undefined && patch.plantId !== formState?.values.plantId;
    const nextPatch: Partial<GroupFormValues> = plantChanged
      ? { ...patch, defaultFgLocationId: '' }
      : patch;
    setFormState((prev) =>
      prev === null ? prev : { ...prev, values: { ...prev.values, ...nextPatch } },
    );

    for (const field of Object.keys(patch)) {
      groupWrite.clearFieldError(field);
      setLocalFieldErrors((prev) => {
        if (!(field in prev)) return prev;
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleSaveGroup = () => {
    const errors = validateGroup(formValues, {
      mode: isCreateMode ? 'create' : 'edit',
      cycleBlockedIds,
    });
    setLocalFieldErrors(errors);

    if (Object.keys(errors).length > 0) return;

    groupWrite.write(formValues);
  };

  const handleReloadDetail = () => {
    resetEditing();
    setFormState(null);
    void detail.refetch();
  };

  const [pendingParams, setPendingParams] = useState<Record<string, string | null> | null>(null);

  const navigateWithDraftGuard = (patch: Record<string, string | null>) => {
    if (isDirty) {
      setPendingParams(patch);
      return;
    }

    resetEditing();
    updateParams(patch);
  };

  const handleDiscard = () => {
    if (pendingParams === null) return;

    const patch = pendingParams;
    setPendingParams(null);
    resetEditing();
    updateParams(patch);
  };

  const handleAddGroup = () => {
    navigateWithDraftGuard({ mode: 'create' });
  };

  const handleCancelCreate = () => {
    navigateWithDraftGuard({ mode: null });
  };

  const canRegisterGroup =
    Object.keys(validateGroup(formValues, { mode: 'create', cycleBlockedIds })).length === 0;

  useOnMasterDataPlantChange(plant, () => {
    setSelectedEquipmentId(null);
    setSelectedInspectionItemId(null);
    setEquipmentPaging(toFirstPage);
    setInspectionItemPaging(toFirstPage);
    if (!isDirty) {
      setGroupPaging(toFirstPage);
      updateParams({ grp: null, plant: null, eqline: null });
    }
  });

  const handleApplyFilters = (next: GroupFilters) => {
    setGroupPaging(toFirstPage);
    updateParams({
      q: next.q === '' ? null : next.q,
      plant: next.plantId === '' ? null : next.plantId,
      inactive: next.includeInactive ? '1' : null,
    });
  };

  const changeEquipmentValues = (patch: Partial<EquipmentFormValues>) => {
    setEquipmentValues((prev) => ({ ...prev, ...patch }));

    for (const field of Object.keys(patch)) {
      equipmentWrite.clearFieldError(field);
      setEquipmentFieldErrors((prev) => {
        if (!(field in prev)) return prev;
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const openEquipmentCreate = () => {
    resetIfIdle(equipmentWrite);
    setEquipmentFieldErrors({});
    setEquipmentValues(emptyEquipmentFormValues(equipmentFilters.productionLineId));
    setEquipmentDialog({ mode: 'create', equipmentId: null, plantId: plant.plantId });
  };

  const [pick, setPick] = useState<{ q: string; selectedIds: string[] } | null>(null);
  const [pickStop, setPickStop] = useState<{
    done: number;
    code: string;
    error: ApiError;
  } | null>(null);
  const linePlantId = String(detail.data?.equipmentGroup.plantId ?? '');
  const pickCandidates = useEquipmentList(
    linePlantId,
    { ...defaultEquipmentFilters, q: pick?.q ?? '' },
    equipmentTypeCodes,
    equipmentTypeValues.data !== undefined,
    pick !== null && linePlantId !== '',
  );
  const pickItems = (pickCandidates.data?.items ?? []).filter(
    (equipment) => equipment.productionLineId !== selectedGroupId,
  );
  const assignToLine = useMutation({
    mutationFn: async ({ ids, lineId }: { ids: number[]; lineId: number }): Promise<number> => {
      let done = 0;
      for (const equipmentId of ids) {
        let code = String(equipmentId);
        try {
          const found = await runRequest(() =>
            client.GET('/mdm/equipments/{equipmentId}', { params: { path: { equipmentId } } }),
          );
          code = found.equipment.equipmentCode;
          await runRequest(() =>
            client.PUT('/mdm/equipments/{equipmentId}', {
              params: {
                path: { equipmentId },
                header: {
                  'Idempotency-Key': createIdempotencyKey(),
                  'If-Match': etags.ifMatch(equipmentDetailPath(equipmentId)) ?? '',
                },
              },
              body: toEquipmentUpdate(
                { ...equipmentToFormValues(found.equipment), productionLineId: String(lineId) },
                carriedFrom(found.equipment),
                false,
              ),
            }),
          );
          done += 1;
        } catch (cause) {
          throw Object.assign(new Error('assign stopped'), { done, code, cause });
        }
      }
      return done;
    },
    onSettled: () => {
      for (const queryKey of equipmentWriteKeys) void queryClient.invalidateQueries({ queryKey });
      markGroupsStaleWhileEditing();
    },
    onSuccess: (done) => {
      setPick(null);
      setPickStop(null);
      toast.show({ variant: 'success', description: t.lineEquipment.done(done) });
    },
    onError: (failure: Error & { done?: number; code?: string; cause?: unknown }) => {
      setPickStop({
        done: failure.done ?? 0,
        code: failure.code ?? '',
        error: toApiError(failure.cause ?? failure),
      });
      setPick((prev) => (prev === null ? prev : { ...prev, selectedIds: [] }));
    },
  });
  const openPick = () => {
    setPickStop(null);
    setPick({ q: '', selectedIds: [] });
  };

  const openEquipmentEdit = (equipment: Equipment) => {
    resetIfIdle(equipmentWrite);
    setEquipmentFieldErrors({});
    setEquipmentValues(equipmentToFormValues(equipment));
    setEquipmentDialog({
      mode: 'edit',
      equipmentId: equipment.equipmentId,
      plantId: String(equipment.plantId),
    });
  };

  const handleSaveEquipment = () => {
    const errors = validateEquipment(equipmentValues, equipmentDialog?.mode ?? 'edit');
    setEquipmentFieldErrors(errors);

    if (Object.keys(errors).length > 0) return;

    equipmentWrite.write(equipmentValues);
  };

  const handleApplyEquipmentFilters = (next: EquipmentFilters) => {
    setEquipmentPaging(toFirstPage);
    updateParams({
      eq: next.q === '' ? null : next.q,
      eqtype: next.equipmentTypeCode === '' ? null : next.equipmentTypeCode,
      eqline: next.productionLineId === '' ? null : next.productionLineId,
      eqinactive: next.includeInactive ? '1' : null,
      disposed: next.includeDisposed ? '1' : null,
    });
  };

  const handleToggleExpand = (equipmentGroupId: number) => {
    setExpansion((prev) => {
      if (prev === null) return prev;

      const next = new Set(prev.ids);
      if (next.has(equipmentGroupId)) {
        next.delete(equipmentGroupId);
      } else {
        next.add(equipmentGroupId);
      }
      return { ...prev, ids: next };
    });
  };

  const lookupNotice = (() => {
    if (lookups.isError || groupOptions.isError) {
      return (
        <div className="banner-slot">
          <AlertBanner variant="warning">{t.optionsLoadFailed}</AlertBanner>
        </div>
      );
    }

    if (lookups.truncated || groupOptions.truncated) {
      return (
        <div className="banner-slot">
          <AlertBanner variant="warning">{t.optionsTruncated}</AlertBanner>
        </div>
      );
    }

    return null;
  })();

  const renderGroupForm = (options: { mode: 'create' | 'edit'; actions?: boolean }) => (
    <GroupFormPane
      mode={options.mode}
      actions={options.actions}
      values={formValues}
      onChange={changeFormValues}
      fieldErrors={{ ...groupWrite.fieldErrors, ...localFieldErrors }}
      banner={
        <SaveErrorBanner
          error={groupWrite.error}
          onReload={options.mode === 'edit' ? handleReloadDetail : undefined}
        />
      }
      codeLockReason={detail.data === undefined ? null : codeLockMessage(detail.data.editability)}
      plantOptions={selectableOptions(lookups.sources.plants, formValues.plantId)}
      parentOptions={parentOptions}
      locationOptions={{
        defaultFgLocationId: locationOptions('defaultFgLocationId'),
      }}
      locationNote={locationNote}
      departmentOptions={[
        { value: '', label: t.form.departmentNone },
        ...selectableOptions(departments, formValues.departmentId),
      ]}
      departmentNote={
        departments.isError
          ? t.optionsLoadFailed
          : departments.truncated
            ? t.optionsTruncated
            : undefined
      }
      isDirty={isDirty}
      isSaving={groupWrite.isSaving}
      onSave={handleSaveGroup}
      onCancel={() => {
        resetEditing();
        setFormState((prev) => (prev === null ? prev : { ...prev, values: prev.baseline }));
      }}
    />
  );

  const renderDetailPane = () => {
    if (selectedGroupId === null) {
      return <DetailNotSelected title={t.empty.groupNotSelected} />;
    }

    if (detail.isError) {
      return (
        <LoadErrorBanner error={toApiError(detail.error)} onRetry={() => void detail.refetch()} />
      );
    }

    if (detail.data === undefined || formState === null) {
      return (
        <div role="status" aria-label={t.loading.groupDetail}>
          <SkeletonText lines={5} />
        </div>
      );
    }

    const group = detail.data.equipmentGroup;
    const parentGroup =
      group.parentGroupId === null || group.parentGroupId === undefined
        ? null
        : (groupOptions.groups.find((each) => each.equipmentGroupId === group.parentGroupId) ??
          null);

    return (
      <div className="equipment-master-detail equipment-master-detail-pane detail-foot-fill">
        {detail.data.equipmentGroup.isActive && (
          <div className="equipment-master-detail-actions">
            <Button
              variant="outlined"
              size="sm"
              disabled={isDirty}
              aria-describedby={isDirty ? deactivateNoteId : undefined}
              onClick={() => {
                resetIfIdle(deactivateWrite);
                setIsDeactivateOpen(true);
              }}
            >
              {messages.common.deactivate}
            </Button>
            {isDirty && (
              <span id={deactivateNoteId} className="visually-hidden">
                {t.actionReasons.deactivateNeedsCleanForm}
              </span>
            )}
          </div>
        )}
        <LineFacts
          group={group}
          plantName={lookupLabel(lookups.sources.plants, String(group.plantId))}
          parentName={
            parentGroup === null
              ? group.parentGroupId === null || group.parentGroupId === undefined
                ? null
                : messages.common.reference.empty
              : parentGroup.groupName
          }
          memberCount={detail.data.memberEquipmentCount}
        />
        <Tabs
          className="detail-foot-fill"
          aria-label={t.title}
          value={activeTab}
          onChange={(value) => updateParams({ tab: value })}
          items={[
            {
              value: 'group',
              label: t.tabs.group,
              content: renderGroupForm({ mode: 'edit' }),
            },
            {
              value: 'equipment',
              label: t.tabs.equipment,
              content: (
                <LineEquipmentPane
                  items={lineMembers.data?.items ?? []}
                  isLoading={lineMembers.isPending || equipmentTypeValues.isPending}
                  loadError={
                    lineMembers.isError ? (
                      <LoadErrorBanner
                        error={toApiError(lineMembers.error)}
                        onRetry={() => void lineMembers.refetch()}
                      />
                    ) : null
                  }
                  typeOptions={equipmentTypeOptions}
                  statusOptions={statusOptions}
                  onPick={openPick}
                  onEdit={openEquipmentEdit}
                />
              ),
            },
            {
              value: 'items',
              label: t.tabs.items,
              content:
                activeTab === 'items' ? (
                  <LineItemsPane productionLineId={group.equipmentGroupId} />
                ) : null,
            },
            {
              value: 'inspection',
              label: t.tabs.inspection,
              content: (
                <InspectionItemsPane
                  assignments={groupInspections.data ?? []}
                  isLoading={groupInspections.isPending}
                  cycleLabels={cycleLabels}
                  typeLabels={inspectionTypeLabels}
                  canEdit={groupInspections.data !== undefined}
                  editDisabledReason={t.inspection.needsGroupReason}
                  onEdit={() => {
                    resetIfIdle(inspectionWrite);
                    setAssignRowErrors(new Map());
                    setAssignRows((groupInspections.data ?? []).map(toDraftRow));
                  }}
                  loadError={
                    groupInspections.isError ? (
                      <LoadErrorBanner
                        error={toApiError(groupInspections.error)}
                        onRetry={() => void groupInspections.refetch()}
                      />
                    ) : null
                  }
                />
              ),
            },
          ]}
        />
      </div>
    );
  };

  const listPage = groupList.data?.page;
  const groupPane = useGroupListPane({
    rows: groupRows,
    isLoading: groupList.isPending,
    appliedFilters: filters,
    onApplyFilters: handleApplyFilters,
    plantOptions: selectableOptions(lookups.sources.plants, filters.plantId),
    plant,
    plants: lookups.sources.plants,
    expandedIds,
    onToggleExpand: handleToggleExpand,
    selectedGroupId: listSelectedGroupId,
    onSelect: (equipmentGroupId) =>
      navigateWithDraftGuard({ grp: String(equipmentGroupId), mode: null }),
    onUnselect: () => navigateWithDraftGuard({ grp: null, mode: null }),
    onAddGroup: handleAddGroup,
    pageMeta: groupList.data !== undefined && !groupList.isError ? groupList.data.page : null,
    onChangePage: (page) => setGroupPaging((current) => ({ ...current, page })),
    onChangePageSize: (size) => setGroupPaging({ page: 1, size }),
    loadError: groupList.isError ? (
      <LoadErrorBanner
        error={toApiError(groupList.error)}
        onRetry={() => void groupList.refetch()}
      />
    ) : null,
  });

  const inspectionItemPane = useInspectionItemPane({
    items: inspectionItemList.data?.items ?? [],
    isLoading: inspectionItemList.isPending,
    appliedFilters: inspectionItemFilters,
    onApplyFilters: applyInspectionItemFilters,
    typeOptions: inspectionTypeOptions,
    methodOptions: judgmentMethodOptions,
    selectedId: selectedInspectionItemId,
    onSelect: (item) => setSelectedInspectionItemId(item.equipmentInspectionItemId),
    onUnselect: () => setSelectedInspectionItemId(null),
    pageMeta:
      inspectionItemList.data !== undefined && !inspectionItemList.isError
        ? inspectionItemList.data.page
        : null,
    onChangePage: (page) => setInspectionItemPaging((current) => ({ ...current, page })),
    onChangePageSize: (size) => setInspectionItemPaging({ page: 1, size }),
    loadError: inspectionItemList.isError ? (
      <LoadErrorBanner
        error={toApiError(inspectionItemList.error)}
        onRetry={() => void inspectionItemList.refetch()}
      />
    ) : null,
  });

  const splitterLabels = {
    label: messages.common.inspectionHub.splitter,
    collapseLabel: messages.common.inspectionHub.listCollapse,
    expandLabel: messages.common.inspectionHub.listExpand,
  };

  const renderAssetsView = () => (
    <BoardFrame
      splitKey="omf-mes:equipment-master:lines:split"
      splitter={splitterLabels}
      above={{
        label: messages.common.paneList.filter,
        content: <div className="pane po-board-filter">{groupPane.filter}</div>,
      }}
      list={{
        label: t.panes.groupList,
        count: listPage?.total,
        action: <ListAddButton label={t.actions.addGroupTarget} onClick={handleAddGroup} />,
        content: groupPane.list,
      }}
      detail={{
        label: t.panes.groupDetail,
        content: renderDetailPane(),
        openKey: selectedGroupId === null ? null : String(selectedGroupId),
      }}
    />
  );

  const equipmentPane = useEquipmentListPane({
    items: equipmentItems,
    isLoading: equipmentList.isPending || equipmentTypeValues.isPending,
    appliedFilters: equipmentFilters,
    onApplyFilters: handleApplyEquipmentFilters,
    statusOptions,
    onAdd: openEquipmentCreate,
    selectedId: selectedEquipmentId,
    onSelect: (equipment) => setSelectedEquipmentId(equipment.equipmentId),
    onUnselect: () => setSelectedEquipmentId(null),
    pageMeta:
      equipmentList.data !== undefined && !equipmentList.isError ? equipmentList.data.page : null,
    onChangePage: (page) => setEquipmentPaging((current) => ({ ...current, page })),
    onChangePageSize: (size) => setEquipmentPaging({ page: 1, size }),
    typeOptions: equipmentTypeOptions,
    lineOptions: plantLineOptions,
    loadError: equipmentTypeValues.isError ? (
      <LoadErrorBanner
        error={toApiError(equipmentTypeValues.error)}
        onRetry={() => void equipmentTypeValues.refetch()}
      />
    ) : equipmentList.isError ? (
      <LoadErrorBanner
        error={toApiError(equipmentList.error)}
        onRetry={() => void equipmentList.refetch()}
      />
    ) : null,
  });

  const optionLabel = (options: readonly CodeOption[], code: string): string =>
    options.find((option) => option.value === code)?.label ?? code;

  const renderEquipmentDetail = () => {
    if (selectedEquipmentId === null) {
      return <DetailNotSelected title={t.empty.equipmentNotSelected} />;
    }
    if (pickedEquipment.isError) {
      return (
        <LoadErrorBanner
          error={toApiError(pickedEquipment.error)}
          onRetry={() => void pickedEquipment.refetch()}
        />
      );
    }
    if (pickedEquipment.data === undefined) {
      return (
        <div role="status" aria-label={t.loading.equipmentDetail}>
          <SkeletonText lines={4} />
        </div>
      );
    }

    const equipment = pickedEquipment.data.equipment;
    const lineId = equipment.productionLineId;
    const processId = equipment.processId;
    const inspections = pickedEquipmentInspections.data;
    const isNone = inspections !== undefined && inspections.resolvedFromLevelCode === 'NONE';

    return (
      <div className="equipment-master-detail">
        <EquipmentDetailHead
          equipment={equipment}
          typeLabel={optionLabel(equipmentTypeOptions, equipment.equipmentTypeCode)}
          lineLabel={
            lineId === null || lineId === undefined
              ? t.equipmentForm.groupNone
              : optionLabel(plantLineOptions, String(lineId))
          }
          processLabel={
            processId === null || processId === undefined
              ? t.equipmentForm.processNone
              : lookupLabel(lookups.sources.processes, String(processId))
          }
          statusLabel={statusLabel(equipment.statusCode, statusOptions)}
          onEdit={() => openEquipmentEdit(equipment)}
        />
        <Tabs
          aria-label={t.panes.equipmentDetail}
          value="inspection"
          onChange={() => undefined}
          items={[
            {
              value: 'inspection',
              label: t.inspection.equipmentPaneTitle,
              content: (
                <InspectionItemsPane
                  assignments={inspections?.effective ?? []}
                  isLoading={pickedEquipmentInspections.isPending}
                  cycleLabels={cycleLabels}
                  typeLabels={inspectionTypeLabels}
                  canEdit={inspections !== undefined}
                  note={
                    inspections === undefined || isNone
                      ? undefined
                      : resolutionText(inspections, groupLabels)
                  }
                  emptyDescription={t.inspection.resolution.none}
                  onEdit={() => openEquipmentInspection(equipment)}
                  loadError={
                    pickedEquipmentInspections.isError ? (
                      <LoadErrorBanner
                        error={toApiError(pickedEquipmentInspections.error)}
                        onRetry={() => void pickedEquipmentInspections.refetch()}
                      />
                    ) : null
                  }
                />
              ),
            },
          ]}
        />
      </div>
    );
  };

  const renderEquipmentView = () => (
    <section className="equipment-master-view" aria-label={t.views.equipment}>
      <BoardFrame
        splitKey="omf-mes:equipment-master:equipment:split"
        splitter={splitterLabels}
        above={{
          label: messages.common.paneList.filter,
          content: <div className="pane po-board-filter">{equipmentPane.filter}</div>,
        }}
        list={{
          label: t.panes.equipmentList,
          count:
            equipmentList.data !== undefined && !equipmentList.isError
              ? equipmentList.data.page.total
              : undefined,
          action: (
            <ListAddButton label={t.actions.addEquipmentTarget} onClick={openEquipmentCreate} />
          ),
          content: equipmentPane.list,
        }}
        detail={{
          label: t.panes.equipmentDetail,
          content: renderEquipmentDetail(),
          openKey: selectedEquipmentId === null ? null : String(selectedEquipmentId),
        }}
      />
    </section>
  );

  const renderInspectionItemDetail = () => {
    if (selectedInspectionItemId === null) {
      return <DetailNotSelected title={t.inspectionItem.notSelected} />;
    }
    if (pickedInspectionItem.isError) {
      return (
        <LoadErrorBanner
          error={toApiError(pickedInspectionItem.error)}
          onRetry={() => void pickedInspectionItem.refetch()}
        />
      );
    }
    if (pickedInspectionItem.data === undefined) {
      return (
        <div role="status" aria-label={t.inspectionItem.detailLoading}>
          <SkeletonText lines={4} />
        </div>
      );
    }

    const item = pickedInspectionItem.data.equipmentInspectionItem;
    const uomId = item.uomId;

    return (
      <InspectionItemDetailHead
        item={item}
        plantName={lookupLabel(lookups.sources.plants, String(item.plantId))}
        typeLabel={optionLabel(inspectionTypeOptions, item.inspectionTypeCode)}
        methodLabel={optionLabel(judgmentMethodOptions, item.judgmentMethodCode)}
        uomLabel={
          uomId === null || uomId === undefined
            ? messages.common.reference.empty
            : lookupLabel(uomSource, String(uomId))
        }
        assignmentCount={pickedInspectionItem.data.assignmentCount}
        onEdit={() => openInspectionItemEdit(item)}
      />
    );
  };

  const renderInspectionItemsView = () => (
    <BoardFrame
      splitKey="omf-mes:equipment-master:inspection-items:split"
      splitter={splitterLabels}
      above={{
        label: messages.common.paneList.filter,
        content: <div className="pane po-board-filter">{inspectionItemPane.filter}</div>,
      }}
      list={{
        label: t.inspectionItem.paneTitle,
        count:
          inspectionItemList.data !== undefined && !inspectionItemList.isError
            ? inspectionItemList.data.page.total
            : undefined,
        action: (
          <ListAddButton label={t.inspectionItem.addTarget} onClick={openInspectionItemCreate} />
        ),
        content: inspectionItemPane.list,
      }}
      detail={{
        label: t.inspectionItem.detailTitle,
        content: renderInspectionItemDetail(),
        openKey: selectedInspectionItemId === null ? null : String(selectedInspectionItemId),
      }}
    />
  );

  return (
    <>
      {lookupNotice}

      <Tabs
        className="equipment-master-view-tabs"
        aria-label={t.title}
        value={activeView}
        onChange={(value) => updateParams({ view: value === 'assets' ? null : value })}
        items={[
          {
            value: 'assets',
            label: t.views.assets,
            content: activeView === 'assets' ? renderAssetsView() : null,
          },
          {
            value: 'equipment',
            label: t.views.equipment,
            content: activeView === 'equipment' ? renderEquipmentView() : null,
          },
          {
            value: 'items',
            label: t.itemLines.tabLabel,
            content:
              activeView === 'items' ? (
                <ItemLinesView
                  plantId={plant.plantId}
                  plantName={lookupLabel(lookups.sources.plants, plant.plantId)}
                  enabled={!plant.isChecking}
                  lineOptions={itemLineOptions}
                  activeLineOptions={activeItemLineOptions}
                  splitter={splitterLabels}
                />
              ) : null,
          },
          {
            value: 'inspection-items',
            label: t.inspectionItem.tabLabel,
            content: activeView === 'inspection-items' ? renderInspectionItemsView() : null,
          },
        ]}
      />

      {isCreateMode && (
        <GroupFormDialog
          canRegister={canRegisterGroup}
          isSaving={groupWrite.isSaving}
          onCancel={handleCancelCreate}
          onRegister={handleSaveGroup}
        >
          {renderGroupForm({ mode: 'create', actions: false })}
        </GroupFormDialog>
      )}

      {pendingParams !== null && (
        <DiscardConfirmDialog onConfirm={handleDiscard} onClose={() => setPendingParams(null)} />
      )}

      {equipmentDialog !== null && (
        <EquipmentFormDialog
          mode={equipmentDialog.mode}
          values={equipmentValues}
          onChange={changeEquipmentValues}
          typeOptions={equipmentTypeOptions}
          fieldErrors={{ ...equipmentWrite.fieldErrors, ...equipmentFieldErrors }}
          banner={
            <>
              {equipmentDetail.isError && (
                <LoadErrorBanner
                  error={toApiError(equipmentDetail.error)}
                  onRetry={() => void equipmentDetail.refetch()}
                />
              )}
              <SaveErrorBanner error={equipmentWrite.error} />
            </>
          }
          codeLockReason={
            equipmentDialog.mode === 'create'
              ? null
              : equipmentDetail.data === undefined
                ? t.actionReasons.codeLockUnknown
                : codeLockMessage(equipmentDetail.data.editability)
          }
          groupOptions={equipmentGroupOptions}
          processOptions={[
            { value: '', label: t.equipmentForm.processNone },
            ...selectableOptions(
              lookups.sources.processes,
              equipmentValues.processId,
              inPlant(equipmentDialog.plantId === '' ? null : Number(equipmentDialog.plantId)),
            ),
          ]}
          hierarchy={equipmentDetail.data?.hierarchy ?? null}
          statusCode={equipmentDetail.data?.equipment.statusCode ?? null}
          isActive={equipmentDetail.data?.equipment.isActive ?? false}
          statusOptions={statusOptions}
          isSaving={equipmentWrite.isSaving}
          onClose={() => setEquipmentDialog(null)}
          onSave={handleSaveEquipment}
          onDeactivate={() => {
            resetIfIdle(equipmentDeactivateWrite);
            if (equipmentDetail.data !== undefined) {
              setDeactivateTarget(equipmentDetail.data.equipment);
            }
          }}
          onDispose={() => {
            resetIfIdle(disposeWrite);
            if (equipmentDetail.data !== undefined) {
              setDisposeTarget(equipmentDetail.data.equipment);
            }
          }}
        />
      )}

      {pick !== null && detail.data !== undefined && (
        <EquipmentPickDialog
          lineName={detail.data.equipmentGroup.groupName}
          items={pickItems}
          isLoading={pickCandidates.isPending || equipmentTypeValues.isPending}
          loadError={
            pickCandidates.isError ? (
              <LoadErrorBanner
                error={toApiError(pickCandidates.error)}
                onRetry={() => void pickCandidates.refetch()}
              />
            ) : null
          }
          typeOptions={equipmentTypeOptions}
          lineLabelOf={(lineId) => {
            if (lineId === null || lineId === undefined) return t.equipmentForm.groupNone;
            return (
              groupOptions.groups.find((group) => group.equipmentGroupId === lineId)?.groupName ??
              '—'
            );
          }}
          onSearch={(q) => setPick((prev) => (prev === null ? prev : { ...prev, q }))}
          selectedIds={pick.selectedIds}
          onSelectionChange={(selectedIds) =>
            setPick((prev) => (prev === null ? prev : { ...prev, selectedIds }))
          }
          banner={
            pickStop === null ? null : (
              <>
                <AlertBanner variant="warning">
                  {t.lineEquipment.stopped(pickStop.done, pickStop.code)}
                </AlertBanner>
                <SaveErrorBanner error={pickStop.error} />
              </>
            )
          }
          isSaving={assignToLine.isPending}
          onRegister={() => {
            if (selectedGroupId === null) return;
            setPickStop(null);
            assignToLine.mutate({
              ids: pick.selectedIds.map(Number),
              lineId: selectedGroupId,
            });
          }}
          onClose={() => {
            if (assignToLine.isPending) return;
            setPick(null);
            setPickStop(null);
          }}
        />
      )}

      {disposeTarget !== null && (
        <DeactivateConfirmDialog
          title={t.dispose.title}
          iconClass="dialog-icon-delete"
          target={{
            caption: t.dispose.caption,
            name: disposeTarget.equipmentName,
            meta: disposeTarget.equipmentCode,
          }}
          question={t.dispose.question}
          confirmLabel={t.dispose.confirm}
          impactNote={t.dispose.impact}
          reversibilityNote={t.dispose.notReversible}
          isSaving={disposeWrite.isSaving}
          banner={<SaveErrorBanner error={disposeWrite.error} onReload={reloadEquipmentDetail} />}
          onClose={() => setDisposeTarget(null)}
          onConfirm={() => disposeWrite.write(undefined)}
        />
      )}

      {deactivateTarget !== null && (
        <DeactivateConfirmDialog
          title={t.deactivate.equipmentTitle}
          target={{
            caption: t.deactivate.caption,
            name: deactivateTarget.equipmentName,
            meta: deactivateTarget.equipmentCode,
          }}
          question={t.deactivate.equipmentQuestion}
          confirmLabel={t.deactivate.confirm}
          impactNote={t.deactivate.equipmentImpact}
          reversibilityNote={t.deactivate.notReversibleHere}
          isSaving={equipmentDeactivateWrite.isSaving}
          banner={
            <SaveErrorBanner
              error={equipmentDeactivateWrite.error}
              onReload={reloadEquipmentDetail}
            />
          }
          onClose={() => setDeactivateTarget(null)}
          onConfirm={() => equipmentDeactivateWrite.write(undefined)}
        />
      )}

      {isDeactivateOpen && detail.data !== undefined && (
        <DeactivateConfirmDialog
          title={t.deactivate.title}
          target={{
            caption: t.deactivate.caption,
            name: detail.data.equipmentGroup.groupName,
            meta: detail.data.equipmentGroup.groupCode,
          }}
          question={t.deactivate.question}
          confirmLabel={t.deactivate.confirm}
          impactNote={groupDeactivateImpact(detail.data.memberEquipmentCount)}
          reversibilityNote={t.deactivate.notReversibleHere}
          isSaving={deactivateWrite.isSaving}
          banner={<SaveErrorBanner error={deactivateWrite.error} onReload={handleReloadDetail} />}
          onClose={() => setIsDeactivateOpen(false)}
          onConfirm={() => deactivateWrite.write(undefined)}
        />
      )}

      {inspectionItemDialog !== null && (
        <InspectionItemDialog
          mode={inspectionItemDialog.mode}
          values={inspectionItemValues}
          onChange={changeInspectionItemValues}
          fieldErrors={{ ...inspectionItemWrite.fieldErrors, ...inspectionItemErrors }}
          banner={
            <>
              {inspectionItemDetail.isError && (
                <LoadErrorBanner
                  error={toApiError(inspectionItemDetail.error)}
                  onRetry={() => void inspectionItemDetail.refetch()}
                />
              )}
              <SaveErrorBanner
                error={inspectionItemWrite.error}
                onReload={
                  editingItemId === null ? undefined : () => void inspectionItemDetail.refetch()
                }
              />
            </>
          }
          codeLockReason={
            inspectionItemDetail.data === undefined
              ? null
              : codeLockMessage(inspectionItemDetail.data.editability)
          }
          assignmentCount={inspectionItemDetail.data?.assignmentCount ?? null}
          plantOptions={selectableOptions(lookups.sources.plants, inspectionItemValues.plantId)}
          typeOptions={inspectionTypeOptions}
          methodOptions={judgmentMethodOptions}
          uomOptions={uomOptions}
          isSaving={
            inspectionItemWrite.isSaving ||
            (editingItemId !== null && inspectionItemDetail.data === undefined)
          }
          onSave={handleSaveInspectionItem}
          onClose={() => setInspectionItemDialog(null)}
        />
      )}

      {inspectionTarget !== null && (
        <InspectionAssignDialog
          title={t.inspection.equipmentDialogTitle}
          targetCode={inspectionTarget.equipmentCode}
          targetName={inspectionTarget.equipmentName}
          lead={t.inspection.equipmentDialogLead}
          rows={equipmentRows}
          onChangeRows={(next) => setEquipmentAssignRows(next)}
          master={inspectionMaster.data ?? []}
          masterLoadFailed={inspectionMaster.isError}
          cycleOptions={cycleOptions}
          rowErrors={equipmentAssignErrors}
          resolutionNote={
            equipmentInspections.data === undefined
              ? undefined
              : resolutionText(equipmentInspections.data, groupLabels)
          }
          banner={
            <SaveErrorBanner
              error={equipmentInspectionWrite.error}
              onReload={() => void equipmentInspections.refetch()}
            />
          }
          isSaving={equipmentInspectionWrite.isSaving || equipmentInspections.data === undefined}
          onSave={handleSaveEquipmentAssignments}
          onClose={() => {
            setInspectionTarget(null);
            setEquipmentAssignRows(null);
          }}
        />
      )}

      {assignRows !== null && detail.data !== undefined && (
        <InspectionAssignDialog
          title={t.inspection.dialogTitle}
          targetCode={detail.data.equipmentGroup.groupCode}
          targetName={detail.data.equipmentGroup.groupName}
          rows={assignRows}
          onChangeRows={setAssignRows}
          master={inspectionMaster.data ?? []}
          masterLoadFailed={inspectionMaster.isError}
          cycleOptions={cycleOptions}
          rowErrors={assignRowErrors}
          banner={
            <SaveErrorBanner
              error={inspectionWrite.error}
              onReload={() => void groupInspections.refetch()}
            />
          }
          isSaving={inspectionWrite.isSaving}
          onSave={handleSaveAssignments}
          onClose={() => setAssignRows(null)}
        />
      )}
    </>
  );
};
