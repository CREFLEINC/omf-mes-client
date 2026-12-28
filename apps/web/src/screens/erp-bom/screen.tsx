import {
  Checkbox,
  Chip,
  type Column,
  EmptyState,
  Icon,
  SkeletonText,
  TextField,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';

import { pickBom, useBomTree, type BomTreeRoot, type BomTreeRow } from '../../patterns/bom-tree';
import { BomTreeCell } from '../../patterns/bom-tree-cell';
import { CutHint } from '../../patterns/cut-hint';
import { hasChangedFilters } from '../../patterns/filter-more';
import {
  FIT_PLACEHOLDER_CLASS,
  useFitPlaceholderWidth,
} from '../../patterns/fit-placeholder-width';
import { itemSpecColumn } from '../../patterns/item-spec';
import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import { ListTable } from '../../patterns/list-table';
import { PAGE_SIZES, PageNav, type PageSize } from '../../patterns/page-nav';
import { Select } from '../../patterns/select';
import { LoadErrorBanner } from '../../patterns/load-error-banner';
import { UsageChip } from '../../patterns/usage-chip';
import {
  ERP_DATA_ORIENTATION_KEY,
  ErpDetailGrid,
  ErpFilterActions,
  ErpPickEmpty,
} from '../erp-item/erp-data-parts';
import {
  ERP_BOM_TREE,
  erpBomKeys,
  type ItemDetail,
  type ItemSummary,
  type NameOf,
  PARENT_PAGE_SIZE,
  useBomList,
  useItemSummaries,
  useParentItems,
  useItemTypeNames,
  useUomNames,
} from './queries';
import type { Bom } from './types';

const t = messages.erpBom;

const MandatoryChip = ({ value }: { value: boolean }) => (
  <Chip variant="status" size="sm" status={value ? 'info' : 'idle'}>
    {value ? t.values.mandatory : t.values.optional}
  </Chip>
);

const formatQty = (qty: number, uom: string): string => `${qty.toLocaleString('ko-KR')} ${uom}`;

const formatRate = (rate: number): string => `${String(Math.round(rate * 10000) / 100)}%`;

const oneLine = (text: string) => (
  <CutHint className="cut-hint-text" text={text}>
    {text}
  </CutHint>
);

const PARENT_TYPES = ['FINISHED', 'SEMI_FINISHED'] as const;
const ALL_TYPES = '';

interface Filters {
  q: string;
  type: string;
  hasBom: boolean;
}

const DEFAULT_FILTERS: Filters = { q: '', type: ALL_TYPES, hasBom: true };

const readId = (value: string | null): number | null => {
  const id = Number(value ?? '');
  return Number.isInteger(id) && id > 0 ? id : null;
};

const readFilters = (params: URLSearchParams): Filters => {
  const type = params.get('type') ?? '';
  return {
    q: params.get('q') ?? '',
    type: (PARENT_TYPES as readonly string[]).includes(type) ? type : ALL_TYPES,
    hasBom: params.get('bom') !== 'all',
  };
};

const readSize = (params: URLSearchParams): PageSize | null => {
  const size = Number(params.get('size') ?? '');
  return PAGE_SIZES.find((option) => option === size) ?? null;
};

const toSearchParams = (
  filters: Filters,
  page = 1,
  item: number | null = null,
  size: PageSize | null = null,
) => {
  const next = new URLSearchParams();
  if (filters.q !== '') next.set('q', filters.q);
  if (filters.type !== ALL_TYPES) next.set('type', filters.type);
  if (!filters.hasBom) next.set('bom', 'all');
  if (page > 1) next.set('page', String(page));
  if (item !== null) next.set('item', String(item));
  if (size !== null) next.set('size', String(size));
  return next;
};

interface FilterBarProps {
  applied: Filters;
  onSearch: (filters: Filters) => void;
  onReset: () => void;
}

const FilterBar = ({ applied, onSearch, onReset }: FilterBarProps) => {
  const typeNameOf = useItemTypeNames();
  const typeId = useId();
  const [q, setQ] = useState(applied.q);
  const searchRef = useFitPlaceholderWidth(t.fields.qPlaceholder);

  useEffect(() => {
    setQ(applied.q);
  }, [applied.q]);

  const reset = (): void => {
    setQ('');
    onReset();
  };

  const isChanged = hasChangedFilters(DEFAULT_FILTERS, { ...applied, q }, applied);

  return (
    <form
      className="filter-bar erp-data-filter-row"
      onSubmit={(event) => {
        event.preventDefault();
        onSearch({ ...applied, q: q.trim() });
      }}
    >
      <div className="field-cell">
        <label className="field-label" htmlFor={typeId}>
          {t.fields.itemType}
        </label>
        <Select
          id={typeId}
          value={applied.type}
          options={[
            { value: ALL_TYPES, label: t.fields.itemTypeAll },
            ...PARENT_TYPES.map((code) => ({ value: code, label: typeNameOf(code) })),
          ]}
          onChange={(value) => {
            onSearch({ ...applied, q: q.trim(), type: value });
          }}
        />
      </div>
      <TextField
        leadingIcon={<Icon name="search" size={18} />}
        containerClassName={FIT_PLACEHOLDER_CLASS}
        label={t.fields.q}
        placeholder={t.fields.qPlaceholder}
        ref={searchRef}
        value={q}
        onChange={(event) => {
          setQ(event.target.value);
        }}
      />
      <div className="field-cell field-cell-unlabeled">
        <Checkbox
          checked={applied.hasBom}
          onChange={(event) => {
            onSearch({ ...applied, q: q.trim(), hasBom: event.target.checked });
          }}
        >
          {t.fields.hasBom}
        </Checkbox>
      </div>
      <ErpFilterActions onReset={reset} showReset={isChanged} />
    </form>
  );
};

interface BomTreePaneProps {
  root: BomTreeRoot;
  uomNameOf: NameOf;
}

const BomTreePane = ({ root, uomNameOf }: BomTreePaneProps) => {
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const rows = useBomTree(root, collapsed, ERP_BOM_TREE);
  const itemOf = useItemSummaries(rows.map((row) => row.itemId));
  const queryClient = useQueryClient();
  const retryFailed = (): void => {
    void queryClient.refetchQueries({
      queryKey: erpBomKeys.all,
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

  const columns: Column<BomTreeRow>[] = [
    {
      key: 'item',
      header: t.tree.item,
      width: '400px',
      render: (row) => {
        const item = itemOf(row.itemId);
        return (
          <BomTreeCell
            row={row}
            code={item.code}
            name={item.name}
            labels={t.tree}
            onToggle={toggle}
            onRetry={retryFailed}
          />
        );
      },
    },
    itemSpecColumn((row) => ({ itemId: row.itemId })),
    {
      key: 'requiredQty',
      header: t.componentTable.requiredQty,
      width: '160px',
      align: 'center',
      render: (row) =>
        row.component === null
          ? t.values.empty
          : formatQty(row.component.requiredQty, uomNameOf(row.component.uomId)),
    },
    {
      key: 'scrapRate',
      header: t.componentTable.scrapRate,
      width: '120px',
      align: 'center',
      render: (row) =>
        row.component === null ? t.values.empty : formatRate(row.component.scrapRate),
    },
    {
      key: 'isMandatory',
      header: t.componentTable.isMandatory,
      align: 'center',
      width: '120px',
      render: (row) =>
        row.component === null ? (
          t.values.empty
        ) : (
          <MandatoryChip value={row.component.isMandatory} />
        ),
    },
  ];

  return (
    <ListTable
      label={t.panes.components}
      className="bom-tree-table"
      storageKey="omf-mes:erp-bom:columns:tree:v2"
      scrollX={false}
      columns={columns}
      rows={rows}
      getRowId={(row) => row.key}
    />
  );
};

interface ParentFactsProps {
  item: ItemSummary;
  bom: Bom | null;
}

const ParentFacts = ({ item, bom }: ParentFactsProps) => {
  const typeNameOf = useItemTypeNames();
  const uomNameOf = useUomNames();
  const detail = item.item;
  const itemFacts = [
    { key: 'name', label: t.parent.itemName, value: detail?.itemName ?? t.values.empty },
    {
      key: 'code',
      label: t.parent.itemCode,
      value: <span className="bom-tree-code">{item.code ?? item.name}</span>,
    },
    {
      key: 'type',
      label: t.parent.itemType,
      value: detail === null ? t.values.empty : typeNameOf(detail.itemTypeCode),
    },
    {
      key: 'spec',
      label: t.parent.spec,
      value: orEmptyText(detail?.erpSpec),
    },
    {
      key: 'uom',
      label: t.parent.baseUom,
      value: detail === null ? t.values.empty : uomNameOf(detail.baseUomId),
    },
  ];
  const bomFacts =
    bom === null
      ? []
      : [
          { key: 'bom', label: t.parent.bomCode, value: bom.bomCode },
          { key: 'rev', label: t.parent.bomVersion, value: String(bom.bomVersion) },
          {
            key: 'status',
            label: t.parent.status,
            value: <UsageChip isActive={IN_USE_STATUSES.has(bom.statusCode)} />,
          },
          {
            key: 'effective',
            label: t.parent.effective,
            value: t.parent.effectiveRange(
              bom.effectiveFrom,
              bom.effectiveTo ?? t.values.unspecified,
            ),
          },
          {
            key: 'baseQty',
            label: t.parent.baseQty,
            value: formatQty(bom.baseQty, uomNameOf(bom.baseUomId)),
          },
        ];

  return <ErpDetailGrid title={t.parent.label} fields={[...itemFacts, ...bomFacts]} />;
};

const IN_USE_STATUSES: ReadonlySet<string> = new Set(['CONFIRMED', 'ACTIVE']);

const orEmptyText = (value: string | null | undefined): string =>
  value === null || value === undefined || value === '' ? t.values.empty : value;

const EMPTY_BOMS: Bom[] = [];

type ParentRow = ItemDetail;

export const ErpBomScreen = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = readFilters(searchParams);
  const page = readId(searchParams.get('page')) ?? 1;
  const size = readSize(searchParams);
  const parentItemId = readId(searchParams.get('item'));

  const parents = useParentItems({
    ...(filters.type === ALL_TYPES ? {} : { itemTypeCode: filters.type }),
    ...(filters.hasBom ? { hasBom: true } : {}),
    ...(filters.q === '' ? {} : { q: filters.q }),
    ...(page > 1 ? { page } : {}),
    size: size ?? PARENT_PAGE_SIZE,
  });
  const parentRows = parents.data?.items ?? [];
  const meta = parents.data?.page ?? { page, size: size ?? PARENT_PAGE_SIZE, total: 0 };
  const isBeyondLast =
    meta.total > 0 && meta.page > Math.ceil(meta.total / (meta.size > 0 ? meta.size : 1));

  const list = useBomList(parentItemId === null ? null : { parentItemId });
  const uomNameOf = useUomNames();
  const typeNameOf = useItemTypeNames();
  const parentOf = useItemSummaries(parentItemId === null ? [] : [parentItemId]);
  const bom = pickBom(list.data ?? EMPTY_BOMS) ?? null;

  const parentColumns: Column<ParentRow>[] = [
    {
      key: 'itemCode',
      header: t.parent.itemCode,
      width: '152px',
      render: (row) => <span className="bom-tree-code bom-code-cell">{row.itemCode}</span>,
    },
    {
      key: 'itemName',
      header: t.parent.itemName,
      width: '200px',
      render: (row) => oneLine(row.itemName),
    },
    {
      key: 'itemTypeCode',
      header: t.parent.itemType,
      align: 'center',
      width: '96px',
      render: (row) => typeNameOf(row.itemTypeCode),
    },
    {
      key: 'erpSpec',
      header: t.parent.spec,
      width: '160px',
      render: (row) => oneLine(orEmptyText(row.erpSpec)),
    },
    {
      key: 'baseUomId',
      header: t.parent.baseUom,
      width: '96px',
      align: 'center',
      render: (row) => uomNameOf(row.baseUomId),
    },
  ];

  const listContent = (): ReactNode => {
    if (parents.isError) {
      return <LoadErrorBanner error={parents.error} onRetry={() => void parents.refetch()} />;
    }
    if (parents.isPending) {
      return (
        <div role="status" aria-label={t.loading.parents}>
          <SkeletonText lines={4} />
        </div>
      );
    }
    return (
      <>
        <ListTable
          label={t.panes.parents}
          storageKey="omf-mes:erp-bom:columns:parents"
          columns={parentColumns}
          scrollX
          fitContent
          rows={parentRows}
          getRowId={(row) => String(row.itemId)}
          pick={{
            columnKey: 'itemCode',
            currentId: parentItemId === null ? null : String(parentItemId),
            onPick: (row) => {
              setSearchParams(toSearchParams(filters, page, row.itemId, size));
            },
            onUnpick: () => {
              setSearchParams(toSearchParams(filters, page, null, size));
            },
          }}
          empty={
            <EmptyState
              size="sm"
              live
              title={isBeyondLast ? t.empty.parentsBeyondLast : t.empty.noParentsTitle}
            />
          }
        />
        <PageNav
          meta={meta}
          buttonSize="md"
          onChangePage={(next) => {
            setSearchParams(toSearchParams(filters, next, parentItemId, size));
          }}
          onChangeSize={(next) => {
            setSearchParams(toSearchParams(filters, 1, parentItemId, next));
          }}
        />
      </>
    );
  };

  const treeContent = (): ReactNode => {
    if (list.isError) {
      return <LoadErrorBanner error={list.error} onRetry={() => void list.refetch()} />;
    }
    if (list.isPending) {
      return (
        <div role="status" aria-label={t.loading.boms}>
          <SkeletonText lines={3} />
        </div>
      );
    }
    if (bom === null) return <EmptyState size="sm" live title={t.empty.noBomTitle} />;

    return (
      <BomTreePane
        key={bom.bomId}
        root={{ itemId: bom.parentItemId, bomId: bom.bomId }}
        uomNameOf={uomNameOf}
      />
    );
  };

  const detailContent = (): ReactNode => {
    if (parentItemId === null) {
      return (
        <ErpPickEmpty
          icon="account_tree"
          title={t.empty.noParentTitle}
          description={t.empty.noParentDescription}
        />
      );
    }
    return (
      <div className="erp-data-detail">
        <ParentFacts item={parentOf(parentItemId)} bom={bom} />
        <section className="erp-data-sub" aria-label={t.panes.components}>
          <div className="erp-data-sub-head">
            <h2 className="pane-title">{t.panes.components}</h2>
          </div>
          {treeContent()}
        </section>
      </div>
    );
  };

  return (
    <ListDetailWorkspace
      storageKey="omf-mes:erp-bom"
      orientationKey={ERP_DATA_ORIENTATION_KEY}
      filter={{
        label: t.panes.filter,
        content: (
          <FilterBar
            applied={filters}
            onSearch={(next) => {
              setSearchParams(toSearchParams(next, 1, null, size));
            }}
            onReset={() => {
              setSearchParams(toSearchParams(DEFAULT_FILTERS, 1, null, size));
            }}
          />
        ),
      }}
      list={{
        label: t.panes.parents,
        title: t.panes.parents,
        count: parents.data?.page.total,
        content: listContent(),
      }}
      detail={{ label: t.parent.label, content: detailContent() }}
    />
  );
};
