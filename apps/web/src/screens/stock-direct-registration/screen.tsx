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

import { hasChangedFilters } from '../../patterns/filter-more';
import {
  FIT_PLACEHOLDER_CLASS,
  useFitPlaceholderWidth,
} from '../../patterns/fit-placeholder-width';
import { HubActions, useHubActionsTarget } from '../../patterns/hub-actions';
import { ItemSelect } from '../../patterns/item-select';
import { useMasterDataPlant } from '../../patterns/master-data-plant';
import { usePlantsAndOaCodes } from '../../patterns/oa-access';
import { formatQty } from '../../patterns/package-qty';
import { PageNav, PAGE_SIZES, type PageSize } from '../../patterns/page-nav';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { useFitToViewport } from '../../patterns/po-board';
import { ScreenHeader } from '../../patterns/screen-header';
import { Select } from '../../patterns/select';
import { ErpListTable } from '../erp-item/erp-data-parts';
import { DetailDialog } from './detail-dialog';
import { LinkButton } from './link-button';
import { LinkDialog } from './link-dialog';
import { useLookups, usePlaceOptions, useRegistrations, type ListQuery } from './queries';
import { RegisterDialog, type DialogMode } from './register-dialog';
import {
  LOT_TYPES,
  isLotType,
  linkKindOf,
  rowStatusOf,
  STATUS_TONE,
  type LinkKind,
  type Registration,
  type RowStatus,
} from './types';
import './screen.css';

const t = messages.stockDirectRegistration;
const DEFAULT_SIZE: PageSize = 50;

const ROW_STATUSES: readonly RowStatus[] = ['PENDING', 'REJECTED', 'POSTED'];
const isRowStatus = (value: string | null): value is RowStatus =>
  ROW_STATUSES.includes(value as RowStatus);

/**
 * 조회 상자 조건 — 주소에 그대로 싣는다. `item` 은 품목 id, `place` 는 `w:<창고 id>` · `l:<위치 id>`(선택칸 값).
 * 칸 차례는 종류 → LOT 번호 → 품목 → 창고/위치 → 등록 번호(사용자 지시 2026-12-02).
 */
interface TextFilters {
  type: string;
  lot: string;
  item: string;
  place: string;
  no: string;
}
const EMPTY_FILTERS: TextFilters = { type: '', lot: '', item: '', place: '', no: '' };
const FILTER_KEYS = ['type', 'lot', 'item', 'place', 'no'] as const;

/** 「창고/위치」 칸 값 → 서버 조건. */
const placeQuery = (value: string): { warehouseId: number } | { locationId: number } | null => {
  const match = /^([wl]):(\d+)$/.exec(value);
  if (match === null) return null;
  const id = Number(match[2]);
  return match[1] === 'w' ? { warehouseId: id } : { locationId: id };
};

/** 조회 상자 글자 칸 — 칸 폭을 흐린 안내 문구 길이에 맞춘다(잘리지 않게). */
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

/** 창고/위치 또는 반제품의 투입할 공정. */
export const placeOf = (row: Registration): string => {
  if (row.lotTypeCode === 'WIP') return row.targetProcessName ?? '—';
  const parts = [row.warehouseName, row.locationCode].filter(
    (part): part is string => part !== null && part !== undefined && part !== '',
  );
  return parts.length === 0 ? '—' : parts.join(' / ');
};

/**
 * `embedded` — 현황 관리의 [재고 직접 등록] 팝업 안(omf-all-around#400). 조회 조건 · 쪽 · 정렬을 주소 대신 화면 안에 두고
 * (현황 관리 주소의 `item` · `lot` 등과 겹치지 않게), 화면 제목 · 탭 줄 칩 자리를 쓰지 않는다.
 */
export const StockDirectRegistrationScreen = ({ embedded = false }: { embedded?: boolean }) => {
  const [urlParams, setUrlParams] = useSearchParams();
  const [localParams, setLocalParams] = useState(() => new URLSearchParams());
  const searchParams = embedded ? localParams : urlParams;
  const setSearchParams = (params: URLSearchParams): void => {
    if (embedded) setLocalParams(params);
    else setUrlParams(params);
  };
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
  /* 뒤로가기 등으로 주소가 바뀌면 입력칸도 따라간다. */
  useEffect(() => {
    setDraft(JSON.parse(appliedKey) as TextFilters);
  }, [appliedKey]);
  const filterId = useId();
  const itemFilterId = useId();
  const placeFilterId = useId();
  const hubTarget = useHubActionsTarget();
  const hubActionsTarget = embedded ? null : hubTarget;
  const { splitRef, aboveRef } = useFitToViewport();

  const masterPlant = useMasterDataPlant();
  const plantId = positiveInteger(masterPlant.plantId);
  const plantsLookup = usePlantsAndOaCodes();
  const plantName =
    plantsLookup.data?.plants.find((plant) => plant.plantId === plantId)?.plantName ?? '—';

  const query = useMemo<ListQuery>(
    () => ({
      ...(plantId === null ? {} : { plantId }),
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
    [appliedKey, ascending, lotTypeCode, page, plantId, size, statusCode],
  );
  const list = useRegistrations(query, !masterPlant.isChecking);
  const lookups = useLookups(plantId);
  const placeOptions = usePlaceOptions(lookups.data?.warehouses);
  const toast = useToast();

  const [dialog, setDialog] = useState<DialogMode | null>(null);
  const [viewing, setViewing] = useState<Registration | null>(null);
  const [linking, setLinking] = useState<{ row: Registration; kind: LinkKind } | null>(null);

  /** 주소를 새로 쓴다 — 조건이 바뀌면 1쪽부터. 정렬 · 상태 · 쪽 크기는 따로 주지 않으면 지금 값을 남긴다. */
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

  /** 반영된 자재 · 생산 등록을 아직 잇지 않았으면 [발주 연결] · [작업지시 연결](omf-all-around#383). 반제품은 없다. */
  const linkButton = (row: Registration) => {
    const kind = linkKindOf(row);
    if (kind === null) return null;
    return <LinkButton size="sm" row={row} kind={kind} onClick={() => setLinking({ row, kind })} />;
  };

  const columns: Column<Registration>[] = [
    { key: 'registrationNo', header: t.columns.registrationNo, width: '150px' },
    {
      key: 'lotType',
      header: t.columns.lotType,
      width: '110px',
      align: 'center',
      render: (row) => (isLotType(row.lotTypeCode) ? t.lotTypes[row.lotTypeCode] : row.lotTypeCode),
    },
    { key: 'itemCode', header: t.columns.itemCode, width: '130px' },
    { key: 'itemName', header: t.columns.itemName, width: '180px' },
    {
      key: 'quantity',
      header: t.columns.quantity,
      width: '90px',
      align: 'center',
      render: (row) => formatQty(row.quantity),
    },
    { key: 'uomCode', header: t.columns.uom, width: '70px', align: 'center' },
    { key: 'place', header: t.columns.place, width: '180px', render: placeOf },
    {
      key: 'reason',
      header: t.columns.reason,
      width: '130px',
      render: (row) => lookups.data?.reasonNames.get(row.reasonCode) ?? row.reasonCode,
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
    /* 처리는 상태 바로 뒤 — 표가 넓어 가로로 밀려도 상태와 [보기] · [결재]가 한눈에 보이게(사용자 지시 2026-12-02). */
    {
      key: 'actions',
      header: t.columns.actions,
      /* [정보 조회] + [작업지시 연결] 이 한 줄에 들어가는 폭(omf-all-around#383). */
      width: '220px',
      align: 'center',
      render: (row) => (
        <div className="stock-direct-registration-row-actions">
          {/* 지금 차례 결재자에게만 [결재] — 그 밖에는 정보만 보는 [정보 조회]. 같은 창이 열린다(사용자 결정 2026-12-02). */}
          {row.canDecide ? (
            <Button size="sm" onClick={() => setViewing(row)}>
              {t.actions.decide}
            </Button>
          ) : (
            <Button size="sm" variant="outlined" onClick={() => setViewing(row)}>
              {t.actions.view}
            </Button>
          )}
          {rowStatusOf(row) === 'REJECTED' && (
            <Button size="sm" onClick={() => setDialog({ kind: 'edit', row })}>
              {t.actions.resubmit}
            </Button>
          )}
          {linkButton(row)}
        </div>
      ),
    },
    { key: 'lotNo', header: t.columns.lotNo, width: '170px', render: (row) => row.lotNo ?? '—' },
    {
      key: 'createdBy',
      header: t.columns.createdBy,
      width: '100px',
      render: (row) => row.createdByName ?? '—',
    },
    {
      key: 'createdAt',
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

  /*
   * 탭 줄 오른쪽 상태 칩 — 다른 탭 줄 칩(검사 조회 판정 칩 · #185)과 같은 작은 거르기 칩(사용자 지시 2026-12-02).
   * 누르면 그 상태만, 다시 누르면 전체. 건수는 상태 조건만 뺀 같은 조건이고, 0건 칩은 고른 때가 아니면 세우지 않는다(#358).
   */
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
      {hubActionsTarget !== null && (
        <HubActions target={hubActionsTarget}>{statusChips}</HubActions>
      )}
      {!embedded && (
        <ScreenHeader
          title={t.title}
          breadcrumb={
            <Breadcrumb
              items={[{ label: t.breadcrumbRoot }, { label: t.title }]}
              aria-label={messages.common.shell.breadcrumb}
            />
          }
        />
      )}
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
            {/* 종류 · 품목 · 창고/위치 · LOT 번호 · 등록 번호 순(사용자 지시 2026-12-03). */}
            {textField('lot', t.filters.lotNo, t.filters.lotNoPlaceholder)}
            {textField('no', t.filters.registrationNo, t.filters.registrationNoPlaceholder)}
            {/* 조회 · 초기화 | 직접 등록 — 줄 오른쪽 끝, 만드는 단추는 구분선으로 나눈다(사용자 지시 2026-12-02). */}
            <div className="filter-actions field-cell-unlabeled filter-actions-end">
              <Button type="submit">{messages.common.search}</Button>
              {isChanged && (
                <Button variant="outlined" onClick={reset}>
                  {messages.common.reset}
                </Button>
              )}
              <span className="inspection-standard-filter-divider" aria-hidden />
              <Button
                leadingIcon={<Icon name="add" size={18} />}
                onClick={() => setDialog({ kind: 'create' })}
              >
                {t.actions.register}
              </Button>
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
              {/* 탭 묶음 밖(화면만 그린 시험 등)이면 탭 줄 자리가 없어 목록 머리 오른쪽에 둔다. */}
              {hubActionsTarget === null && statusChips}
            </div>
            {list.isError ? (
              <AlertBanner variant="error">{t.loadError}</AlertBanner>
            ) : list.isPending ? (
              <div role="status" aria-label={t.panes.list}>
                <SkeletonText lines={4} />
              </div>
            ) : (
              <>
                <ErpListTable
                  label={t.panes.list}
                  storageKey="omf-mes:stock-direct-registration:columns:v2"
                  className="erp-data-list-static stock-direct-registration-list"
                  scrollX
                  columns={columns}
                  rows={rows}
                  getRowId={(row) => String(row.stockDirectRegistrationId)}
                  empty={empty}
                  sort={{ key: 'createdAt', direction: ascending ? 'ascending' : 'descending' }}
                  onSortChange={() => {
                    /* 등록 시각만 정렬한다 — 누를 때마다 내림차순(기본) ↔ 오름차순. 정렬 없음 단계는 두지 않는다. */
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

      {dialog !== null && (
        <RegisterDialog
          mode={dialog}
          /* 재상신은 그 등록의 공장으로 — 조회 공장이 「전체」여도 반제품 등록을 고쳐 보낼 수 있다(PR #1857 리뷰). */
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
          reasonName={lookups.data?.reasonNames.get(viewing.reasonCode) ?? viewing.reasonCode}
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
