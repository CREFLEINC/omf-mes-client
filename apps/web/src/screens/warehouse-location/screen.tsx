import { AlertBanner, EmptyState, SkeletonText, useToast } from '@crefle/web-ui';
import { type components, createIdempotencyKey } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';

import { useApiClient } from '../../patterns/api-context';
import { BoardFrame } from '../../patterns/board-frame';
import {
  buildLocationRows,
  initialExpandedLocationIds,
  parentLocationIds,
} from '../../patterns/location-tree';
import { SaveErrorBanner, useMasterWrite } from '../../patterns/master';
import { useMasterDataPlant, useOnMasterDataPlantChange } from '../../patterns/master-data-plant';
import { ListAddButton } from '../../patterns/po-board';
import { ApiRequestError, runRequest } from '../../patterns/request';
import { isPutawayStaging, isSystemLocation } from '../../patterns/system-location';
import { visibleWarehouses, WarehouseFilterBar } from '../../patterns/warehouse-filter-bar';
import { LoadErrorBanner } from '../../patterns/load-error-banner';
import { BulkCreateDialog } from './bulk-create-dialog';
import { selectableOptions } from './code-options';
import { DeactivateConfirmDialog } from './deactivate-confirm-dialog';
import { LocationDeleteDialog } from './location-delete-dialog';
import { countSubtree } from './location-identity';
import { LocationFormDialog } from './location-form-dialog';
import {
  draftItemIds,
  isItemsDraftChanged,
  type LocationItemsDraft,
  LocationItemsSection,
  RestrictionToggle,
} from './location-items-section';
import { itemTypesForWarehouse } from './item-scope';
import { RackCreateDialog, type RackLeafItems } from './rack-create-dialog';
import { LocationLabelDialog, type LocationLabelPreview } from './location-label-dialog';
import { LocationLabelIssueDialog } from './location-label-issue-dialog';
import { LocationLabelSection } from './location-label-section';
import { LocationPane } from './location-pane';
import { locationCountText, summarizeLocations } from './location-summary';
import { LOCATION_FORM_FIELDS, validateLocation } from './location-validation';
import {
  emptyLocationFormValues,
  emptyWarehouseFormValues,
  isSameLocationValues,
  isSameWarehouseValues,
  PRODUCTION_WAREHOUSE_TYPE,
  replenishSourceOptions,
  locationAliasOrCode,
  locationToFormValues,
  toLocationUpdate,
  toWarehouseUpdate,
  warehouseToFormValues,
} from './mappers';
import {
  LOCATION_WRITE_KEYS,
  WAREHOUSE_WRITE_KEYS,
  isTruncated,
  locationDetailPath,
  locationKeys,
  locationLabelKeys,
  useLocationDetail,
  useLocationItems,
  useCanEditLayout,
  useLocationList,
  useCanWriteLocations,
  useLookupOptions,
  useWarehouseDetail,
  useWarehouseList,
  useWarehouseStockSummary,
  warehouseDetailPath,
} from './queries';
import type {
  Location,
  LocationFormValues,
  LocationItem,
  LookupOptions,
  Warehouse,
  WarehouseFilters,
  WarehouseFormValues,
} from './types';
import {
  buildLeafLocationRows,
  LOCATION_VIEW_PARAM,
  parentPathOf,
  readLocationViewMode,
} from './leaf-rows';
import { buildLocationExportRows, downloadLocationExport } from './location-export';
import { WarehouseEditDialog } from './warehouse-edit-dialog';
import { WarehouseHeader } from './warehouse-header';
import { WarehouseCreateDialog } from './warehouse-create-dialog';
import { WarehouseListPane } from './warehouse-list-pane';
import { WAREHOUSE_FORM_FIELDS, validateWarehouse } from './warehouse-validation';

const t = messages.warehouseLocation;

type WarehouseDetailResponse = components['schemas']['WarehouseDetailResponse'];
type LocationDetailResponse = components['schemas']['LocationDetailResponse'];
type DocumentIssueCreate = components['schemas']['DocumentIssueCreate'];
type DocumentIssueBatchResponse = components['schemas']['DocumentIssueBatchResponse'];
type DocumentIssueSummaryResponse = components['schemas']['DocumentIssueSummaryResponse'];

interface WarehouseFormState {
  source: WarehouseDetailResponse;
  baseline: WarehouseFormValues;
  values: WarehouseFormValues;
}

const NO_EXPANDED_IDS: ReadonlySet<number> = new Set();

interface LocationDialogState {
  open: boolean;
  locationId: number | null;
}

const CLOSED_LOCATION_DIALOG: LocationDialogState = {
  open: false,
  locationId: null,
};

const ZONE_DEPTH = 0;

const LABEL_BATCH_MAX = 1000;

export const WarehouseLocationScreen = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();
  const { client, etags } = useApiClient();
  const canWriteLocations = useCanWriteLocations();

  const plant = useMasterDataPlant(searchParams.get('plant') ?? '');
  const filters = useMemo<WarehouseFilters>(
    () => ({
      q: searchParams.get('q') ?? '',
      plantId: plant.picked,
      warehouseTypeCode: searchParams.get('type') ?? '',
      includeInactive: searchParams.get('inactive') === '1',
    }),
    [searchParams, plant.picked],
  );

  const selectedWarehouseId = Number(searchParams.get('wh') ?? '') || null;

  const warehouseList = useWarehouseList({ ...filters, plantId: plant.plantId }, !plant.isChecking);
  const warehouses = useMemo(
    () => visibleWarehouses(warehouseList.data?.items ?? [], filters),
    [warehouseList.data, filters],
  );
  const detail = useWarehouseDetail(selectedWarehouseId);
  const lookups = useLookupOptions();

  const [formState, setFormState] = useState<WarehouseFormState | null>(null);
  const [warehouseEditOpen, setWarehouseEditOpen] = useState(false);

  const formSource = detail.data ?? null;

  if (formSource !== null && formState?.source !== formSource) {
    const seeded = warehouseToFormValues(formSource.warehouse);
    setFormState({ source: formSource, baseline: seeded, values: seeded });
  }

  const formValues = formState?.values ?? emptyWarehouseFormValues();
  const isDirty =
    formState !== null && !isSameWarehouseValues(formState.values, formState.baseline);

  const pairCandidates = useWarehouseList(
    { q: '', plantId: formValues.plantId, warehouseTypeCode: '', includeInactive: true },
    formValues.warehouseTypeCode === PRODUCTION_WAREHOUSE_TYPE && formValues.plantId !== '',
  );

  const [localFieldErrors, setLocalFieldErrors] = useState<Record<string, string>>({});

  const warehouseWrite = useMasterWrite<WarehouseFormValues, Warehouse>({
    request: (values, headers) =>
      client.PUT('/mdm/warehouses/{warehouseId}', {
        params: {
          path: { warehouseId: selectedWarehouseId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
        body: toWarehouseUpdate(values),
      }),
    etagPath: selectedWarehouseId === null ? null : warehouseDetailPath(selectedWarehouseId),
    invalidateKeys: WAREHOUSE_WRITE_KEYS,
    knownFields: WAREHOUSE_FORM_FIELDS,
    onSuccess: (saved) => {
      setLocalFieldErrors({});

      const next = warehouseToFormValues(saved);
      setFormState((prev) => (prev === null ? prev : { ...prev, baseline: next, values: next }));
      setWarehouseEditOpen(false);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const [warehouseStatusOpen, setWarehouseStatusOpen] = useState(false);
  const stockSummary = useWarehouseStockSummary(
    selectedWarehouseId,
    warehouseStatusOpen && detail.data?.warehouse.isActive === true,
  );

  const warehouseStatusWrite = useMasterWrite<void, Warehouse>({
    request: (_variables, headers) =>
      detail.data?.warehouse.isActive === false
        ? client.POST('/mdm/warehouses/{warehouseId}:activate', {
            params: {
              path: { warehouseId: selectedWarehouseId ?? 0 },
              header: {
                'Idempotency-Key': headers['Idempotency-Key'],
                'If-Match': headers['If-Match'] ?? '',
              },
            },
          })
        : client.POST('/mdm/warehouses/{warehouseId}:deactivate', {
            params: {
              path: { warehouseId: selectedWarehouseId ?? 0 },
              header: {
                'Idempotency-Key': headers['Idempotency-Key'],
                'If-Match': headers['If-Match'] ?? '',
              },
            },
          }),
    etagPath: selectedWarehouseId === null ? null : warehouseDetailPath(selectedWarehouseId),
    invalidateKeys: WAREHOUSE_WRITE_KEYS,
    knownFields: [],
    onSuccess: () => {
      setWarehouseStatusOpen(false);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const [locationFilterText, setLocationFilterText] = useState('');
  const locations = useLocationList(selectedWarehouseId, locationFilterText);
  const locationItems = useMemo(() => locations.data?.items ?? [], [locations.data]);
  const locationHierarchy = useLocationList(selectedWarehouseId, '');
  const hierarchyItems = useMemo(
    () => locationHierarchy.data?.items ?? [],
    [locationHierarchy.data],
  );

  const [expansion, setExpansion] = useState<{
    warehouseId: number;
    q: string;
    ids: ReadonlySet<number>;
  } | null>(null);
  const [selectedLocationIds, setSelectedLocationIds] = useState<string[]>([]);
  const [bulkCreateOpen, setBulkCreateOpen] = useState(false);
  const [warehouseCreateOpen, setWarehouseCreateOpen] = useState(false);
  const [dialogState, setDialogState] = useState<LocationDialogState>(CLOSED_LOCATION_DIALOG);
  const [locationValues, setLocationValues] = useState<LocationFormValues>(emptyLocationFormValues);
  const [locationFieldErrors, setLocationFieldErrors] = useState<Record<string, string>>({});
  const [locationFormSource, setLocationFormSource] = useState<LocationDetailResponse | null>(null);
  const [locationSourceEtag, setLocationSourceEtag] = useState<string | null>(null);

  const locationDetail = useLocationDetail(dialogState.open ? dialogState.locationId : null);

  /* 폼 값과 ETag는 반드시 같은 상세 응답에서 시작해야 최신 ETag로 오래된 목록값을 덮지 않는다. */
  if (
    dialogState.open &&
    !locationDetail.isFetching &&
    locationDetail.data !== undefined &&
    locationFormSource === null
  ) {
    setLocationFormSource(locationDetail.data);
    setLocationSourceEtag(
      dialogState.locationId === null
        ? null
        : (etags.ifMatch(locationDetailPath(dialogState.locationId)) ?? null),
    );
    setLocationValues(locationToFormValues(locationDetail.data.location));
  }

  const locationWrite = useMasterWrite<LocationFormValues, Location>({
    request: (values, headers) =>
      client.PUT('/mdm/locations/{locationId}', {
        params: {
          path: { locationId: dialogState.locationId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': locationSourceEtag ?? '',
          },
        },
        body: toLocationUpdate(
          values,
          locationFormSource?.location ?? {
            locationName: '',
            aliasName: null,
            systemRoleCode: null,
          },
        ),
      }),
    etagPath: dialogState.locationId === null ? null : locationDetailPath(dialogState.locationId),
    invalidateKeys: LOCATION_WRITE_KEYS,
    knownFields: LOCATION_FORM_FIELDS,
    onSuccess: (saved) => {
      const pendingItems = pendingItemsRef.current;
      if (pendingItems !== null) {
        setLocationFormSource((prev) => (prev === null ? prev : { ...prev, location: saved }));
        setLocationSourceEtag(
          (prev) => etags.ifMatch(locationDetailPath(saved.locationId)) ?? prev,
        );
        setLocationValues(locationToFormValues(saved));
        itemsWrite.write(pendingItems);
        return;
      }
      setDialogState(CLOSED_LOCATION_DIALOG);
      setLocationFieldErrors({});
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const [rackDialog, setRackDialog] = useState<{ zone: Location; rack: Location | null } | null>(
    null,
  );
  const editRackId = rackDialog?.rack?.locationId ?? null;
  const rackDetail = useLocationDetail(editRackId);

  const statusLocationId = editRackId ?? dialogState.locationId;
  const statusSource = editRackId !== null ? rackDetail.data : locationDetail.data;
  const locationStatusMode = statusSource?.location.isActive === false ? 'activate' : 'deactivate';
  const [locationStatusOpen, setLocationStatusOpen] = useState(false);
  const locationStatusWrite = useMasterWrite<void, Location>({
    request: (_variables, headers) => {
      const params = {
        path: { locationId: statusLocationId ?? 0 },
        header: {
          'Idempotency-Key': headers['Idempotency-Key'],
          'If-Match': (editRackId !== null ? headers['If-Match'] : locationSourceEtag) ?? '',
        },
      };
      return locationStatusMode === 'activate'
        ? client.POST('/mdm/locations/{locationId}:activate', { params })
        : client.POST('/mdm/locations/{locationId}:deactivate', { params });
    },
    etagPath: statusLocationId === null ? null : locationDetailPath(statusLocationId),
    invalidateKeys: LOCATION_WRITE_KEYS,
    knownFields: [],
    onSuccess: () => {
      setLocationStatusOpen(false);
      setDialogState(CLOSED_LOCATION_DIALOG);
      setRackDialog(null);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const [labelPreviews, setLabelPreviews] = useState<LocationLabelPreview[] | null>(null);
  const [pendingLabelIds, setPendingLabelIds] = useState<number[] | null>(null);
  const [labelReasonCode, setLabelReasonCode] = useState('');
  const [reissueCount, setReissueCount] = useState(0);
  const labelWrite = useMasterWrite<DocumentIssueCreate, DocumentIssueBatchResponse>({
    request: (body, headers) =>
      client.POST('/app/document-issues', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body,
      }),
    etagPath: null,
    invalidateKeys: [locationLabelKeys.all],
    knownFields: ['reissueReasonCode'],
    keyLifetime: 'until-applied',
    onSuccess: (result) => {
      setPendingLabelIds(null);
      setLabelPreviews(
        result.items.map((issue) => {
          const location = hierarchyItems.find((item) => item.locationId === issue.target.targetId);

          return {
            documentIssueLogId: issue.documentIssueLogId,
            fields: {
              warehouseCode: detail.data?.warehouse.warehouseCode ?? '',
              locationCode: location?.locationCode ?? String(issue.target.targetId),
              aliasName: location?.aliasName ?? null,
              issueSeq: issue.issueSeq,
            },
          };
        }),
      );
    },
  });

  const issueLocationLabels = (locationIds: number[], reissueReasonCode?: string): void => {
    labelWrite.write({
      documentTypeCode: 'LOCATION_LABEL',
      targets: locationIds.map((targetId) => ({ targetTypeCode: 'LOCATION', targetId })),
      ...(reissueReasonCode === undefined ? {} : { reissueReasonCode }),
    });
  };

  const labelSummary = useMutation({
    mutationFn: (locationIds: number[]) =>
      runRequest(() =>
        client.GET('/app/document-issues/summary', {
          params: {
            query: {
              targetTypeCode: 'LOCATION',
              targetIds: locationIds,
              documentTypeCode: 'LOCATION_LABEL',
            },
          },
        }),
      ) as Promise<DocumentIssueSummaryResponse>,
    onSuccess: (result, locationIds) => {
      const alreadyIssued = result.items.filter((item) => item.issueCount > 0).length;
      if (alreadyIssued === 0) {
        issueLocationLabels(locationIds);
        return;
      }
      labelWrite.reset();
      setPendingLabelIds(locationIds);
      setReissueCount(alreadyIssued);
      setLabelReasonCode('');
    },
  });

  const resetLabelBatch = () => {
    setPendingLabelIds(null);
    setLabelPreviews(null);
    labelSummary.reset();
    labelWrite.reset();
  };

  const selectedWarehouse = detail.data?.warehouse ?? null;

  const initialExpandedIds = useMemo(
    () => initialExpandedLocationIds(locationItems, locationFilterText !== ''),
    [locationItems, locationFilterText],
  );

  if (
    locations.data !== undefined &&
    selectedWarehouseId !== null &&
    (expansion?.warehouseId !== selectedWarehouseId || expansion.q !== locationFilterText)
  ) {
    setExpansion({
      warehouseId: selectedWarehouseId,
      q: locationFilterText,
      ids: initialExpandedIds,
    });
  }

  const expandedIds = expansion?.ids ?? NO_EXPANDED_IDS;

  const hierarchyById = useMemo(
    () => new Map(hierarchyItems.map((item) => [item.locationId, item] as const)),
    [hierarchyItems],
  );

  const canEditLayout = useCanEditLayout();
  const layoutHrefOf = (location: Location): string | null =>
    canEditLayout &&
    selectedWarehouseId !== null &&
    (location.locationLevelCode === 'ZONE' || location.locationLevelCode === 'RACK')
      ? `/master-data/warehouse-layout?warehouse=${String(selectedWarehouseId)}&location=${String(location.locationId)}&edit=1`
      : null;

  const locationViewMode = readLocationViewMode(searchParams.get(LOCATION_VIEW_PARAM));
  const locationRows = useMemo(
    () =>
      locationViewMode === 'leaf'
        ? buildLeafLocationRows(locationItems)
        : buildLocationRows(locationItems, expandedIds),
    [locationItems, expandedIds, locationViewMode],
  );

  const leafLocationCount = useMemo(
    () => buildLeafLocationRows(locationItems).length,
    [locationItems],
  );
  const [isExporting, setIsExporting] = useState(false);
  const [exportFailed, setExportFailed] = useState(false);
  const handleExport = (): void => {
    if (selectedWarehouse === null) return;
    const rows = buildLocationExportRows(selectedWarehouse, locationItems, (location) =>
      parentPathOf(location, hierarchyById),
    );
    setIsExporting(true);
    setExportFailed(false);
    downloadLocationExport(selectedWarehouse.warehouseCode, rows)
      .catch(() => setExportFailed(true))
      .finally(() => setIsExporting(false));
  };

  const allLocationRows = useMemo(
    () => buildLocationRows(hierarchyItems, new Set(hierarchyItems.map((item) => item.locationId))),
    [hierarchyItems],
  );
  const locationDepthById = useMemo(
    () => new Map(allLocationRows.map((row) => [row.location.locationId, row.depth])),
    [allLocationRows],
  );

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

  useOnMasterDataPlantChange(plant, () => {
    if (!isDirty) updateParams({ wh: null, plant: null });
  });

  const handleApplyFilters = (next: WarehouseFilters) => {
    updateParams({
      q: next.q === '' ? null : next.q,
      plant: next.plantId === '' ? null : next.plantId,
      type: next.warehouseTypeCode === '' ? null : next.warehouseTypeCode,
      inactive: next.includeInactive ? '1' : null,
    });
  };

  const changeFormValues = (patch: Partial<WarehouseFormValues>) => {
    setFormState((prev) =>
      prev === null ? prev : { ...prev, values: { ...prev.values, ...patch } },
    );

    for (const field of Object.keys(patch)) {
      warehouseWrite.clearFieldError(field);
      setLocalFieldErrors((prev) => {
        if (!(field in prev)) return prev;
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleSaveWarehouse = () => {
    const errors = validateWarehouse(formValues);

    setLocalFieldErrors(errors);

    if (Object.keys(errors).length > 0) return;

    warehouseWrite.write(formValues);
  };

  const handleReloadDetail = () => {
    warehouseWrite.reset();
    setLocalFieldErrors({});
    setFormState(null);
    void detail.refetch();
  };

  const handleReloadStatusTarget = () => {
    if (editRackId === null) {
      handleReloadLocationDetail();
      return;
    }
    locationStatusWrite.reset();
    void rackDetail.refetch();
  };

  const handleReloadLocationDetail = () => {
    locationWrite.reset();
    locationStatusWrite.reset();
    resetItemsDraft();
    void itemsQuery.refetch();
    setLocationFieldErrors({});
    setLocationFormSource(null);
    setLocationSourceEtag(null);
    void locationDetail.refetch().then((result) => {
      if (result.data !== undefined) {
        setLocationFormSource(result.data);
        setLocationSourceEtag(
          dialogState.locationId === null
            ? null
            : (etags.ifMatch(locationDetailPath(dialogState.locationId)) ?? null),
        );
        setLocationValues(locationToFormValues(result.data.location));
      }
    });
  };

  const lookupNotice = (() => {
    if (lookups.isError) {
      return (
        <div className="banner-slot warehouse-location-lookup-notice">
          <AlertBanner variant="warning">{t.optionsLoadFailed}</AlertBanner>
        </div>
      );
    }

    if (lookups.truncated) {
      return (
        <div className="banner-slot warehouse-location-lookup-notice">
          <AlertBanner variant="warning">{t.optionsTruncated}</AlertBanner>
        </div>
      );
    }

    return null;
  })();

  const formLookups: LookupOptions = {
    plants: selectableOptions(lookups.sources.plants, formValues.plantId),
    businessUnits: selectableOptions(lookups.sources.businessUnits, formValues.businessUnitId),
    warehouseTypes: selectableOptions(lookups.sources.warehouseTypes, formValues.warehouseTypeCode),
    reissueReasons: selectableOptions(lookups.sources.reissueReasons, ''),
    replenishSources:
      formValues.warehouseTypeCode !== PRODUCTION_WAREHOUSE_TYPE || selectedWarehouseId === null
        ? []
        : [
            { value: '', label: t.values.noReplenishSource },
            ...replenishSourceOptions(pairCandidates.data?.items ?? [], {
              warehouseId: selectedWarehouseId,
              plantId: formValues.plantId,
              current: formValues.replenishSourceWarehouseId,
            }),
          ],
  };

  const handleToggleExpand = (locationId: number) => {
    setExpansion((prev) => {
      if (prev === null) return prev;

      const next = new Set(prev.ids);
      if (next.has(locationId)) {
        next.delete(locationId);
      } else {
        next.add(locationId);
      }
      return { ...prev, ids: next };
    });
  };

  const handleEditLocation = (location: Location) => {
    const zone = hierarchyItems.find((item) => item.locationId === location.parentLocationId);
    if (
      !isSystemLocation(location) &&
      zone !== undefined &&
      locationDepthById.get(location.locationId) === ZONE_DEPTH + 1
    ) {
      resetItemsDraft();
      setRackDialog({ zone, rack: location });
      return;
    }
    locationWrite.reset();
    resetItemsDraft();
    setLocationFieldErrors({});
    setLocationFormSource(null);
    setLocationSourceEtag(null);
    setLocationValues(locationToFormValues(location));
    setDialogState({
      open: true,
      locationId: location.locationId,
    });
  };

  const changeLocationValues = (patch: Partial<LocationFormValues>) => {
    setLocationValues((prev) => ({ ...prev, ...patch }));

    for (const field of Object.keys(patch)) {
      locationWrite.clearFieldError(field);
      setLocationFieldErrors((prev) => {
        if (!(field in prev)) return prev;
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleSaveLocation = () => {
    const errors: Record<string, string> = { ...validateLocation(locationValues) };
    const storedRestricted = locationFormSource?.location.itemRestricted ?? false;
    const turningOn = locationValues.itemRestricted === true && !storedRestricted;
    if (turningOn && itemsDraft !== null && itemsDraft.items.length === 0) {
      errors.itemRestricted = t.itemsSection.restrict.noItems;
    }
    setLocationFieldErrors(errors);

    if (Object.keys(errors).length > 0) return;

    const pendingItems =
      itemsChanged && itemsDraft !== null && itemsTargetId !== null
        ? { locationId: itemsTargetId, itemIds: draftItemIds(itemsDraft) }
        : null;
    itemsWrite.reset();

    if (turningOn && pendingItems !== null) {
      pendingItemsRef.current = null;
      pendingLocationRef.current = locationValues;
      itemsWrite.write(pendingItems);
      return;
    }

    pendingItemsRef.current = pendingItems;
    pendingLocationRef.current = null;
    if (locationChanged || pendingItems === null) {
      locationWrite.write(locationValues);
      return;
    }
    itemsWrite.write(pendingItems);
  };

  const selectedLocationId = Number(selectedLocationIds[0] ?? '') || null;

  const selectedLocationRow = allLocationRows.find(
    (row) => String(row.location.locationId) === selectedLocationIds[0],
  );
  const canAddRootLocation = selectedWarehouse !== null && locationHierarchy.data !== undefined;
  const selectedUserLocationDepth =
    selectedLocationIds.length === 1 &&
    selectedLocationRow !== undefined &&
    !isSystemLocation(selectedLocationRow.location) &&
    locationHierarchy.data !== undefined
      ? selectedLocationRow.depth
      : null;
  const canAddChildLocation = selectedUserLocationDepth === ZONE_DEPTH;
  const isLeafLocation = (locationId: number): boolean => {
    const item = hierarchyItems.find((candidate) => candidate.locationId === locationId);
    if (item !== undefined) return item.isLeaf;
    return !hierarchyItems.some(
      (child) =>
        child.isActive && child.parentLocationId === locationId && child.locationId !== locationId,
    );
  };

  const editingLocation =
    dialogState.open && dialogState.locationId !== null
      ? (locationDetail.data?.location ??
        hierarchyItems.find((item) => item.locationId === dialogState.locationId) ??
        null)
      : (rackDialog?.rack ?? null);
  const itemTypeScope = itemTypesForWarehouse(selectedWarehouse?.warehouseTypeCode);
  const itemsTargetId =
    editingLocation !== null &&
    itemTypeScope !== null &&
    !isSystemLocation(editingLocation) &&
    isLeafLocation(editingLocation.locationId)
      ? editingLocation.locationId
      : null;
  const itemsQuery = useLocationItems(itemsTargetId);
  const [itemsDraft, setItemsDraft] = useState<LocationItemsDraft | null>(null);
  const [rackRestricted, setRackRestricted] = useState<boolean | null>(null);
  const [rackRestrictError, setRackRestrictError] = useState<string | undefined>(undefined);
  const pendingItemsRef = useRef<{ locationId: number; itemIds: number[] } | null>(null);
  const pendingLocationRef = useRef<LocationFormValues | null>(null);

  if (
    itemsTargetId !== null &&
    itemsDraft === null &&
    itemsQuery.data !== undefined &&
    !itemsQuery.isFetching
  ) {
    setItemsDraft({ items: itemsQuery.data });
  }

  const itemsWrite = useMasterWrite<
    { locationId: number; itemIds: number[] },
    { items: LocationItem[] }
  >({
    request: ({ locationId, itemIds }, headers) =>
      client.PUT('/mdm/locations/{locationId}/items', {
        params: {
          path: { locationId },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
        body: { itemIds },
      }),
    etagPath: null,
    invalidateKeys: [locationKeys.all],
    knownFields: ['itemIds'],
    onSuccess: () => {
      pendingItemsRef.current = null;
      const pendingLocation = pendingLocationRef.current;
      if (pendingLocation !== null) {
        pendingLocationRef.current = null;
        locationWrite.write(pendingLocation);
        return;
      }
      setDialogState(CLOSED_LOCATION_DIALOG);
      setLocationFieldErrors({});
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const resetItemsDraft = (): void => {
    setItemsDraft(null);
    setRackRestricted(null);
    setRackRestrictError(undefined);
    pendingItemsRef.current = null;
    pendingLocationRef.current = null;
    itemsWrite.reset();
  };

  const itemsChanged =
    itemsTargetId !== null &&
    itemsDraft !== null &&
    itemsQuery.data !== undefined &&
    isItemsDraftChanged(itemsDraft, itemsQuery.data);
  const locationChanged =
    locationFormSource === null ||
    !isSameLocationValues(locationValues, locationToFormValues(locationFormSource.location));

  const itemsLockedMessage =
    itemsWrite.error?.kind === 'stateLocked' &&
    itemsWrite.error.errors.length > 0 &&
    itemsWrite.error.errors.every((item) => item.field === 'itemIds')
      ? itemsWrite.error.errors.map((item) => item.message).join(' ')
      : undefined;

  const changeItemsDraft = (draft: LocationItemsDraft) => {
    setItemsDraft(draft);
    itemsWrite.reset();
    setLocationFieldErrors((prev) => {
      if (!('itemIds' in prev) && !('itemRestricted' in prev)) return prev;
      const next = { ...prev };
      delete next.itemIds;
      delete next.itemRestricted;
      return next;
    });
  };

  const restrictLockedMessage =
    locationWrite.error?.kind === 'stateLocked' &&
    locationWrite.error.errors.length > 0 &&
    locationWrite.error.errors.every((item) => item.field === 'itemRestricted')
      ? locationWrite.error.errors.map((item) => item.message).join(' ')
      : undefined;
  const restrictionSaving = locationWrite.isSaving || itemsWrite.isSaving;
  const restrictionChecked = locationValues.itemRestricted ?? false;
  const restriction = {
    checked: restrictionChecked,
    onChange: (checked: boolean) => changeLocationValues({ itemRestricted: checked }),
    locked: !restrictionChecked && itemsDraft !== null && itemsDraft.items.length === 0,
    error:
      locationFieldErrors.itemRestricted ??
      locationWrite.fieldErrors.itemRestricted ??
      restrictLockedMessage,
    disabled: restrictionSaving,
  };

  const rackItemsId =
    itemsTargetId !== null && rackDialog?.rack?.locationId === itemsTargetId ? itemsTargetId : null;
  const rackStoredRestricted =
    rackDetail.data?.location.itemRestricted ?? rackDialog?.rack?.itemRestricted ?? false;
  const rackRestrictedNow = rackRestricted ?? rackStoredRestricted;
  const rackRestrictChanged = rackRestrictedNow !== rackStoredRestricted;
  const rackItemsEmpty = itemsDraft !== null && itemsDraft.items.length === 0;
  const rackItemsInvalid = rackRestrictChanged && rackRestrictedNow && rackItemsEmpty;
  const putRackItems = async (locationId: number): Promise<void> => {
    if (!itemsChanged || itemsDraft === null) return;
    await runRequest(() =>
      client.PUT('/mdm/locations/{locationId}/items', {
        params: {
          path: { locationId },
          header: { 'Idempotency-Key': createIdempotencyKey() },
        },
        body: { itemIds: draftItemIds(itemsDraft) },
      }),
    );
  };
  const putRackRestriction = async (locationId: number): Promise<void> => {
    if (!rackRestrictChanged) return;
    const fresh = (
      await runRequest(() =>
        client.GET('/mdm/locations/{locationId}', { params: { path: { locationId } } }),
      )
    ).location;
    try {
      await runRequest(() =>
        client.PUT('/mdm/locations/{locationId}', {
          params: {
            path: { locationId },
            header: {
              'Idempotency-Key': createIdempotencyKey(),
              'If-Match': etags.ifMatch(locationDetailPath(locationId)) ?? '',
            },
          },
          body: toLocationUpdate(
            { ...locationToFormValues(fresh), itemRestricted: rackRestrictedNow },
            fresh,
          ),
        }),
      );
    } catch (error) {
      const api = error instanceof ApiRequestError ? error.apiError : null;
      const items =
        api !== null && (api.kind === 'validation' || api.kind === 'stateLocked')
          ? api.errors.filter((item) => item.field === 'itemRestricted')
          : [];
      if (items.length > 0) setRackRestrictError(items.map((item) => item.message).join(' '));
      throw error;
    }
  };
  const rackLeafItems: RackLeafItems | null =
    rackItemsId !== null
      ? {
          slot: (disabled) => (
            <LocationItemsSection
              isLoading={itemsQuery.isPending || (itemsDraft === null && itemsQuery.isFetching)}
              isError={itemsQuery.isError}
              onRetry={() => void itemsQuery.refetch()}
              draft={itemsDraft}
              onChange={changeItemsDraft}
              error={undefined}
              disabled={disabled}
              itemTypeCodes={itemTypeScope ?? undefined}
              restriction={{
                checked: rackRestrictedNow,
                onChange: (checked) => {
                  setRackRestricted(checked);
                  setRackRestrictError(undefined);
                },
                locked: !rackRestrictedNow && rackItemsEmpty,
                error: rackItemsInvalid ? t.itemsSection.restrict.noItems : rackRestrictError,
                disabled,
              }}
            />
          ),
          changed: itemsChanged || rackRestrictChanged,
          invalid: rackItemsInvalid,
          save: async () => {
            if (rackRestrictChanged && !rackRestrictedNow) {
              await putRackRestriction(rackItemsId);
              await putRackItems(rackItemsId);
              return;
            }
            await putRackItems(rackItemsId);
            await putRackRestriction(rackItemsId);
          },
        }
      : null;

  const [deleteTarget, setDeleteTarget] = useState<Location | null>(null);
  const labelTargetIds = useMemo(() => {
    const byId = new Map(hierarchyItems.map((item) => [item.locationId, item]));
    const children = new Map<number, Location[]>();
    for (const item of hierarchyItems) {
      const parentId = item.parentLocationId;
      if (parentId === null || parentId === undefined || parentId === item.locationId) continue;
      children.set(parentId, [...(children.get(parentId) ?? []), item]);
    }
    const picked = new Set<number>();
    const visit = (item: Location, seen: Set<number>): void => {
      if (seen.has(item.locationId)) return;
      seen.add(item.locationId);
      if (!item.isActive || isPutawayStaging(item)) return;
      if (item.isLeaf) {
        picked.add(item.locationId);
        return;
      }
      for (const child of children.get(item.locationId) ?? []) visit(child, seen);
    };
    for (const id of selectedLocationIds) {
      const item = byId.get(Number(id));
      if (item !== undefined) visit(item, new Set());
    }
    return [...picked];
  }, [hierarchyItems, selectedLocationIds]);
  const labelBatchBusy = labelSummary.isPending || labelWrite.isSaving;

  const warehouseLabel =
    selectedWarehouse === null
      ? ''
      : `${selectedWarehouse.warehouseCode} · ${selectedWarehouse.warehouseName}`;

  const fixedParent =
    locationValues.parentLocationId === ''
      ? undefined
      : hierarchyItems.find((item) => String(item.locationId) === locationValues.parentLocationId);
  const parentLabel =
    locationValues.parentLocationId === ''
      ? warehouseLabel
      : fixedParent === undefined
        ? t.values.currentParentOutsideList
        : locationAliasOrCode(fixedParent);

  const formSubject = locationDetail.data?.location ??
    hierarchyItems.find((item) => item.locationId === dialogState.locationId) ?? {
      locationLevelCode: null,
      systemRoleCode: null,
    };
  const statusTarget = statusSource?.location ?? null;

  const warehouseStockNotice = (() => {
    if (selectedWarehouse?.isActive !== true || stockSummary.isFetching) return null;
    if (stockSummary.isError) {
      const forbidden =
        stockSummary.error instanceof ApiRequestError && stockSummary.error.httpStatus === 403;
      return forbidden ? null : (
        <p className="location-confirm-line">{t.deactivate.stockCheckFailed}</p>
      );
    }
    const stock = stockSummary.data;
    if (stock === undefined || (stock.lotCount <= 0 && stock.onHandQty <= 0)) return null;
    return (
      <p className="location-confirm-line is-warning">
        {t.deactivate.stockLeft(stock.itemCount, stock.lotCount)}
      </p>
    );
  })();

  const listPage = warehouseList.data?.page;
  const receivedCount = warehouseList.data?.items.length ?? 0;
  const listTruncated = listPage !== undefined && isTruncated(listPage, receivedCount);

  const warehouseFormProps = {
    values: formValues,
    onChange: changeFormValues,
    fieldErrors: { ...warehouseWrite.fieldErrors, ...localFieldErrors },
    banner: (
      <>
        {lookupNotice}
        <SaveErrorBanner error={warehouseWrite.error} onReload={handleReloadDetail} />
      </>
    ),
    baseline: formState?.baseline,
    isDirty,
    isSaving: warehouseWrite.isSaving,
    lookups: formLookups,
    onSave: handleSaveWarehouse,
    onDeactivate: () => {
      warehouseStatusWrite.reset();
      setWarehouseStatusOpen(true);
    },
    onActivate: () => {
      warehouseStatusWrite.reset();
      setWarehouseStatusOpen(true);
    },
  };

  const discardWarehouseEdits = () => {
    setLocalFieldErrors({});
    warehouseWrite.reset();
    setFormState((prev) => (prev === null ? prev : { ...prev, values: prev.baseline }));
  };

  const renderDetailPane = () => {
    if (selectedWarehouseId === null) {
      return (
        <div>
          <EmptyState
            size="sm"
            title={t.empty.warehouseNotSelectedTitle}
            description={t.empty.warehouseNotSelectedDescription}
          />
        </div>
      );
    }

    if (detail.isError) {
      return (
        <div>
          <LoadErrorBanner error={detail.error} onRetry={() => void detail.refetch()} />
        </div>
      );
    }

    if (detail.data === undefined || formState === null || selectedWarehouse === null) {
      return (
        <div>
          <div role="status" aria-label={t.loading.warehouseDetail}>
            <SkeletonText lines={5} />
          </div>
        </div>
      );
    }

    return (
      <div>
        <WarehouseHeader
          values={formState.baseline}
          isActive={selectedWarehouse.isActive}
          lookups={formLookups}
          onEdit={() => {
            discardWarehouseEdits();
            setWarehouseEditOpen(true);
          }}
        />
        <LocationPane
          countText={
            locationHierarchy.data === undefined
              ? null
              : locationCountText(summarizeLocations(locationHierarchy.data.items))
          }
          rows={locationRows}
          isLoading={locations.isPending}
          loadError={
            locations.isError ? (
              <LoadErrorBanner error={locations.error} onRetry={() => void locations.refetch()} />
            ) : null
          }
          viewMode={locationViewMode}
          pageResetKey={`${String(selectedWarehouseId)}|${locationFilterText}|${locationViewMode}`}
          onViewModeChange={(mode) => {
            const next = new URLSearchParams(searchParams);
            if (mode === 'leaf') next.set(LOCATION_VIEW_PARAM, 'leaf');
            else next.delete(LOCATION_VIEW_PARAM);
            setSearchParams(next, { replace: true });
            setSelectedLocationIds([]);
          }}
          parentPathOf={(location) => parentPathOf(location, hierarchyById)}
          layoutHrefOf={layoutHrefOf}
          expandedIds={expandedIds}
          onToggleExpand={handleToggleExpand}
          onCollapseAll={() =>
            setExpansion((prev) => (prev === null ? prev : { ...prev, ids: new Set() }))
          }
          onExpandAll={() =>
            setExpansion((prev) =>
              prev === null ? prev : { ...prev, ids: parentLocationIds(locationItems) },
            )
          }
          selectedIds={selectedLocationIds}
          onSelectionChange={setSelectedLocationIds}
          filterText={locationFilterText}
          onFilterTextChange={(value) => {
            setLocationFilterText(value);
            setSelectedLocationIds([]);
          }}
          canAddRoot={canAddRootLocation}
          addRootDisabledReason={t.actionReasons.locationHierarchyUnavailable}
          canAddChild={canAddChildLocation}
          onAddChild={() => {
            const zone = selectedLocationRow?.location;
            if (zone !== undefined) setRackDialog({ zone, rack: null });
          }}
          canPrintLabels={
            locationHierarchy.data !== undefined &&
            labelTargetIds.length > 0 &&
            labelTargetIds.length <= LABEL_BATCH_MAX
          }
          isPrintingLabels={labelBatchBusy}
          onPrintLabels={() => {
            resetLabelBatch();
            labelSummary.mutate(labelTargetIds);
          }}
          onEdit={handleEditLocation}
          canEditAlias={canWriteLocations}
          canBulkCreate={canWriteLocations}
          onBulkCreate={() => setBulkCreateOpen(true)}
          exportCount={leafLocationCount}
          isExporting={isExporting}
          onExport={handleExport}
          actionBanner={
            <>
              {exportFailed && (
                <div className="banner-slot">
                  <AlertBanner variant="error">{t.excel.failed}</AlertBanner>
                </div>
              )}
              {locations.data !== undefined &&
                isTruncated(locations.data.page, locationItems.length) && (
                  <div className="banner-slot">
                    <AlertBanner variant="warning">
                      {t.listTruncated(locationItems.length, locations.data.page.total)}
                    </AlertBanner>
                  </div>
                )}
              {locationFilterText !== '' && locationHierarchy.isError && (
                <LoadErrorBanner
                  error={locationHierarchy.error}
                  onRetry={() => void locationHierarchy.refetch()}
                />
              )}
              {labelSummary.isError && (
                <LoadErrorBanner
                  error={labelSummary.error}
                  onRetry={() => labelSummary.mutate(labelSummary.variables ?? [])}
                />
              )}
              {pendingLabelIds === null && <SaveErrorBanner error={labelWrite.error} />}
            </>
          }
        />
      </div>
    );
  };

  return (
    <>
      <BoardFrame
        splitKey="omf-mes:warehouse-location:split"
        splitter={{ label: t.splitter, collapseLabel: t.listCollapse, expandLabel: t.listExpand }}
        list={{
          label: t.panes.list,
          count: listPage?.total,
          action: canWriteLocations ? (
            <ListAddButton
              label={t.warehouseCreate.addTarget}
              onClick={() => setWarehouseCreateOpen(true)}
            />
          ) : undefined,
          content: (
            <>
              {listTruncated && listPage !== undefined && (
                <AlertBanner variant="warning">
                  {t.listTruncated(receivedCount, listPage.total)}
                </AlertBanner>
              )}
              <WarehouseFilterBar
                appliedFilters={filters}
                onApplyFilters={handleApplyFilters}
                warehouseTypeOptions={selectableOptions(
                  lookups.sources.warehouseTypes,
                  filters.warehouseTypeCode,
                )}
                plantOptions={selectableOptions(lookups.sources.plants, filters.plantId)}
                plant={plant}
              />
              <WarehouseListPane
                items={warehouses}
                isLoading={warehouseList.isPending}
                appliedFilters={filters}
                onApplyFilters={handleApplyFilters}
                selectedWarehouseId={selectedWarehouseId}
                onSelect={(warehouseId) => {
                  warehouseWrite.reset();
                  resetLabelBatch();
                  setLocalFieldErrors({});
                  setSelectedLocationIds([]);
                  setLocationFilterText('');
                  setDialogState(CLOSED_LOCATION_DIALOG);
                  setLocationFormSource(null);
                  setLocationSourceEtag(null);
                  setWarehouseEditOpen(false);
                  updateParams({
                    wh: warehouseId === selectedWarehouseId ? null : String(warehouseId),
                    tab: null,
                  });
                }}
                loadError={
                  warehouseList.isError ? (
                    <LoadErrorBanner
                      error={warehouseList.error}
                      onRetry={() => void warehouseList.refetch()}
                    />
                  ) : null
                }
                warehouseTypeOptions={selectableOptions(
                  lookups.sources.warehouseTypes,
                  filters.warehouseTypeCode,
                )}
                plants={lookups.sources.plants}
              />
            </>
          ),
        }}
        detail={{ label: t.panes.detail, content: renderDetailPane() }}
      />

      {warehouseCreateOpen && (
        <WarehouseCreateDialog
          onClose={() => setWarehouseCreateOpen(false)}
          onCreated={(warehouseId) => {
            setWarehouseCreateOpen(false);
            updateParams({ wh: String(warehouseId), tab: null });
          }}
          plantIds={plant.plantIds}
          initialPlantId={plant.plantId}
        />
      )}

      {warehouseEditOpen && selectedWarehouse !== null && formState !== null && (
        <WarehouseEditDialog
          {...warehouseFormProps}
          open
          onClose={() => {
            discardWarehouseEdits();
            setWarehouseEditOpen(false);
          }}
          isActive={selectedWarehouse.isActive}
        />
      )}

      <DeactivateConfirmDialog
        open={warehouseStatusOpen}
        onClose={() => setWarehouseStatusOpen(false)}
        onConfirm={() => warehouseStatusWrite.write(undefined)}
        isSaving={warehouseStatusWrite.isSaving}
        mode={selectedWarehouse?.isActive === false ? 'activate' : 'deactivate'}
        warehouse={
          selectedWarehouse === null
            ? undefined
            : { code: selectedWarehouse.warehouseCode, name: selectedWarehouse.warehouseName }
        }
        notice={warehouseStockNotice}
        confirmDisabled={selectedWarehouse?.isActive === true && stockSummary.isFetching}
        banner={
          <SaveErrorBanner error={warehouseStatusWrite.error} onReload={handleReloadDetail} />
        }
      />

      <LocationDeleteDialog
        target={deleteTarget}
        count={deleteTarget === null ? 0 : countSubtree(hierarchyItems, deleteTarget.locationId)}
        onClose={() => setDeleteTarget(null)}
        onDeleted={() => {
          setRackDialog(null);
          setDialogState(CLOSED_LOCATION_DIALOG);
          setSelectedLocationIds([]);
        }}
      />

      {bulkCreateOpen && selectedWarehouseId !== null && selectedWarehouse !== null && (
        <BulkCreateDialog
          open
          warehouseId={selectedWarehouseId}
          locationPrefix={selectedWarehouse.locationPrefix}
          warehouseLabel={warehouseLabel}
          items={hierarchyItems}
          onClose={() => setBulkCreateOpen(false)}
        />
      )}

      <RackCreateDialog
        zone={rackDialog?.zone ?? null}
        rack={rackDialog?.rack ?? null}
        warehouseId={selectedWarehouseId ?? 0}
        warehouseLabel={warehouseLabel}
        items={hierarchyItems}
        labelSlot={
          rackDialog?.rack && isLeafLocation(rackDialog.rack.locationId) ? (
            <LocationLabelSection
              key={rackDialog.rack.locationId}
              locationId={rackDialog.rack.locationId}
              locationCode={rackDialog.rack.locationCode}
              aliasName={rackDialog.rack.aliasName}
              warehouseCode={detail.data?.warehouse.warehouseCode ?? ''}
              reasonOptions={formLookups.reissueReasons}
            />
          ) : null
        }
        leafItems={rackLeafItems}
        onClose={() => {
          setRackDialog(null);
          resetItemsDraft();
        }}
        onDelete={() => setDeleteTarget(rackDialog?.rack ?? null)}
        isActive={rackDetail.data?.location.isActive ?? rackDialog?.rack?.isActive ?? true}
        onToggleActive={() => {
          locationStatusWrite.reset();
          setLocationStatusOpen(true);
        }}
        onCreated={(zoneId, rackId) =>
          setExpansion((prev) =>
            prev === null ? prev : { ...prev, ids: new Set([...prev.ids, zoneId, rackId]) },
          )
        }
      />

      <LocationFormDialog
        open={dialogState.open}
        onClose={() => {
          setDialogState(CLOSED_LOCATION_DIALOG);
          setLocationFormSource(null);
          setLocationSourceEtag(null);
          resetItemsDraft();
        }}
        warehouseLabel={warehouseLabel}
        parentLabel={parentLabel}
        subject={formSubject}
        values={locationValues}
        onChange={changeLocationValues}
        fieldErrors={{ ...locationWrite.fieldErrors, ...locationFieldErrors }}
        banner={
          <>
            {locationDetail.isFetching && (
              <div className="banner-slot">
                <AlertBanner variant="info">{t.loading.locationDetail}</AlertBanner>
              </div>
            )}
            {locationDetail.isError && (
              <LoadErrorBanner error={locationDetail.error} onRetry={handleReloadLocationDetail} />
            )}
            {restrictLockedMessage === undefined && (
              <SaveErrorBanner error={locationWrite.error} onReload={handleReloadLocationDetail} />
            )}
            {itemsLockedMessage === undefined && <SaveErrorBanner error={itemsWrite.error} />}
          </>
        }
        systemLocked={
          locationDetail.data !== undefined && isSystemLocation(locationDetail.data.location)
        }
        onDelete={
          locationDetail.data !== undefined &&
          !isSystemLocation(locationDetail.data.location) &&
          locationDepthById.get(locationDetail.data.location.locationId) === ZONE_DEPTH
            ? () => setDeleteTarget(locationDetail.data?.location ?? null)
            : undefined
        }
        canToggleActive={
          dialogState.locationId !== null &&
          locationDepthById.get(dialogState.locationId) === ZONE_DEPTH &&
          (locationDetail.data === undefined || !isPutawayStaging(locationDetail.data.location))
        }
        isActive={locationDetail.data?.location.isActive ?? true}
        isReady={
          locationHierarchy.data !== undefined &&
          locationFormSource !== null &&
          locationSourceEtag !== null &&
          !locationDetail.isFetching
        }
        onToggleActive={() => {
          locationStatusWrite.reset();
          setLocationStatusOpen(true);
        }}
        isSaving={locationWrite.isSaving || itemsWrite.isSaving}
        onSave={handleSaveLocation}
        isDirty={locationChanged || itemsChanged}
        itemsSlot={
          itemsTargetId !== null ? (
            <LocationItemsSection
              isLoading={itemsQuery.isPending || (itemsDraft === null && itemsQuery.isFetching)}
              isError={itemsQuery.isError}
              onRetry={() => void itemsQuery.refetch()}
              draft={itemsDraft}
              onChange={changeItemsDraft}
              error={
                locationFieldErrors.itemIds ?? itemsWrite.fieldErrors.itemIds ?? itemsLockedMessage
              }
              disabled={locationWrite.isSaving || itemsWrite.isSaving}
              itemTypeCodes={itemTypeScope ?? undefined}
              restriction={restriction}
            />
          ) : editingLocation !== null && isSystemLocation(editingLocation) ? (
            <section
              className="location-section location-items-section"
              aria-label={t.itemsSection.restrict.label}
            >
              <h3 className="location-section-title">{t.itemsSection.restrict.label}</h3>
              <RestrictionToggle checked={false} lockReason={t.itemsSection.restrict.system} />
            </section>
          ) : null
        }
        labelSlot={
          dialogState.locationId !== null && isLeafLocation(dialogState.locationId) ? (
            <LocationLabelSection
              key={dialogState.locationId}
              locationId={dialogState.locationId}
              locationCode={
                locationDetail.data?.location.locationCode ?? locationValues.locationCode
              }
              aliasName={locationDetail.data?.location.aliasName ?? null}
              warehouseCode={detail.data?.warehouse.warehouseCode ?? ''}
              reasonOptions={formLookups.reissueReasons}
            />
          ) : null
        }
      />

      <DeactivateConfirmDialog
        open={locationStatusOpen}
        onClose={() => setLocationStatusOpen(false)}
        onConfirm={() => locationStatusWrite.write(undefined)}
        isSaving={locationStatusWrite.isSaving}
        mode={locationStatusMode}
        location={
          statusTarget === null
            ? undefined
            : {
                target: statusTarget,
                count: countSubtree(hierarchyItems, statusTarget.locationId),
              }
        }
        banner={
          <SaveErrorBanner error={locationStatusWrite.error} onReload={handleReloadStatusTarget} />
        }
      />

      {labelPreviews !== null && (
        <LocationLabelDialog previews={labelPreviews} onClose={() => setLabelPreviews(null)} />
      )}

      {pendingLabelIds !== null && (
        <LocationLabelIssueDialog
          alreadyIssuedCount={reissueCount}
          reasonCode={labelReasonCode}
          reasonOptions={formLookups.reissueReasons}
          reasonError={labelWrite.fieldErrors.reissueReasonCode}
          isSaving={labelWrite.isSaving}
          onReasonChange={(value) => {
            setLabelReasonCode(value);
            labelWrite.clearFieldError('reissueReasonCode');
          }}
          onConfirm={() => issueLocationLabels(pendingLabelIds, labelReasonCode)}
          onClose={() => setPendingLabelIds(null)}
          banner={<SaveErrorBanner error={labelWrite.error} />}
        />
      )}
    </>
  );
};
