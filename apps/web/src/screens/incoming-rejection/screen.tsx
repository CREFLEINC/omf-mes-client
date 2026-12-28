import { Button, Chip, EmptyState, Icon, SkeletonText, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';

import { CutHint } from '../../patterns/cut-hint';
import { DatePicker } from '../../patterns/date-picker';
import { itemNameColumn, itemSpecColumn } from '../../patterns/item-spec';
import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import { ListTable } from '../../patterns/list-table';
import { LoadErrorAlert } from '../../patterns/load-error-banner';
import type { ScopedPlant } from '../../patterns/oa-access';
import { formatBaseQty } from '../../patterns/package-qty';
import { PageNav, type PageSize } from '../../patterns/page-nav';
import { readPageSizeParam, toPageSizeSearchParams } from '../../patterns/page-nav/page-size-param';
import { PartnerSelect } from '../../patterns/partner-select';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { Select } from '../../patterns/select';
import { ItemFilterField } from '../iqc-inspection/item-filter-field';
import { useUomLookup, type UomLookup } from '../iqc-inspection/uom-lookup';
import { RejectionDetail } from './detail';
import {
  ORIGIN_CODES,
  STAGE_CODES,
  isDayRange,
  lastMonth,
  readPositive,
  readRejectionFilters,
  toRejectionParams,
  toRejectionQuery,
  type IncomingRejection,
  type RejectionFilters,
} from './filters';
import { STAGE_TONE } from './labels';
import { useIncomingRejections } from './queries';

const t = messages.incomingRejection;
const EMPTY = messages.common.reference.empty;
const PAGE_SIZE = 100;
const PLANT_KEY = 'pl';
const SELECTED_KEY = 'nc';

const cut = (text: string) => (
  <CutHint className="cut-hint-text" text={text}>
    {text}
  </CutHint>
);

const columnsOf = (uoms: UomLookup): Column<IncomingRejection>[] => {
  const qty = (value: number, row: IncomingRejection) =>
    formatBaseQty(value, uoms.codeOf(row.uomId));
  return [
    {
      key: 'stageCode',
      header: t.columns.stage,
      width: '88px',
      align: 'center',
      render: (row) => (
        <Chip variant="status" size="sm" status={STAGE_TONE[row.stageCode]}>
          {t.stage[row.stageCode]}
        </Chip>
      ),
    },
    {
      key: 'openedAt',
      header: t.columns.openedAt,
      align: 'center',
      width: '136px',
      render: (row) => formatPlantDateTime(row.openedAt) ?? EMPTY,
    },
    {
      key: 'nonconformanceNo',
      header: t.columns.nonconformanceNo,
      width: '152px',
      align: 'center',
      render: (row) => cut(row.nonconformanceNo),
    },
    {
      key: 'itemCode',
      header: t.columns.itemCode,
      width: '136px',
      render: (row) => cut(row.itemCode),
    },
    itemNameColumn((row) => ({ itemCode: row.itemCode })),
    {
      key: 'rejectedQty',
      header: t.columns.rejectedQty,
      align: 'center',
      width: '96px',
      render: (row) => qty(row.rejectedQty, row),
    },
    {
      key: 'sentOutQty',
      header: t.columns.sentOutQty,
      align: 'center',
      width: '104px',
      render: (row) => qty(row.sentOutQty, row),
    },
    {
      key: 'replacedQty',
      header: t.columns.replacedQty,
      align: 'center',
      width: '96px',
      render: (row) => qty(row.replacedQty, row),
    },
    {
      key: 'originCode',
      header: t.columns.origin,
      width: '104px',
      align: 'center',
      render: (row) => cut(t.origin[row.originCode]),
    },
    {
      key: 'source',
      header: t.columns.source,
      width: '168px',
      align: 'center',
      render: (row) =>
        cut((row.originCode === 'SUPPLIER' ? row.supplierName : row.fromPlantName) ?? EMPTY),
    },
    itemSpecColumn((row) => ({ itemCode: row.itemCode })),
  ];
};

const FilterBar = ({
  leading,
  plantSelect,
  applied,
  onApply,
}: {
  leading: ReactNode;
  plantSelect: ReactNode;
  applied: RejectionFilters;
  onApply: (filters: RejectionFilters) => void;
}) => {
  const id = useId();
  const [draft, setDraft] = useState(applied);
  const appliedKey = JSON.stringify(applied);
  useEffect(() => {
    setDraft(JSON.parse(appliedKey) as RejectionFilters);
  }, [appliedKey]);
  const patch = (next: Partial<RejectionFilters>): void => {
    setDraft((current) => ({ ...current, ...next }));
  };
  const cleared: RejectionFilters = {
    ...lastMonth(new Date()),
    stageCode: '',
    originCode: '',
    supplierId: '',
    itemId: '',
  };
  const isCleared = JSON.stringify(cleared) === appliedKey && JSON.stringify(draft) === appliedKey;
  const reason = isDayRange(draft)
    ? null
    : draft.from === '' || draft.to === ''
      ? messages.erpOutbound.created.reasons.searchNeedsPeriod
      : messages.erpOutbound.created.reasons.periodReversed;

  return (
    <form
      className="filter-bar filter-bar-fit"
      onSubmit={(event) => {
        event.preventDefault();
        if (reason === null) onApply(draft);
      }}
    >
      {leading}
      {plantSelect}
      <div className="field-cell">
        <label className="field-label" htmlFor={`${id}-from`}>
          {t.filters.from}
        </label>
        <DatePicker
          id={`${id}-from`}
          placeholder={messages.common.selectDate}
          value={draft.from === '' ? null : draft.from}
          onChange={(value) => {
            patch({ from: value ?? '' });
          }}
        />
      </div>
      <div className="field-cell">
        <label className="field-label" htmlFor={`${id}-to`}>
          {t.filters.to}
        </label>
        <DatePicker
          id={`${id}-to`}
          placeholder={messages.common.selectDate}
          value={draft.to === '' ? null : draft.to}
          onChange={(value) => {
            patch({ to: value ?? '' });
          }}
        />
      </div>
      <div className="field-cell">
        <label className="field-label" htmlFor={`${id}-stage`}>
          {t.filters.stage}
        </label>
        <Select
          id={`${id}-stage`}
          value={draft.stageCode}
          options={[
            { value: '', label: t.filters.all },
            ...STAGE_CODES.map((code) => ({ value: code, label: t.stage[code] })),
          ]}
          onChange={(value) => {
            patch({ stageCode: STAGE_CODES.find((code) => code === value) ?? '' });
          }}
        />
      </div>
      <div className="field-cell">
        <label className="field-label" htmlFor={`${id}-origin`}>
          {t.filters.origin}
        </label>
        <Select
          id={`${id}-origin`}
          value={draft.originCode}
          options={[
            { value: '', label: t.filters.all },
            ...ORIGIN_CODES.map((code) => ({ value: code, label: t.origin[code] })),
          ]}
          onChange={(value) => {
            patch({ originCode: ORIGIN_CODES.find((code) => code === value) ?? '' });
          }}
        />
      </div>
      <div className="field-cell search-select-cell">
        <label className="field-label" htmlFor={`${id}-supplier`}>
          {t.filters.supplier}
        </label>
        <PartnerSelect
          id={`${id}-supplier`}
          includeInactive
          roleTypeCode="SUPPLIER"
          leadingOptions={[{ value: '', label: t.filters.all }]}
          placeholder={t.filters.all}
          value={draft.supplierId}
          onChange={(value) => {
            patch({ supplierId: value });
          }}
        />
      </div>
      <ItemFilterField
        value={draft.itemId}
        onChange={(value) => {
          patch({ itemId: value });
        }}
      />
      <div className="field-cell field-cell-unlabeled">
        <div className="filter-actions">
          <Button
            type="submit"
            disabled={reason !== null}
            aria-describedby={reason === null ? undefined : `${id}-reason`}
          >
            {messages.common.search}
          </Button>
          {!isCleared && (
            <Button
              variant="outlined"
              onClick={() => {
                setDraft(cleared);
                onApply(cleared);
              }}
            >
              {messages.common.reset}
            </Button>
          )}
        </div>
        {reason !== null && (
          <span id={`${id}-reason`} className="field-note">
            {reason}
          </span>
        )}
      </div>
    </form>
  );
};

export interface IncomingRejectionScreenProps {
  plants: readonly ScopedPlant[];
  ready: boolean;
  leading?: ReactNode;
}

export const IncomingRejectionScreen = ({
  plants,
  ready,
  leading,
}: IncomingRejectionScreenProps) => {
  const plantFieldId = useId();
  const [searchParams, setSearchParams] = useSearchParams();
  const uoms = useUomLookup();
  const filters = readRejectionFilters(searchParams, new Date());
  const page = readPositive(searchParams, 'page') ?? 1;
  const size = readPageSizeParam(searchParams, PAGE_SIZE);
  const selectedId = readPositive(searchParams, SELECTED_KEY);
  const plantParam = readPositive(searchParams, PLANT_KEY);
  const plantId =
    plants.find((plant) => plant.plantId === plantParam)?.plantId ?? plants[0]?.plantId ?? null;
  const list = useIncomingRejections(toRejectionQuery(filters, plantId, page, size), ready);
  const rows = list.data?.items ?? [];

  const withParam = (key: string, value: string | null): URLSearchParams => {
    const next = new URLSearchParams(searchParams);
    if (value === null) next.delete(key);
    else next.set(key, value);
    return next;
  };
  const open = (id: number | null): void => {
    setSearchParams(withParam(SELECTED_KEY, id === null ? null : String(id)));
  };
  const goToPage = (next: number): void => {
    setSearchParams(withParam('page', next === 1 ? null : String(next)));
  };
  const apply = (next: RejectionFilters): void => {
    const params = toRejectionParams(next);
    if (plantParam !== null) params.set(PLANT_KEY, String(plantParam));
    if (size !== PAGE_SIZE) params.set('size', String(size));
    if (params.toString() === searchParams.toString()) void list.refetch();
    else setSearchParams(params);
  };

  const plantSelect =
    plants.length > 1 ? (
      <div className="field-cell">
        <label className="field-label" htmlFor={plantFieldId}>
          {t.filters.plant}
        </label>
        <Select
          id={plantFieldId}
          value={String(plantId)}
          options={plants.map((plant) => ({
            value: String(plant.plantId),
            label: plant.plantName,
          }))}
          onChange={(value) => {
            const params = toRejectionParams(filters);
            params.set(PLANT_KEY, value);
            setSearchParams(params);
          }}
        />
      </div>
    ) : null;

  const isBeyondLast = page > 1 && list.data !== undefined && rows.length === 0;
  const listContent = list.isError ? (
    <LoadErrorAlert error={list.error} onRetry={() => void list.refetch()} />
  ) : list.data === undefined ? (
    <div role="status" aria-label={t.loading}>
      <SkeletonText lines={5} />
    </div>
  ) : (
    <>
      <ListTable
        label={t.title}
        storageKey="omf-mes:incoming-rejection:columns"
        minWidth="80rem"
        columns={columnsOf(uoms)}
        rows={rows}
        getRowId={(row) => String(row.nonconformanceId)}
        empty={
          isBeyondLast ? (
            <EmptyState
              size="sm"
              live
              title={t.beyondLast}
              action={
                <Button
                  variant="outlined"
                  onClick={() => {
                    goToPage(1);
                  }}
                >
                  {t.toFirstPage}
                </Button>
              }
            />
          ) : (
            <EmptyState size="sm" live title={t.empty} description={t.emptyHint} />
          )
        }
        pick={{
          columnKey: 'nonconformanceNo',
          label: (row) => t.pickRow(row.nonconformanceNo),
          currentId: selectedId === null ? null : String(selectedId),
          onPick: (row) => {
            open(row.nonconformanceId);
          },
          onUnpick: () => {
            open(null);
          },
        }}
      />
      <PageNav<PageSize>
        meta={list.data.page}
        buttonSize="md"
        onChangePage={goToPage}
        onChangeSize={(next) => {
          setSearchParams(toPageSizeSearchParams(searchParams, next, PAGE_SIZE));
        }}
      />
    </>
  );

  return (
    <ListDetailWorkspace
      storageKey="omf-mes:incoming-rejection"
      orientationKey="omf-mes:inspection-hub:split-orientation"
      filter={{
        label: t.filters.label,
        content: (
          <FilterBar
            leading={leading}
            plantSelect={plantSelect}
            applied={filters}
            onApply={apply}
          />
        ),
      }}
      list={{ label: t.title, title: t.title, count: list.data?.page.total, content: listContent }}
      detail={{
        label: t.detail.title,
        content:
          selectedId === null ? (
            <EmptyState
              size="sm"
              icon={
                <span className="inspection-standard-empty-icon">
                  <Icon name="layers" size={20} />
                </span>
              }
              title={t.detail.pick}
              description={t.detail.pickHint}
            />
          ) : (
            <RejectionDetail
              key={selectedId}
              nonconformanceId={selectedId}
              linkTo={(id) => `?${withParam(SELECTED_KEY, String(id)).toString()}`}
            />
          ),
      }}
    />
  );
};
