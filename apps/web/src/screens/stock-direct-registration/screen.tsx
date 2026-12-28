import {
  AlertBanner,
  Breadcrumb,
  Button,
  Chip,
  EmptyState,
  Icon,
  SkeletonText,
  TextField,
  useToast,
  type ChipStatus,
  type Column,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';

import { CutHint } from '../../patterns/cut-hint';
import { hasChangedFilters } from '../../patterns/filter-more';
import {
  FIT_PLACEHOLDER_CLASS,
  useFitPlaceholderWidth,
} from '../../patterns/fit-placeholder-width';
import { HubActions, useHubActionsTarget } from '../../patterns/hub-actions';
import { ItemSelect } from '../../patterns/item-select';
import { itemSpecColumn } from '../../patterns/item-spec';
import { ListTable } from '../../patterns/list-table';
import { locationOptionLabel } from '../../patterns/location-label';
import { useMasterDataPlant } from '../../patterns/master-data-plant';
import { usePlantsAndOaCodes } from '../../patterns/oa-access';
import { formatQty } from '../../patterns/package-qty';
import { PageNav, PAGE_SIZES, type PageSize } from '../../patterns/page-nav';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { ListAddButton, useFitToViewport } from '../../patterns/po-board';
import { ScreenHeader } from '../../patterns/screen-header';
import { Select } from '../../patterns/select';
import { STOCK_SCOPE_ITEM_TYPES, type StockScope } from '../../patterns/stock-scope';
import { BatchDialog } from './batch-dialog';
import { BatchEntry } from './batch-entry';
import { DetailDialog } from './detail-dialog';
import { LinkButton } from './link-button';
import { LinkDialog } from './link-dialog';
import { useLookups, usePlaceOptions, useRegistrations, type ListQuery } from './queries';
import { RegisterDialog, type DialogMode } from './register-dialog';
import {
  LOT_TYPES,
  isLotType,
  linkKindOf,
  lotNoText,
  rowStatusOf,
  STATUS_TONE,
  type LinkKind,
  type Registration,
  type RowStatus,
} from './types';
import './screen.css';

const t = messages.stockDirectRegistration;
const DEFAULT_SIZE: PageSize = 100;

const ROW_STATUSES: readonly RowStatus[] = ['PENDING', 'REJECTED', 'POSTED'];
const isRowStatus = (value: string | null): value is RowStatus =>
  ROW_STATUSES.includes(value as RowStatus);

interface TextFilters {
  type: string;
  lot: string;
  item: string;
  place: string;
  no: string;
}
const EMPTY_FILTERS: TextFilters = { type: '', lot: '', item: '', place: '', no: '' };
const FILTER_KEYS = ['type', 'lot', 'item', 'place', 'no'] as const;

const placeQuery = (value: string): { warehouseId: number } | { locationId: number } | null => {
  const match = /^([wl]):(\d+)$/.exec(value);
  if (match === null) return null;
  const id = Number(match[2]);
  return match[1] === 'w' ? { warehouseId: id } : { locationId: id };
};

const FilterText = ({
  label,
  placeholder,
  value,
  onChange,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}) => {
  const ref = useFitPlaceholderWidth(placeholder);
  return (
    <TextField
      ref={ref}
      containerClassName={FIT_PLACEHOLDER_CLASS}
      leadingIcon={<Icon name="search" size={18} />}
      label={label}
      placeholder={placeholder}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  );
};

const positiveInteger = (value: string | null): number | null => {
  if (value === null || !/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return parsed > 0 ? parsed : null;
};

export const oneLine = (text: string) => (
  <CutHint className="cut-hint-text" text={text}>
    {text}
  </CutHint>
);

export const placeOf = (row: Registration): string => {
  if (row.lotTypeCode === 'WIP') return row.targetProcessName ?? '—';
  const location =
    row.locationCode === null || row.locationCode === undefined
      ? null
      : locationOptionLabel({ locationCode: row.locationCode, aliasName: row.locationAliasName });
  const parts = [row.warehouseName, location].filter(
    (part): part is string => part !== null && part !== undefined && part !== '',
  );
  return parts.length === 0 ? '—' : parts.join(' / ');
};

export const StockDirectRegistrationScreen = ({ scope }: { scope: StockScope }) => {
  const scopeItemTypes = STOCK_SCOPE_ITEM_TYPES[scope];
  const [searchParams, setSearchParams] = useSearchParams();
  const page = positiveInteger(searchParams.get('page')) ?? 1;
  const size =
    PAGE_SIZES.find((value) => String(value) === searchParams.get('size')) ?? DEFAULT_SIZE;
  const typeParam = searchParams.get('type');
  const lotTypeCode = isLotType(typeParam) ? typeParam : null;
  const statusParam = searchParams.get('status');
  const statusCode = isRowStatus(statusParam) ? statusParam : null;
  const ascending = searchParams.get('sort') === 'asc';
  const itemParam = positiveInteger(searchParams.get('item'));
  const placeParam = searchParams.get('place') ?? '';
  const place = placeQuery(placeParam);
  const applied: TextFilters = {
    type: lotTypeCode ?? '',
    lot: searchParams.get('lot') ?? '',
    item: itemParam === null ? '' : String(itemParam),
    place: place === null ? '' : placeParam,
    no: searchParams.get('no') ?? '',
  };
  const [draft, setDraft] = useState<TextFilters>(applied);
  const appliedKey = JSON.stringify(applied);
  useEffect(() => {
    setDraft(JSON.parse(appliedKey) as TextFilters);
  }, [appliedKey]);
  const filterId = useId();
  const itemFilterId = useId();
  const placeFilterId = useId();
  const hubActionsTarget = useHubActionsTarget();
  const [entering, setEntering] = useState(false);
  const { splitRef, aboveRef } = useFitToViewport(entering ? 'entry' : 'history');

  const masterPlant = useMasterDataPlant();
  const plantId = positiveInteger(masterPlant.plantId);
  const plantsLookup = usePlantsAndOaCodes();
  const plantName =
    plantsLookup.data?.plants.find((plant) => plant.plantId === plantId)?.plantName ?? '—';

  const query = useMemo<ListQuery>(
    () => ({
      ...(plantId === null ? {} : { plantId }),
      itemTypeCode: [...scopeItemTypes],
      ...(lotTypeCode === null ? {} : { lotTypeCode }),
      ...(statusCode === null ? {} : { statusCode }),
      ...(applied.no === '' ? {} : { registrationNo: applied.no }),
      ...(itemParam === null ? {} : { itemId: itemParam }),
      ...(place ?? {}),
      ...(applied.lot === '' ? {} : { lotNo: applied.lot }),
      ...(ascending ? { sort: 'createdAt,asc' as const } : {}),
      ...(page === 1 ? {} : { page }),
      size,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- appliedKey 가 applied 의 값 전부다
    [appliedKey, ascending, lotTypeCode, page, plantId, scopeItemTypes, size, statusCode],
  );
  const list = useRegistrations(query, !masterPlant.isChecking);
  const lookups = useLookups(plantId);
  const placeOptions = usePlaceOptions(lookups.data?.warehouses);
  const toast = useToast();

  const [dialog, setDialog] = useState<DialogMode | null>(null);
  const [viewing, setViewing] = useState<Registration | null>(null);
  const [linking, setLinking] = useState<{ row: Registration; kind: LinkKind } | null>(null);
  const [batchViewing, setBatchViewing] = useState<number | null>(null);
  const reasonNameOf = (code: string): string => lookups.data?.reasonNames.get(code) ?? code;
  const batchIdOf = (row: Registration): number | null =>
    row.stockDirectRegistrationBatchId ?? null;
  const openRow = (row: Registration): void => {
    const batchId = batchIdOf(row);
    if (batchId !== null && rowStatusOf(row) === 'PENDING') setBatchViewing(batchId);
    else setViewing(row);
  };

  const setFilters = (
    next: {
      text?: TextFilters;
      status?: RowStatus | null;
      ascending?: boolean;
      page?: number;
      size?: number;
    } = {},
  ): void => {
    const params = new URLSearchParams();
    const text = next.text ?? applied;
    const nextStatus = next.status === undefined ? statusCode : next.status;
    const nextAscending = next.ascending ?? ascending;
    const nextPage = next.page ?? 1;
    const nextSize = next.size ?? size;
    for (const key of FILTER_KEYS) {
      const value = text[key].trim();
      if (value !== '') params.set(key, value);
    }
    if (nextStatus !== null) params.set('status', nextStatus);
    if (nextAscending) params.set('sort', 'asc');
    if (nextPage > 1) params.set('page', String(nextPage));
    if (nextSize !== DEFAULT_SIZE) params.set('size', String(nextSize));
    setSearchParams(params);
  };
  const isChanged = hasChangedFilters(EMPTY_FILTERS, draft, applied);
  const reset = (): void => {
    setDraft(EMPTY_FILTERS);
    setFilters({ text: EMPTY_FILTERS });
  };

  const linkButton = (row: Registration) => {
    const kind = linkKindOf(row);
    if (kind === null) return null;
    return (
      <LinkButton
        size="sm"
        variant="text"
        row={row}
        kind={kind}
        onClick={() => setLinking({ row, kind })}
      />
    );
  };

  const columns: Column<Registration>[] = [
    { key: 'registrationNo', header: t.columns.registrationNo, width: '150px', align: 'center' },
    {
      key: 'batchNo',
      header: t.batch.batchColumn,
      width: '150px',
      align: 'center',
      render: (row) => {
        const batchId = batchIdOf(row);
        const batchNo = row.batchNo ?? null;
        return batchId === null || batchNo === null ? (
          '—'
        ) : (
          <button type="button" className="row-pick" onClick={() => setBatchViewing(batchId)}>
            {batchNo}
          </button>
        );
      },
    },
    {
      key: 'lotType',
      header: t.columns.lotType,
      width: '110px',
      align: 'center',
      render: (row) => (isLotType(row.lotTypeCode) ? t.lotTypes[row.lotTypeCode] : row.lotTypeCode),
    },
    { key: 'itemCode', header: t.columns.itemCode, width: '130px' },
    {
      key: 'itemName',
      header: t.columns.itemName,
      width: '180px',
      render: (row) => oneLine(row.itemName),
    },
    itemSpecColumn((row) => ({ itemCode: row.itemCode })),
    {
      key: 'quantity',
      header: t.columns.quantity,
      width: '90px',
      align: 'center',
      render: (row) => formatQty(row.quantity),
    },
    { key: 'uomCode', header: t.columns.uom, width: '70px', align: 'center' },
    {
      key: 'place',
      header: t.columns.place,
      width: '180px',
      align: 'center',
      render: (row) => oneLine(placeOf(row)),
    },
    {
      key: 'reason',
      header: t.columns.reason,
      width: '130px',
      render: (row) => oneLine(reasonNameOf(row.reasonCode)),
    },
    {
      key: 'status',
      header: t.columns.status,
      width: '110px',
      align: 'center',
      render: (row) => {
        const status = rowStatusOf(row);
        return status === null ? (
          '—'
        ) : (
          <Chip variant="status" size="sm" status={STATUS_TONE[status]}>
            {t.status[status]}
          </Chip>
        );
      },
    },
    {
      key: 'actions',
      header: t.columns.actions,
      width: '220px',
      align: 'center',
      render: (row) => (
        <div className="stock-direct-registration-row-actions">
          <Button size="sm" variant="text" onClick={() => openRow(row)}>
            {row.canDecide ? t.actions.decide : t.actions.view}
          </Button>
          {rowStatusOf(row) === 'REJECTED' && batchIdOf(row) === null && (
            <Button size="sm" variant="text" onClick={() => setDialog({ kind: 'edit', row })}>
              {t.actions.resubmit}
            </Button>
          )}
          {linkButton(row)}
        </div>
      ),
    },
    {
      key: 'lotNo',
      header: t.columns.lotNo,
      width: '170px',
      align: 'center',
      render: (row) => lotNoText(row) ?? '—',
    },
    {
      key: 'createdBy',
      header: t.columns.createdBy,
      width: '100px',
      align: 'center',
      render: (row) => row.createdByName ?? '—',
    },
    {
      key: 'createdAt',
      align: 'center',
      header: t.columns.createdAt,
      width: '140px',
      sortable: true,
      render: (row) => formatPlantDateTime(row.createdAt) ?? row.createdAt,
    },
  ];

  const rows = list.data?.items ?? [];
  const meta = list.data?.page ?? { page, size, total: 0 };
  const empty = <EmptyState size="sm" title={t.empty.title} description={t.empty.description} />;

  const counts = list.data?.statusCounts;
  const chipLabel = (label: string, count: number | undefined): string =>
    count === undefined ? label : t.filters.statusChip(label, count);
  const textField = (key: 'no' | 'lot', label: string, placeholder: string) => (
    <FilterText
      label={label}
      placeholder={placeholder}
      value={draft[key]}
      onChange={(value) => {
        setDraft((prev) => ({ ...prev, [key]: value }));
      }}
    />
  );

  const statusChips = (
    <div className="inspection-hub-counts" role="group" aria-label={t.filters.statusLabel}>
      {ROW_STATUSES.map((code) => {
        const isActive = statusCode === code;
        const count = counts?.[code];
        if (count === 0 && !isActive) return null;
        return (
          <Chip
            key={code}
            variant="filter"
            size="sm"
            selected={isActive}
            aria-pressed={isActive}
            onSelectedChange={() => setFilters({ status: isActive ? null : code })}
          >
            {chipLabel(t.status[code], count)}
          </Chip>
        );
      })}
    </div>
  );

  return (
    <>
      {hubActionsTarget !== null && !entering && (
        <HubActions target={hubActionsTarget}>{statusChips}</HubActions>
      )}
      <ScreenHeader
        title={t.title}
        breadcrumb={
          <Breadcrumb
            items={[{ label: t.breadcrumbRoot }, { label: t.title }]}
            aria-label={messages.common.shell.breadcrumb}
          />
        }
      />
      {entering ? (
        <div className="list-detail-workspace">
          <div ref={splitRef} className="po-board-split list-detail-split erp-data-list-only-split">
            <BatchEntry
              key={`${scope}:${String(plantId)}`}
              scope={scope}
              scopeItemTypes={scopeItemTypes}
              plantId={plantId}
              lookups={lookups.data}
              onBack={() => setEntering(false)}
              onSubmitted={() => {
                toast.show({ variant: 'success', description: t.toast.created });
                setEntering(false);
              }}
            />
          </div>
        </div>
      ) : (
        <div className="list-detail-workspace">
          <section
            ref={aboveRef}
            className="pane po-board-filter list-detail-filter"
            aria-label={t.panes.filter}
          >
            <form
              className="filter-bar erp-data-filter-row stock-direct-registration-filter"
              onSubmit={(event) => {
                event.preventDefault();
                setFilters({ text: draft });
              }}
            >
              <div className="field-cell sdr-filter-type">
                <label className="field-label" htmlFor={filterId}>
                  {t.filters.lotType}
                </label>
                <Select
                  id={filterId}
                  value={draft.type}
                  options={[
                    { value: '', label: t.filters.allLotTypes },
                    ...LOT_TYPES.map((code) => ({ value: code, label: t.lotTypes[code] })),
                  ]}
                  onChange={(value) => {
                    setDraft((prev) => ({ ...prev, type: value }));
                  }}
                />
              </div>
              <div className="field-cell sdr-filter-item">
                <label className="field-label" htmlFor={itemFilterId}>
                  {t.filters.item}
                </label>
                <ItemSelect
                  id={itemFilterId}
                  includeInactive
                  itemTypeCodes={scopeItemTypes}
                  plantId={plantId === null ? '' : String(plantId)}
                  leadingOptions={[{ value: '', label: t.filters.allLotTypes }]}
                  value={draft.item}
                  onChange={(value) => {
                    setDraft((prev) => ({ ...prev, item: value }));
                  }}
                />
              </div>
              <div className="field-cell sdr-filter-place">
                <label className="field-label" htmlFor={placeFilterId}>
                  {t.filters.place}
                </label>
                <Select
                  id={placeFilterId}
                  searchable
                  value={draft.place}
                  options={[{ value: '', label: t.filters.placeAll }, ...(placeOptions.data ?? [])]}
                  onChange={(value) => {
                    setDraft((prev) => ({ ...prev, place: value }));
                  }}
                />
              </div>
              {textField('lot', t.filters.lotNo, t.filters.lotNoPlaceholder)}
              {textField('no', t.filters.registrationNo, t.filters.registrationNoPlaceholder)}
              <div className="filter-actions field-cell-unlabeled filter-actions-end">
                <Button type="submit">{messages.common.search}</Button>
                {isChanged && (
                  <Button variant="outlined" onClick={reset}>
                    {messages.common.reset}
                  </Button>
                )}
              </div>
            </form>
          </section>
          <div ref={splitRef} className="po-board-split list-detail-split erp-data-list-only-split">
            <section className="pane list-detail-list" aria-label={t.panes.list}>
              <div className="po-board-list-head">
                <h2 className="pane-title">{t.panes.list}</h2>
                {list.data !== undefined && (
                  <span className="po-board-list-count">
                    {messages.common.paneList.count(list.data.page.total)}
                  </span>
                )}
                {hubActionsTarget === null && statusChips}
                <div className="po-board-list-action">
                  <Button
                    size="sm"
                    variant="outlined"
                    onClick={() => setDialog({ kind: 'create', lotTypeCode: 'WIP' })}
                  >
                    {t.batch.wipSingle}
                  </Button>
                  <ListAddButton label={t.batch.addTarget} onClick={() => setEntering(true)} />
                </div>
              </div>
              {list.isError ? (
                <AlertBanner variant="error">{t.loadError}</AlertBanner>
              ) : list.isPending ? (
                <div role="status" aria-label={t.panes.list}>
                  <SkeletonText lines={4} />
                </div>
              ) : (
                <>
                  <ListTable
                    label={t.panes.list}
                    storageKey="omf-mes:stock-direct-registration:columns:v2"
                    fitContent
                    columns={columns}
                    rows={rows}
                    getRowId={(row) => String(row.stockDirectRegistrationId)}
                    empty={empty}
                    sort={{ key: 'createdAt', direction: ascending ? 'ascending' : 'descending' }}
                    onSortChange={() => {
                      setFilters({ ascending: !ascending });
                    }}
                  />
                  <PageNav
                    buttonSize="md"
                    meta={meta}
                    onChangePage={(nextPage) => setFilters({ page: nextPage })}
                    onChangeSize={(nextSize) => setFilters({ size: nextSize })}
                  />
                </>
              )}
            </section>
          </div>
        </div>
      )}

      {batchViewing !== null && (
        <BatchDialog
          batchId={batchViewing}
          reasonNameOf={reasonNameOf}
          placeOf={placeOf}
          onClose={() => setBatchViewing(null)}
          onDecided={(decision) => {
            setBatchViewing(null);
            toast.show({
              variant: 'success',
              description: decision === 'approve' ? t.toast.approved : t.toast.rejected,
            });
          }}
        />
      )}

      {dialog !== null && (
        <RegisterDialog
          mode={dialog}
          scopeItemTypes={scopeItemTypes}
          plantId={dialog.kind === 'edit' ? dialog.row.plantId : plantId}
          plantName={
            dialog.kind === 'edit'
              ? (plantsLookup.data?.plants.find((plant) => plant.plantId === dialog.row.plantId)
                  ?.plantName ?? '—')
              : plantName
          }
          onClose={() => setDialog(null)}
          onDone={() => {
            toast.show({
              variant: 'success',
              description: dialog.kind === 'create' ? t.toast.created : t.toast.resubmitted,
            });
            setDialog(null);
          }}
        />
      )}

      {viewing !== null && (
        <DetailDialog
          row={viewing}
          place={placeOf(viewing)}
          reasonName={reasonNameOf(viewing.reasonCode)}
          onClose={() => setViewing(null)}
          onLink={(kind) => {
            setLinking({ row: viewing, kind });
            setViewing(null);
          }}
          onDecided={(decision) => {
            setViewing(null);
            toast.show({
              variant: 'success',
              description: decision === 'approve' ? t.toast.approved : t.toast.rejected,
            });
          }}
        />
      )}

      {linking !== null && (
        <LinkDialog
          row={linking.row}
          kind={linking.kind}
          onClose={() => setLinking(null)}
          onDone={() => {
            toast.show({
              variant: 'success',
              description:
                linking.kind === 'purchaseOrder'
                  ? t.toast.linkedPurchaseOrder
                  : t.toast.linkedProductionOrder,
            });
            setLinking(null);
          }}
        />
      )}
    </>
  );
};
