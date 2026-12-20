import {
  Button,
  Checkbox,
  Chip,
  type Column,
  EmptyState,
  IconButton,
  SkeletonText,
  SearchInput,
  useToast,
} from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useEffect, useId, useMemo, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { BoardFrame } from '../../patterns/board-frame';
import { pickBom, useBomTree, type BomTreeRow } from '../../patterns/bom-tree';
import { BomTreeCell } from '../../patterns/bom-tree-cell';
import { hasChangedFilters } from '../../patterns/filter-more';
import { itemSpecColumn } from '../../patterns/item-spec';
import { ListTable } from '../../patterns/list-table';
import { SaveErrorBanner, useMasterWrite } from '../../patterns/master';
import {
  plantIdQuery,
  useMasterDataPlant,
  useOnMasterDataPlantChange,
} from '../../patterns/master-data-plant';
import { OneLine } from '../../patterns/po-board';
import { Select } from '../../patterns/select';
import {
  bomName,
  componentRowName,
  extensionLabels,
  requiredQtyText,
} from './bom-component-format';
import { BomComponentFormDialog } from './bom-component-form-dialog';
import {
  BOM_COMPONENT_FORM_FIELDS,
  componentToFormValues,
  isSameBomComponentValues,
  toBomComponentUpdate,
  type BomComponentFormValues,
} from './bom-component-mappers';
import { bomComponentDetailPath, bomKeys, useBomComponentDetail } from './bom-queries';
import {
  bomTreeKeys,
  itemBomTree,
  PARENT_PAGE_SIZE,
  type ItemSummary,
  useBomTreeList,
  useItemSummaries,
  useParentItems,
} from './bom-tree-queries';
import { CODE_GROUPS, useCodeValueOptions } from './code-values';
import { useItemTypeOptions } from './item-queries';
import { LoadErrorBanner } from '../../patterns/load-error-banner';
import { useRoutingOperationOptions, useUomCodes, type LookupResult } from './lookups';
import { codeValueName, lookupLabel, selectableOptions } from './options';
import { PageNav } from './page-nav';
import { PAGE_SIZES } from '../../patterns/page-nav';
import { usePageSizeSearchParams } from '../../patterns/page-nav/page-size-param';
import { toPageView } from './pagination';
import { SetDefaultDialog } from './set-default-dialog';

type Bom = components['schemas']['Bom'];
type BomComponent = components['schemas']['BomComponent'];
type BomComponentDetailResponse = components['schemas']['BomComponentDetailResponse'];
type Item = components['schemas']['Item'];

const t = messages.itemExtendedAttrs;
const tb = t.bomTab;

const PARENT_TYPES = ['FINISHED', 'SEMI_FINISHED'] as const;
const DEFAULT_PARENT_TYPE = '';

interface Filters {
  q: string;
  type: string;
  hasBom: boolean;
}

const DEFAULT_FILTERS: Filters = { q: '', type: DEFAULT_PARENT_TYPE, hasBom: true };

const readId = (value: string | null): number | null => {
  const id = Number(value ?? '');
  return Number.isInteger(id) && id > 0 ? id : null;
};

const readFilters = (params: URLSearchParams): Filters => {
  const type = params.get('type') ?? '';
  return {
    q: params.get('q') ?? '',
    type: (PARENT_TYPES as readonly string[]).includes(type) ? type : DEFAULT_PARENT_TYPE,
    hasBom: params.get('bom') !== 'all',
  };
};

const toSearchParams = (
  filters: Filters,
  page = 1,
  item: number | null = null,
  rev: number | null = null,
) => {
  const next = new URLSearchParams();
  if (filters.q !== '') next.set('q', filters.q);
  if (filters.type !== DEFAULT_PARENT_TYPE) next.set('type', filters.type);
  if (!filters.hasBom) next.set('bom', 'all');
  if (page > 1) next.set('page', String(page));
  if (item !== null) next.set('item', String(item));
  if (item !== null && rev !== null) next.set('rev', String(rev));
  return next;
};

interface FilterBarProps {
  applied: Filters;
  typeName: (code: string) => string;
  onSearch: (filters: Filters) => void;
}

const FilterBar = ({ applied, typeName, onSearch }: FilterBarProps) => {
  const typeId = useId();
  const [q, setQ] = useState(applied.q);

  useEffect(() => {
    setQ(applied.q);
  }, [applied.q]);

  const isChanged = hasChangedFilters(DEFAULT_FILTERS, { ...applied, q }, applied);

  return (
    <form
      className="filter-bar"
      onSubmit={(event) => {
        event.preventDefault();
        onSearch({ ...applied, q: q.trim() });
      }}
    >
      <SearchInput
        containerClassName="item-attrs-search-input"
        label={tb.fields.q}
        value={q}
        placeholder={t.filters.itemSearchPlaceholder}
        clearLabel={messages.common.clear}
        onChange={(event) => {
          setQ(event.target.value);
        }}
        onClear={() => {
          setQ('');
        }}
      />
      <div className="field-cell">
        <label className="field-label" htmlFor={typeId}>
          {t.filters.itemTypeLabel}
        </label>
        <Select
          id={typeId}
          value={applied.type}
          options={[
            { value: '', label: t.filters.itemTypeAll },
            ...PARENT_TYPES.map((code) => ({ value: code, label: typeName(code) })),
          ]}
          onChange={(value) => {
            onSearch({ ...applied, q: q.trim(), type: value });
          }}
        />
      </div>
      <div className="field-cell field-cell-unlabeled">
        <Checkbox
          checked={applied.hasBom}
          onChange={(event) => {
            onSearch({ ...applied, q: q.trim(), hasBom: event.target.checked });
          }}
        >
          {tb.fields.hasBom}
        </Checkbox>
      </div>
      <div className="field-cell field-cell-unlabeled filter-actions-end">
        <div className="filter-actions">
          <Button type="submit">{messages.common.search}</Button>
          {isChanged && (
            <Button
              variant="outlined"
              onClick={() => {
                setQ('');
                onSearch(DEFAULT_FILTERS);
              }}
            >
              {messages.common.reset}
            </Button>
          )}
        </div>
      </div>
    </form>
  );
};

const formatRate = (rate: number): string => `${String(Math.round(rate * 10000) / 100)}%`;

const orEmpty = (value: string | null | undefined): string =>
  value === null || value === undefined || value === '' ? t.values.empty : value;

type ItemWithErp = Item & { erpSpec?: string | null };

interface ParentFactsProps {
  item: ItemSummary;
  bom: Bom;
  typeName: (code: string) => string;
  statusName: (code: string) => string;
  uomName: (uomId: number) => string;
}

const ParentFacts = ({ item, bom, typeName, statusName, uomName }: ParentFactsProps) => {
  const detail = item.item as ItemWithErp | null;
  const facts: { key: string; label: string; value: string; code?: boolean; wide?: boolean }[] = [
    { key: 'code', label: t.origin.fields.itemCode, value: item.code ?? item.name, code: true },
    {
      key: 'name',
      label: t.origin.fields.itemName,
      value: detail?.itemName ?? t.values.empty,
      wide: true,
    },
    {
      key: 'type',
      label: tb.fields.itemType,
      value: detail === null ? t.values.empty : typeName(detail.itemTypeCode),
    },
    { key: 'spec', label: t.origin.fields.spec, value: orEmpty(detail?.erpSpec) },
    {
      key: 'uom',
      label: t.origin.fields.baseUom,
      value: detail === null ? t.values.empty : uomName(detail.baseUomId),
    },
    {
      key: 'baseQty',
      label: t.bom.fields.baseQty,
      value: requiredQtyText(bom.baseQty, uomName(bom.baseUomId)),
    },
    { key: 'bom', label: t.bom.fields.bomCode, value: bom.bomCode, code: true },
    { key: 'rev', label: t.bom.fields.bomVersion, value: String(bom.bomVersion) },
    { key: 'status', label: t.bom.fields.status, value: statusName(bom.statusCode) },
    {
      key: 'effective',
      label: t.bom.fields.validPeriod,
      value: t.bom.values.period(bom.effectiveFrom, bom.effectiveTo ?? t.values.empty),
      wide: true,
    },
  ];

  return (
    <div className="bom-parent-box">
      <dl className="bom-parent-grid" aria-label={tb.parentFacts}>
        {facts.map((fact) => (
          <div key={fact.key} data-wide={fact.wide === true ? '' : undefined}>
            <dt>{fact.label}</dt>
            <dd className={fact.code === true ? 'bom-tree-code' : undefined}>{fact.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
};

const ProcessCell = ({
  component,
  parentItemId,
}: {
  component: BomComponent;
  parentItemId: number;
}) => {
  const operations = useRoutingOperationOptions(parentItemId, true);
  if ((component.routingOperationId ?? null) === null) return t.values.empty;
  return (
    <OneLine
      text={lookupLabel(
        operations.entries,
        component.routingOperationId,
        operations.isLoading,
        operations.isError,
      )}
    />
  );
};

interface EditingRow {
  bomId: number;
  bomComponentId: number;
  parentItemId: number;
  rowName: string;
  itemCode: string | null;
  itemName: string;
}

interface ComponentFormState {
  source: BomComponentDetailResponse;
  baseline: BomComponentFormValues;
  values: BomComponentFormValues;
}

interface BomTreeTableProps {
  bom: Bom;
  plantId: string;
  uoms: LookupResult;
  onEdit: (row: EditingRow) => void;
}

const BomTreeTable = ({ bom, plantId, uoms, onEdit }: BomTreeTableProps) => {
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const source = useMemo(() => itemBomTree(plantId), [plantId]);
  const rows = useBomTree({ itemId: bom.parentItemId, bomId: bom.bomId }, collapsed, source);
  const itemOf = useItemSummaries(rows.map((row) => row.itemId));
  const queryClient = useQueryClient();
  const retryFailed = (): void => {
    void queryClient.refetchQueries({
      queryKey: bomKeys.all,
      predicate: (query) => query.state.status === 'error',
    });
  };

  const toggle = (key: string): void => {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const rowLabel = (row: BomTreeRow): string => {
    const item = itemOf(row.itemId);
    return componentRowName(
      row.component?.sequenceNo ?? 0,
      item.code === null ? item.name : `${item.code} · ${item.name}`,
    );
  };

  const columns: Column<BomTreeRow>[] = [
    {
      key: 'edit',
      header: t.component.fields.edit,
      align: 'center',
      width: '56px',
      render: (row) => {
        const { component, parentItemId } = row;
        if (component === null || parentItemId === null) return null;
        return (
          <IconButton
            icon="edit"
            size="sm"
            aria-label={t.component.actions.editRow(rowLabel(row))}
            onClick={() => {
              onEdit({
                bomId: component.bomId,
                bomComponentId: component.bomComponentId,
                parentItemId,
                rowName: rowLabel(row),
                itemCode: itemOf(row.itemId).code,
                itemName: itemOf(row.itemId).name,
              });
            }}
          />
        );
      },
    },
    {
      key: 'item',
      header: t.origin.fields.itemCode,
      render: (row) => {
        const item = itemOf(row.itemId);
        return (
          <BomTreeCell
            row={row}
            code={item.code}
            name={item.name}
            labels={tb.tree}
            onToggle={toggle}
            onRetry={retryFailed}
          />
        );
      },
    },
    {
      key: 'itemName',
      header: t.origin.fields.itemName,
      width: '180px',
      render: (row) => {
        const item = itemOf(row.itemId);
        return item.code === null ? t.values.empty : <OneLine text={item.name} />;
      },
    },
    itemSpecColumn((row) => ({ itemId: row.itemId })),
    {
      key: 'requiredQty',
      header: tb.columns.requiredQty,
      width: '104px',
      align: 'end',
      render: (row) =>
        row.component === null
          ? t.values.empty
          : requiredQtyText(
              row.component.requiredQty,
              lookupLabel(uoms.entries, row.component.uomId, uoms.isLoading, uoms.isError),
            ),
    },
    {
      key: 'scrapRate',
      header: tb.columns.scrapRate,
      width: '64px',
      align: 'end',
      render: (row) =>
        row.component === null ? t.values.empty : formatRate(row.component.scrapRate),
    },
    {
      key: 'isMandatory',
      header: tb.columns.isMandatory,
      align: 'center',
      width: '52px',
      render: (row) =>
        row.component === null
          ? t.values.empty
          : row.component.isMandatory
            ? tb.values.yes
            : tb.values.no,
    },
    {
      key: 'process',
      header: t.component.fields.process,
      width: '96px',
      render: (row) =>
        row.component === null || row.parentItemId === null ? (
          t.values.empty
        ) : (
          <ProcessCell component={row.component} parentItemId={row.parentItemId} />
        ),
    },
    {
      key: 'extensions',
      header: t.component.fields.extensions,
      align: 'center',
      width: '80px',
      render: (row) => {
        const labels = row.component === null ? [] : extensionLabels(row.component);
        if (labels.length === 0) return t.values.empty;
        return labels.map((label) => (
          <Chip key={label} variant="status" status="info" size="sm">
            {label}
          </Chip>
        ));
      },
    },
  ];

  return (
    <ListTable
      label={t.component.paneTitle}
      className="bom-tree-table bom-tree-split"
      storageKey="omf-mes:item-boms:columns:tree"
      minWidth="59rem"
      columns={columns}
      rows={rows}
      getRowId={(row) => row.key}
    />
  );
};

interface BomDetailProps {
  parentItemId: number;
  plantId: string;
  requestedBomId: number | null;
  onPickBom: (bomId: number) => void;
}

const BomDetail = ({ parentItemId, plantId, requestedBomId, onPickBom }: BomDetailProps) => {
  const toast = useToast();
  const { client } = useApiClient();
  const bomSelectId = useId();

  const list = useBomTreeList(parentItemId, plantId);
  const boms = list.data ?? EMPTY_BOMS;
  const bom = boms.find((each) => each.bomId === requestedBomId) ?? pickBom(boms) ?? null;

  const parentOf = useItemSummaries([parentItemId]);
  const itemTypes = useItemTypeOptions();
  const statuses = useCodeValueOptions(CODE_GROUPS.masterVersionStatus, { includeInactive: true });
  const uoms = useUomCodes(true);
  const uomName = (uomId: number): string =>
    lookupLabel(uoms.entries, uomId, uoms.isLoading, uoms.isError);

  const [pendingDefault, setPendingDefault] = useState<Bom | null>(null);
  const setDefaultWrite = useMasterWrite<number, Bom>({
    request: (bomId, headers) =>
      client.POST('/planning/boms/{bomId}:set-default', {
        params: {
          path: { bomId },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
      }),
    /* **반드시 `null`이다**(§5.3 표 5행) — 계약에 이 쓰기의 `If-Match` 가 없다. 상세 경로를 주면 요청이 멈춘다. */
    etagPath: null,
    invalidateKeys: [bomTreeKeys.list(parentItemId, plantId)],
    knownFields: [],
    onSuccess: () => {
      setPendingDefault(null);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const [editing, setEditing] = useState<EditingRow | null>(null);
  const detail = useBomComponentDetail(editing?.bomId ?? null, editing?.bomComponentId ?? null);
  const operations = useRoutingOperationOptions(editing?.parentItemId ?? null, editing !== null);
  const [formState, setFormState] = useState<ComponentFormState | null>(null);

  const formSource = detail.data ?? null;
  if (formSource === null) {
    if (formState !== null) setFormState(null);
  } else if (formState?.source !== formSource) {
    const seeded = componentToFormValues(formSource.bomComponent);
    setFormState({ source: formSource, baseline: seeded, values: seeded });
  }

  const componentWrite = useMasterWrite<BomComponentFormValues, BomComponent>({
    request: (values, headers) =>
      client.PUT('/planning/boms/{bomId}/components/{bomComponentId}', {
        params: {
          path: { bomId: editing?.bomId ?? 0, bomComponentId: editing?.bomComponentId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
        body: toBomComponentUpdate(values),
      }),
    etagPath:
      editing === null ? null : bomComponentDetailPath(editing.bomId, editing.bomComponentId),
    invalidateKeys:
      editing === null
        ? []
        : [bomKeys.components(editing.bomId), bomTreeKeys.components(editing.bomId)],
    knownFields: BOM_COMPONENT_FORM_FIELDS,
    onSuccess: () => {
      setEditing(null);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  if (list.isError) {
    return <LoadErrorBanner error={list.error} onRetry={() => void list.refetch()} />;
  }
  if (list.isPending) {
    return (
      <div role="status" aria-label={tb.loading.boms}>
        <SkeletonText lines={3} />
      </div>
    );
  }
  if (bom === null) return <EmptyState size="sm" live title={tb.empty.noBomTitle} />;

  const typeName = (code: string): string => codeValueName(itemTypes.data, code);
  const statusName = (code: string): string => codeValueName(statuses.data, code);

  return (
    <>
      {(boms.length > 1 || !bom.isDefault) && (
        <div className="filter-bar item-bom-choice">
          <div className="field-cell">
            <label className="field-label" htmlFor={bomSelectId}>
              {tb.fields.bom}
            </label>
            <Select
              id={bomSelectId}
              value={String(bom.bomId)}
              options={boms.map((each) => ({
                value: String(each.bomId),
                label: each.isDefault ? tb.values.defaultBom(bomName(each)) : bomName(each),
              }))}
              onChange={(value) => {
                onPickBom(Number(value));
              }}
            />
          </div>
          {!bom.isDefault && (
            <div className="field-cell field-cell-unlabeled">
              <Button
                variant="outlined"
                onClick={() => {
                  setDefaultWrite.reset();
                  setPendingDefault(bom);
                }}
              >
                {t.bom.dialog.setDefaultConfirm}
              </Button>
            </div>
          )}
        </div>
      )}
      <ParentFacts
        item={parentOf(parentItemId)}
        bom={bom}
        typeName={typeName}
        statusName={statusName}
        uomName={uomName}
      />
      <BomTreeTable
        key={bom.bomId}
        bom={bom}
        plantId={plantId}
        uoms={uoms}
        onEdit={(row) => {
          componentWrite.reset();
          setEditing(row);
        }}
      />

      {editing !== null && (
        <BomComponentFormDialog
          itemCode={editing.itemCode}
          itemName={editing.itemName}
          loadError={
            detail.isError ? (
              <LoadErrorBanner error={detail.error} onRetry={() => void detail.refetch()} />
            ) : null
          }
          values={formState?.values ?? null}
          onChange={(patch) => {
            setFormState((prev) => {
              if (prev === null) return prev;
              const next = { ...prev.values, ...patch };
              if (patch.routingOperationId !== undefined) {
                next.actualUseProcessId =
                  operations.processByOperation.get(patch.routingOperationId) ?? '';
              }
              return { ...prev, values: next };
            });
            for (const field of Object.keys(patch)) componentWrite.clearFieldError(field);
          }}
          routingOperationOptions={(selected) => selectableOptions(operations, selected)}
          routingOperationDisabledReason={
            operations.isLoading || operations.entries.some((entry) => entry.isActive)
              ? undefined
              : t.component.actionReasons.routingOperationEmpty
          }
          fieldErrors={componentWrite.fieldErrors}
          banner={<SaveErrorBanner error={componentWrite.error} />}
          isDirty={
            formState !== null && !isSameBomComponentValues(formState.values, formState.baseline)
          }
          isSaving={componentWrite.isSaving}
          onSave={() => {
            if (formState === null) return;
            componentWrite.write(formState.values);
          }}
          onClose={() => {
            componentWrite.reset();
            setEditing(null);
          }}
        />
      )}

      {pendingDefault !== null && (
        <SetDefaultDialog
          bomName={bomName(pendingDefault)}
          isSaving={setDefaultWrite.isSaving}
          banner={<SaveErrorBanner error={setDefaultWrite.error} />}
          onClose={() => {
            setDefaultWrite.reset();
            setPendingDefault(null);
          }}
          onConfirm={() => {
            setDefaultWrite.write(pendingDefault.bomId);
          }}
        />
      )}
    </>
  );
};

const EMPTY_BOMS: Bom[] = [];

type ParentRow = Item;

export const ItemBomScreen = () => {
  const { searchParams, setSearchParams, pageSize, changePageSize } =
    usePageSizeSearchParams(PARENT_PAGE_SIZE);
  const filters = readFilters(searchParams);
  const page = readId(searchParams.get('page')) ?? 1;
  const parentItemId = readId(searchParams.get('item'));
  const requestedBomId = readId(searchParams.get('rev'));

  const plant = useMasterDataPlant();
  const parents = useParentItems(
    {
      itemTypeCode: filters.type === '' ? PARENT_TYPES : [filters.type],
      ...(filters.hasBom ? { hasBom: true } : {}),
      ...(filters.q === '' ? {} : { q: filters.q }),
      ...(page > 1 ? { page } : {}),
      ...(pageSize === PARENT_PAGE_SIZE ? {} : { size: pageSize }),
      ...plantIdQuery(plant.plantId),
    },
    !plant.isChecking,
  );
  useOnMasterDataPlantChange(plant, () => {
    setSearchParams(toSearchParams(filters));
  });
  const itemTypes = useItemTypeOptions();
  const typeName = (code: string): string => codeValueName(itemTypes.data, code);
  const parentRows = parents.data?.items ?? EMPTY_PARENTS;
  const pageView = toPageView(
    parents.data?.page ?? { page, size: PARENT_PAGE_SIZE, total: 0 },
    parentRows.length,
  );

  const parentColumns: Column<ParentRow>[] = [
    {
      key: 'itemCode',
      header: t.origin.fields.itemCode,
      width: '152px',
      render: (row) => <span className="bom-tree-code bom-code-cell">{row.itemCode}</span>,
    },
    {
      key: 'itemName',
      header: t.origin.fields.itemName,
      render: (row) => <OneLine text={row.itemName} />,
    },
    itemSpecColumn((row) => ({ itemId: row.itemId })),
    {
      key: 'itemTypeCode',
      header: t.origin.fields.itemType,
      align: 'center',
      width: '104px',
      render: (row) => <OneLine text={typeName(row.itemTypeCode)} />,
    },
  ];

  const listContent = (): ReactNode => {
    if (parents.isError) {
      return <LoadErrorBanner error={parents.error} onRetry={() => void parents.refetch()} />;
    }
    if (parents.isPending) {
      return (
        <div role="status" aria-label={tb.loading.parents}>
          <SkeletonText lines={4} />
        </div>
      );
    }
    return (
      <>
        <ListTable
          label={tb.panes.parents}
          storageKey="omf-mes:item-boms:columns:parents:v2"
          minWidth="26rem"
          columns={parentColumns}
          rows={parentRows}
          getRowId={(row) => String(row.itemId)}
          pick={{
            columnKey: 'itemCode',
            label: (row) => t.pickItem(row.itemCode),
            currentId: parentItemId === null ? null : String(parentItemId),
            onPick: (row) => {
              setSearchParams(toSearchParams(filters, page, row.itemId));
            },
            onUnpick: () => {
              setSearchParams(toSearchParams(filters, page));
            },
          }}
          empty={
            <EmptyState
              size="sm"
              live
              title={pageView.isBeyondLast ? tb.empty.parentsBeyondLast : tb.empty.noParentsTitle}
            />
          }
        />
        <PageNav
          view={pageView}
          onChange={(next) => {
            setSearchParams(toSearchParams(filters, next, parentItemId));
          }}
          sizes={PAGE_SIZES}
          onChangeSize={changePageSize}
        />
      </>
    );
  };

  return (
    <BoardFrame
      splitKey="omf-mes:item-boms:split"
      splitter={{ label: tb.splitter, collapseLabel: tb.listCollapse, expandLabel: tb.listExpand }}
      above={{
        label: t.panes.filter,
        content: (
          <div className="pane po-board-filter item-master-filter filter-field-surface">
            <FilterBar
              applied={filters}
              typeName={typeName}
              onSearch={(next) => {
                setSearchParams(toSearchParams(next));
              }}
            />
          </div>
        ),
      }}
      list={{ label: tb.panes.parents, count: parents.data?.page.total, content: listContent() }}
      detail={{
        label: t.component.paneTitle,
        scroll: false,
        content:
          parentItemId === null ? (
            <EmptyState size="sm" title={tb.empty.noParentTitle} />
          ) : plant.isChecking ? (
            <div role="status" aria-label={tb.loading.boms}>
              <SkeletonText lines={4} />
            </div>
          ) : (
            <BomDetail
              key={parentItemId}
              parentItemId={parentItemId}
              plantId={plant.plantId}
              requestedBomId={requestedBomId}
              onPickBom={(bomId) => {
                setSearchParams(toSearchParams(filters, page, parentItemId, bomId));
              }}
            />
          ),
      }}
    />
  );
};

const EMPTY_PARENTS: Item[] = [];
