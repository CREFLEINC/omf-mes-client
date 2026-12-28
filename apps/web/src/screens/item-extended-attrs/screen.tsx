import {
  AlertBanner,
  Button,
  EmptyState,
  Icon,
  SkeletonText,
  Tabs,
  useToast,
} from '@crefle/web-ui';
import { createIdempotencyKey, type components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import { useApiClient } from '../../patterns/api-context';
import { BoardFrame } from '../../patterns/board-frame';
import { SaveErrorBanner, requireIfMatch, useMasterWrite } from '../../patterns/master';
import { useMasterDataPlant, useOnMasterDataPlantChange } from '../../patterns/master-data-plant';
import { useSession } from '../../patterns/session';
import { toWebAccess } from '../../patterns/web-access';
import { planKeys } from '../inspection-standard/queries';
import {
  ITEM_KEY,
  PRODUCTION_WAREHOUSE_KEY,
  readItemFilters,
  readPage,
  readSelectedId,
  toSearchParams,
} from './filters';
import { PAGE_SIZES } from '../../patterns/page-nav';
import { usePageSizeSearchParams } from '../../patterns/page-nav/page-size-param';
import { ItemAttrsPane } from './item-attrs-pane';
import { isSameItemAttrsValues, itemToAttrsFormValues, toItemUpdate } from './item-attrs-mappers';
import {
  ITEM_ATTRS_FORM_FIELDS,
  restatePackageError,
  validateItemAttrsForm,
} from './item-attrs-validation';
import { ItemFilterBar, ItemListPane } from './item-list-pane';
import { ItemOriginFacts } from './item-origin-pane';
import { ItemResourceMapSection } from './item-resource-map-section';
import {
  INSPECTION_STANDARD_PATH,
  itemDetailPath,
  itemKeys,
  useIqcPlanPath,
  useItemDetail,
  ITEM_LIST_PAGE_SIZE,
  useItemList,
  useItemTypeOptions,
} from './item-queries';
import { LoadErrorBanner } from '../../patterns/load-error-banner';
import { useUomCodes, useUomOptions, type LookupResult } from './lookups';
import { codeValueName, lookupLabel, selectableOptions } from './options';
import { CODE_GROUPS, useCodeValueOptions } from './code-values';
import { toPageView } from './pagination';
import {
  assignProductionWarehouse,
  canHaveProductionWarehouse,
  type ProductionWarehouseAssign,
  productionWarehouseOf,
  productionWarehouseSelectOptions,
  useProductionWarehouses,
} from './production-warehouse';
import { ProductionWarehouseDialog } from './production-warehouse-dialog';
import './production-warehouse.css';
import { subsidiaryKeys, uomConversionsPath, useUomConversions } from './subsidiary-queries';
import { DEFAULT_TAB_ID, ITEM_DETAIL_TABS, TAB_KEY, resolveTab } from './tabs';
import type { Item, ItemAttrsFormValues, ItemFilters } from './types';
import {
  createUomConversionDraft,
  isSameUomConversionDrafts,
  removeUomConversionDraft,
  toUomConversionDrafts,
  toUomConversionsPayload,
  upsertUomConversionDraft,
  type UomConversionDraft,
} from './uom-conversion-draft';
import { UomConversionFormDialog } from './uom-conversion-form-dialog';
import { UomConversionPane } from './uom-conversion-pane';

type ItemDetailResponse = components['schemas']['ItemDetailResponse'];
type ItemUomConversionListResponse = components['schemas']['ItemUomConversionListResponse'];

const t = messages.itemExtendedAttrs;

interface ItemAttrsFormState {
  source: ItemDetailResponse;
  baseline: ItemAttrsFormValues;
  values: ItemAttrsFormValues;
  plantId: string;
  warehouse: { baseline: string; value: string };
}

interface ItemAttrsWriteVariables {
  attrs: { values: ItemAttrsFormValues; source: Item } | null;
  warehouse: ProductionWarehouseAssign | null;
}

interface ItemPick {
  scope: string;
  itemIds: number[];
  isAssigning: boolean;
}

const NO_PICK: ItemPick = { scope: '', itemIds: [], isAssigning: false };

const seedWarehouse = (item: Item, plantId: string): ItemAttrsFormState['warehouse'] => {
  const assigned = String(productionWarehouseOf(item, plantId)?.warehouseId ?? '');
  return { baseline: assigned, value: assigned };
};

interface UomConversionDraftState {
  source: ItemUomConversionListResponse;
  baseline: UomConversionDraft[];
  drafts: UomConversionDraft[];
}

interface EditingRow<TDraft> {
  draft: TDraft;
  isNew: boolean;
}

export const ItemExtendedAttrsScreen = () => {
  const { searchParams, setSearchParams, pageSize, changePageSize } =
    usePageSizeSearchParams(ITEM_LIST_PAGE_SIZE);
  const toast = useToast();
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  const tab = resolveTab(searchParams.get(TAB_KEY));
  const page = readPage(searchParams);
  const selectedItemId = readSelectedId(searchParams, ITEM_KEY);

  const isUomTab = tab.id === 'uom';

  const plant = useMasterDataPlant();
  const hasPlant = plant.plantId !== '';
  const filters = useMemo<ItemFilters>(() => {
    const read = readItemFilters(searchParams);
    return hasPlant ? read : { ...read, productionWarehouse: '' };
  }, [searchParams, hasPlant]);
  const itemList = useItemList(filters, page, plant.plantId, !plant.isChecking, pageSize);
  const items = itemList.data?.items ?? [];
  const itemTypes = useItemTypeOptions();
  const productionWarehouses = useProductionWarehouses(plant.plantId);

  const listScope = JSON.stringify([filters, page, pageSize, plant.plantId]);
  const [lastPick, setLastPick] = useState<ItemPick>({ ...NO_PICK, scope: listScope });
  const pick = lastPick.scope === listScope ? lastPick : NO_PICK;
  const pickedIds = new Set(pick.itemIds);
  const pickedItems = items.filter((item) => pickedIds.has(item.itemId));
  const changePick = (next: Partial<ItemPick>) => {
    setLastPick({ ...pick, ...next, scope: listScope });
  };

  const pageView = toPageView(itemList.data?.page ?? { page, size: 0, total: 0 }, items.length);

  const itemDetail = useItemDetail(selectedItemId);
  const navigate = useNavigate();
  const { session } = useSession();
  const iqcPlanPath = useIqcPlanPath();
  const canOpenStandard = toWebAccess(session?.permissions).allows(INSPECTION_STANDARD_PATH);
  const uomOptions = useUomOptions(selectedItemId !== null);
  const uomCodes = useUomCodes(selectedItemId !== null);

  const mesCategories = useCodeValueOptions(CODE_GROUPS.mesCategory, {
    enabled: selectedItemId !== null,
    includeInactive: true,
  });

  const itemTypeNames = useCodeValueOptions(CODE_GROUPS.itemType, {
    enabled: selectedItemId !== null,
    includeInactive: true,
  });

  const [formState, setFormState] = useState<ItemAttrsFormState | null>(null);

  const formSource = itemDetail.data ?? null;

  if (formSource === null) {
    if (formState !== null) setFormState(null);
  } else if (formState?.source !== formSource) {
    const seeded = itemToAttrsFormValues(formSource.item);
    setFormState({
      source: formSource,
      baseline: seeded,
      values: seeded,
      plantId: plant.plantId,
      warehouse: seedWarehouse(formSource.item, plant.plantId),
    });
  } else if (formState.plantId !== plant.plantId) {
    setFormState({
      ...formState,
      plantId: plant.plantId,
      warehouse: seedWarehouse(formSource.item, plant.plantId),
    });
  }

  const isAttrsDirty =
    formState !== null && !isSameItemAttrsValues(formState.values, formState.baseline);
  const isWarehouseDirty =
    formState !== null && formState.warehouse.value !== formState.warehouse.baseline;
  const isDirty = isAttrsDirty || isWarehouseDirty;

  const [attrsFieldErrors, setAttrsFieldErrors] = useState<Record<string, string>>({});

  const settleWarehouse = () => {
    setFormState((prev) =>
      prev === null
        ? prev
        : { ...prev, warehouse: { ...prev.warehouse, baseline: prev.warehouse.value } },
    );
    void queryClient.invalidateQueries({ queryKey: itemKeys.lists });
  };

  const attrsWrite = useMasterWrite<ItemAttrsWriteVariables, Item | null>({
    request: async ({ attrs, warehouse }, headers) => {
      if (warehouse !== null) {
        const assigned = await assignProductionWarehouse(client, warehouse, createIdempotencyKey());
        if (!assigned.response.ok || attrs === null) return { ...assigned, data: null };
        settleWarehouse();
      }
      if (attrs === null) throw new Error('저장할 변경이 없습니다.');

      return client.PUT('/mdm/items/{itemId}', {
        params: {
          path: { itemId: selectedItemId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
        body: toItemUpdate(attrs.values, attrs.source),
      });
    },
    etagPath: selectedItemId === null ? null : itemDetailPath(selectedItemId),
    invalidateKeys: [itemKeys.all, planKeys.all],
    knownFields: ITEM_ATTRS_FORM_FIELDS,
    restateFieldError: restatePackageError,
    onSuccess: (saved) => {
      setAttrsFieldErrors({});
      setFormState((prev) => {
        if (prev === null) return prev;
        const next = saved === null ? prev.values : itemToAttrsFormValues(saved);
        return {
          ...prev,
          baseline: next,
          values: next,
          warehouse: { ...prev.warehouse, baseline: prev.warehouse.value },
        };
      });
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const [uomOpenedFor, setUomOpenedFor] = useState<number | null>(null);
  if (isUomTab && selectedItemId !== null && uomOpenedFor !== selectedItemId) {
    setUomOpenedFor(selectedItemId);
  }
  const uomConversionList = useUomConversions(
    selectedItemId,
    selectedItemId !== null && uomOpenedFor === selectedItemId,
  );

  const [uomConversionState, setUomConversionState] = useState<UomConversionDraftState | null>(
    null,
  );

  const uomConversionSource = uomConversionList.data ?? null;

  if (uomConversionSource === null) {
    if (uomConversionState !== null) setUomConversionState(null);
  } else if (uomConversionState?.source !== uomConversionSource) {
    const seeded = toUomConversionDrafts(uomConversionSource.items);
    setUomConversionState({ source: uomConversionSource, baseline: seeded, drafts: seeded });
  }

  const uomConversionDrafts = uomConversionState?.drafts ?? [];
  const isUomConversionDirty =
    uomConversionState !== null &&
    !isSameUomConversionDrafts(uomConversionState.drafts, uomConversionState.baseline);

  const [editingUomConversion, setEditingUomConversion] =
    useState<EditingRow<UomConversionDraft> | null>(null);

  const uomConversionWrite = useMasterWrite<UomConversionDraft[], ItemUomConversionListResponse>({
    request: (drafts, headers) =>
      client.PUT('/mdm/items/{itemId}/uom-conversions', {
        params: {
          path: { itemId: selectedItemId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': requireIfMatch(headers),
          },
        },
        body: { conversions: toUomConversionsPayload(drafts) },
      }),
    etagPath: selectedItemId === null ? null : uomConversionsPath(selectedItemId),
    invalidateKeys: [subsidiaryKeys.uomConversions(selectedItemId ?? 0)],
    knownFields: [],
    onSuccess: (saved) => {
      const next = toUomConversionDrafts(saved.items);
      setUomConversionState({ source: saved, baseline: next, drafts: next });
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const changeUomConversionDrafts = (
    next: (drafts: UomConversionDraft[]) => UomConversionDraft[],
  ) => {
    setUomConversionState((prev) =>
      prev === null ? prev : { ...prev, drafts: next(prev.drafts) },
    );
  };

  const openUomConversionDialog = (draft: UomConversionDraft, isNew: boolean) => {
    uomConversionWrite.reset();
    setEditingUomConversion({ draft, isNew });
  };

  const resetItemEditing = () => {
    attrsWrite.reset();
    setFormState(null);
    setAttrsFieldErrors({});

    uomConversionWrite.reset();
    setUomConversionState(null);
    setEditingUomConversion(null);
  };

  const resetItemEditingRef = useRef(resetItemEditing);
  resetItemEditingRef.current = resetItemEditing;

  useEffect(() => {
    resetItemEditingRef.current();
  }, [selectedItemId]);

  const patchSearchParams = (patch: (next: URLSearchParams) => void) => {
    const next = new URLSearchParams(searchParams);
    patch(next);

    if (next.toString() === searchParams.toString()) return;

    setSearchParams(next);
  };

  const applyFilters = (next: ItemFilters) => {
    setSearchParams(toSearchParams(tab.id, next, 1));
  };

  const changePage = (nextPage: number) => {
    setSearchParams(toSearchParams(tab.id, filters, nextPage));
  };

  useOnMasterDataPlantChange(plant, () => {
    if (isDirty || isUomConversionDirty) {
      patchSearchParams((next) => {
        next.delete(PRODUCTION_WAREHOUSE_KEY);
      });
      return;
    }
    setSearchParams(toSearchParams(tab.id, { ...filters, productionWarehouse: '' }, 1));
  });

  const handleSelectItem = (itemId: number) => {
    if (itemId === selectedItemId) return;

    patchSearchParams((next) => {
      next.set(ITEM_KEY, String(itemId));
    });
  };

  const handleClearItem = () => {
    if (isDirty || isUomConversionDirty) return;
    patchSearchParams((next) => {
      next.delete(ITEM_KEY);
    });
  };

  const changeTab = (value: string) => {
    patchSearchParams((next) => {
      if (value === DEFAULT_TAB_ID) {
        next.delete(TAB_KEY);
      } else {
        next.set(TAB_KEY, value);
      }
    });
  };

  const changeAttrsValues = (patch: Partial<ItemAttrsFormValues>) => {
    setFormState((prev) =>
      prev === null ? prev : { ...prev, values: { ...prev.values, ...patch } },
    );

    for (const field of Object.keys(patch)) {
      attrsWrite.clearFieldError(field);
      setAttrsFieldErrors((prev) => {
        if (!(field in prev)) return prev;
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleSaveAttrs = () => {
    if (formState === null) return;

    const errors = validateItemAttrsForm(formState.values);
    setAttrsFieldErrors(errors);

    if (Object.keys(errors).length > 0) return;

    const { item } = formState.source;
    attrsWrite.write({
      attrs: isAttrsDirty ? { values: formState.values, source: item } : null,
      warehouse: isWarehouseDirty
        ? {
            plantId: Number(formState.plantId),
            warehouseId:
              formState.warehouse.value === '' ? null : Number(formState.warehouse.value),
            itemIds: [item.itemId],
          }
        : null,
    });
  };

  const reloadItemDetail = () => {
    resetItemEditing();
    void itemDetail.refetch();
  };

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

  const renderAttrsPane = (): ReactNode => {
    if (formState === null || itemDetail.data === undefined) return null;
    const { item } = formState.source;

    return (
      <ItemAttrsPane
        values={formState.values}
        itemTypeCode={item.itemTypeCode}
        uomOptions={selectableOptions(uomOptions, formState.values.defaultLotStorageUomId)}
        packageUomOptions={selectableOptions(uomOptions, formState.values.defaultPackageUomId)}
        onChange={changeAttrsValues}
        fieldErrors={{ ...attrsWrite.fieldErrors, ...attrsFieldErrors }}
        banner={<SaveErrorBanner error={attrsWrite.error} onReload={reloadItemDetail} />}
        isDirty={isDirty}
        isSaving={attrsWrite.isSaving}
        iqcPlanReady={itemDetail.data.iqcPlanReady}
        onOpenIqcPlan={
          canOpenStandard
            ? () => {
                const itemId = itemDetail.data.item.itemId;
                void iqcPlanPath(itemId).then((path) => navigate(path));
              }
            : undefined
        }
        productionWarehouse={
          hasPlant && canHaveProductionWarehouse(item.itemTypeCode)
            ? {
                value: formState.warehouse.value,
                options: productionWarehouseSelectOptions(
                  productionWarehouses.data ?? [],
                  productionWarehouseOf(item, plant.plantId),
                ),
                onChange: (value) => {
                  setFormState((prev) =>
                    prev === null ? prev : { ...prev, warehouse: { ...prev.warehouse, value } },
                  );
                },
              }
            : undefined
        }
        cartLoadUom={
          item.cartLoadQty === undefined
            ? undefined
            : lookupLabel(uomCodes.entries, item.baseUomId, uomCodes.isLoading, uomCodes.isError)
        }
        onSave={handleSaveAttrs}
        onCancel={() => {
          setAttrsFieldErrors({});
          attrsWrite.reset();
          setFormState((prev) =>
            prev === null
              ? prev
              : {
                  ...prev,
                  values: prev.baseline,
                  warehouse: { ...prev.warehouse, value: prev.warehouse.baseline },
                },
          );
        }}
      />
    );
  };

  const renderUomConversionPane = (): ReactNode => (
    <UomConversionPane
      drafts={uomConversionDrafts}
      isLoading={uomConversionList.isPending}
      uomEntries={uomOptions.entries}
      isUomLoading={uomOptions.isLoading}
      isUomError={uomOptions.isError}
      optionsNotice={null}
      loadError={
        uomConversionList.isError ? (
          <LoadErrorBanner
            error={uomConversionList.error}
            onRetry={() => void uomConversionList.refetch()}
          />
        ) : null
      }
      banner={<SaveErrorBanner error={uomConversionWrite.error} />}
      isDirty={isUomConversionDirty}
      isSaving={uomConversionWrite.isSaving}
      onAdd={() => openUomConversionDialog(createUomConversionDraft(), true)}
      onEdit={(draftId) => {
        const found = uomConversionDrafts.find((draft) => draft.draftId === draftId);
        if (found !== undefined) openUomConversionDialog(found, false);
      }}
      onRemove={(draftId) => {
        changeUomConversionDrafts((drafts) => removeUomConversionDraft(drafts, draftId));
      }}
      onSave={() => {
        if (uomConversionState === null) return;

        uomConversionWrite.write(uomConversionState.drafts);
      }}
      onCancel={() => {
        uomConversionWrite.reset();
        setUomConversionState((prev) =>
          prev === null ? prev : { ...prev, drafts: prev.baseline },
        );
      }}
    />
  );

  const tabContentOf = (tabId: string): ReactNode => {
    if (tabId === 'attrs') return renderAttrsPane();
    if (tabId === 'uom') return renderUomConversionPane();
    if (tabId === 'res' && selectedItemId !== null) {
      return <ItemResourceMapSection key={selectedItemId} itemId={selectedItemId} />;
    }

    return null;
  };

  const renderDetail = (): ReactNode => {
    if (selectedItemId === null) {
      return (
        <EmptyState
          size="sm"
          icon={
            <span className="inspection-standard-empty-icon">
              <Icon name="assignment" size={20} />
            </span>
          }
          title={t.empty.notSelected}
          description={t.empty.notSelectedDescription}
        />
      );
    }

    if (itemDetail.isError) {
      return <LoadErrorBanner error={itemDetail.error} onRetry={() => void itemDetail.refetch()} />;
    }

    if (itemDetail.data === undefined) {
      return (
        <div role="status" aria-label={t.loading.itemDetail}>
          <SkeletonText lines={4} />
        </div>
      );
    }

    return (
      <>
        {renderOptionsNotice([uomOptions])}
        <ItemOriginFacts
          item={itemDetail.data.item}
          uomEntries={uomCodes.entries}
          isUomLoading={uomCodes.isLoading}
          isUomError={uomCodes.isError}
          itemTypeOptions={itemTypeNames.data}
          mesCategoryName={codeValueName(
            mesCategories.data,
            itemDetail.data.item.mesCategoryCode ?? '',
          )}
        />
        <Tabs
          className="detail-foot-fill"
          aria-label={t.tabs.label}
          value={tab.id}
          onChange={changeTab}
          items={ITEM_DETAIL_TABS.map((definition) => ({
            value: definition.id,
            label: definition.label,
            content: definition.id === tab.id ? tabContentOf(definition.id) : null,
          }))}
        />
      </>
    );
  };

  return (
    <>
      <BoardFrame
        splitKey="omf-mes:item-extended-attrs:split"
        splitter={{ label: t.splitter, collapseLabel: t.listCollapse, expandLabel: t.listExpand }}
        above={{
          label: t.panes.filter,
          content: (
            <div className="pane po-board-filter item-master-filter filter-field-surface">
              <ItemFilterBar
                applied={filters}
                onApply={applyFilters}
                itemTypeOptions={itemTypes.data}
                production={hasPlant ? { warehouses: productionWarehouses.data } : undefined}
              />
            </div>
          ),
        }}
        list={{
          label: t.panes.item,
          count: itemList.data?.page.total,
          action: hasPlant ? (
            <>
              {pickedItems.length > 0 && (
                <span className="production-warehouse-picked">
                  {t.productionWarehouse.picked(pickedItems.length)}
                </span>
              )}
              <Button
                size="sm"
                variant="outlined"
                disabled={pickedItems.length === 0 || isDirty}
                title={isDirty ? t.productionWarehouse.assignSaveFirst : undefined}
                onClick={() => changePick({ isAssigning: true })}
              >
                {t.productionWarehouse.assign}
              </Button>
            </>
          ) : undefined,
          content: (
            <ItemListPane
              items={items}
              isLoading={itemList.isPending}
              appliedFilters={filters}
              onApplyFilters={applyFilters}
              pageView={pageView}
              onChangePage={changePage}
              pageSizes={PAGE_SIZES}
              onChangePageSize={changePageSize}
              selectedItemId={selectedItemId}
              onSelect={handleSelectItem}
              onClearSelection={handleClearItem}
              itemTypeOptions={itemTypes.data}
              production={
                hasPlant
                  ? {
                      plantId: plant.plantId,
                      checkedIds: pickedIds,
                      onCheck: (itemIds) => changePick({ itemIds }),
                    }
                  : undefined
              }
              loadError={
                itemList.isError ? (
                  <LoadErrorBanner error={itemList.error} onRetry={() => void itemList.refetch()} />
                ) : null
              }
            />
          ),
        }}
        detail={{ label: t.panes.detail, content: renderDetail() }}
      />

      {pick.isAssigning && pickedItems.length > 0 && (
        <ProductionWarehouseDialog
          plantId={plant.plantId}
          items={pickedItems}
          onClose={() => changePick({ isAssigning: false })}
          onAssigned={() => {
            changePick(NO_PICK);
            toast.show({ variant: 'success', description: messages.common.saved });
          }}
        />
      )}

      {editingUomConversion !== null && (
        <UomConversionFormDialog
          draft={editingUomConversion.draft}
          isNew={editingUomConversion.isNew}
          otherDrafts={uomConversionDrafts}
          uomOptions={(selected) => selectableOptions(uomOptions, selected)}
          onClose={() => setEditingUomConversion(null)}
          onConfirm={(next) => {
            changeUomConversionDrafts((drafts) => upsertUomConversionDraft(drafts, next));
            setEditingUomConversion(null);
          }}
        />
      )}
    </>
  );
};
