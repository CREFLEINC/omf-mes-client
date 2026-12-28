import { Button, EmptyState, SkeletonText, type Column } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useId, useState } from 'react';
import { useSearchParams } from 'react-router';

import { useApiClient } from '../../patterns/api-context';
import { CutHint } from '../../patterns/cut-hint';
import { DatePicker } from '../../patterns/date-picker';
import { itemNameColumn, itemSpecColumn } from '../../patterns/item-spec';
import { ListTable } from '../../patterns/list-table';
import { LoadErrorAlert } from '../../patterns/load-error-banner';
import { formatBaseQty } from '../../patterns/package-qty';
import { PageNav } from '../../patterns/page-nav';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { runRequest } from '../../patterns/request';
import { Select } from '../../patterns/select';
import { DocumentLink, RejectionLink } from '../incoming-rejection/document-link';
import {
  isDayRange,
  readDayRange,
  readPositive,
  toInstantRange,
  type DayRange,
} from '../incoming-rejection/filters';
import { useUomLookup } from '../iqc-inspection/uom-lookup';

const t = messages.erpOutbound;
const tu = t.unsent;
const KIND_KEY = 'uk';

type UnsentReturn = components['schemas']['ErpUnsentReturn'];
type KindCode = UnsentReturn['kindCode'];

const KIND_CODES: readonly KindCode[] = [
  'INTERPLANT_RETURN',
  'RETURNED_SCRAP',
  'RETURNED_REINSTATE',
  'SUPPLIER_RETURN',
];

interface UnsentFilters extends DayRange {
  kindCode: KindCode | '';
}

const useUnsentReturns = (filters: UnsentFilters, page: number, size: number) => {
  const { client } = useApiClient();
  const range = toInstantRange(filters);
  const query = {
    occurredFrom: range.from,
    occurredTo: range.before,
    ...(filters.kindCode === '' ? {} : { kindCode: filters.kindCode }),
    page,
    size,
  };
  return useQuery({
    queryKey: ['erp-outbound', 'unsent-returns', query],
    staleTime: 0,
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/integration/erp-unsent-returns', { params: { query }, signal }),
      ),
  });
};

const cut = (text: string) => (
  <CutHint className="cut-hint-text" text={text}>
    {text}
  </CutHint>
);

const FilterForm = ({
  applied,
  onApply,
}: {
  applied: UnsentFilters;
  onApply: (filters: UnsentFilters) => void;
}) => {
  const id = useId();
  const { from, to, kindCode } = applied;
  const [draft, setDraft] = useState(applied);
  useEffect(() => {
    setDraft({ from, to, kindCode });
  }, [from, to, kindCode]);
  const reason = isDayRange(draft)
    ? null
    : draft.from === '' || draft.to === ''
      ? t.created.reasons.searchNeedsPeriod
      : t.created.reasons.periodReversed;

  return (
    <div className="pane po-board-filter erp-send-created-box">
      <form
        className="filter-bar filter-bar-fit erp-send-created"
        aria-label={t.filters.label}
        onSubmit={(event) => {
          event.preventDefault();
          if (reason === null) onApply(draft);
        }}
      >
        <div className="field-cell">
          <label className="field-label" htmlFor={`${id}-from`}>
            {t.created.from}
          </label>
          <DatePicker
            id={`${id}-from`}
            placeholder={messages.common.selectDate}
            value={draft.from === '' ? null : draft.from}
            onChange={(value) => {
              setDraft((current) => ({ ...current, from: value ?? '' }));
            }}
          />
        </div>
        <div className="field-cell">
          <label className="field-label" htmlFor={`${id}-to`}>
            {t.created.to}
          </label>
          <DatePicker
            id={`${id}-to`}
            placeholder={messages.common.selectDate}
            value={draft.to === '' ? null : draft.to}
            onChange={(value) => {
              setDraft((current) => ({ ...current, to: value ?? '' }));
            }}
          />
        </div>
        <div className="field-cell">
          <label className="field-label" htmlFor={`${id}-kind`}>
            {tu.kind}
          </label>
          <Select
            id={`${id}-kind`}
            value={draft.kindCode}
            options={[
              { value: '', label: tu.all },
              ...KIND_CODES.map((code) => ({ value: code, label: tu.kinds[code] })),
            ]}
            onChange={(value) => {
              setDraft((current) => ({
                ...current,
                kindCode: KIND_CODES.find((code) => code === value) ?? '',
              }));
            }}
          />
        </div>
        <div className="field-cell field-cell-unlabeled">
          <div className="filter-actions">
            <Button
              type="submit"
              disabled={reason !== null}
              aria-describedby={reason === null ? undefined : `${id}-reason`}
            >
              {messages.common.search}
            </Button>
          </div>
          {reason !== null && (
            <span id={`${id}-reason`} className="field-note">
              {reason}
            </span>
          )}
        </div>
      </form>
    </div>
  );
};

export const UnsentReturns = ({ size }: { size: number }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const uoms = useUomLookup();
  const filters: UnsentFilters = {
    ...readDayRange(searchParams, new Date()),
    kindCode: KIND_CODES.find((code) => code === searchParams.get(KIND_KEY)) ?? '',
  };
  const page = readPositive(searchParams, 'page') ?? 1;
  const list = useUnsentReturns(filters, page, size);

  const change = (entries: Record<string, string | null>): void => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(entries)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    if (next.toString() === searchParams.toString()) void list.refetch();
    else setSearchParams(next);
  };

  const columns: Column<UnsentReturn>[] = [
    {
      key: 'kindCode',
      header: tu.kind,
      width: '144px',
      align: 'center',
      render: (row) => cut(tu.kinds[row.kindCode]),
    },
    {
      key: 'occurredAt',
      header: tu.columns.occurredAt,
      align: 'center',
      width: '136px',
      render: (row) => formatPlantDateTime(row.occurredAt) ?? t.values.empty,
    },
    {
      key: 'documentNo',
      header: tu.columns.documentNo,
      width: '152px',
      align: 'center',
      render: (row) => (
        <DocumentLink
          typeCode={row.documentTypeCode}
          documentId={row.documentId}
          documentNo={row.documentNo}
        />
      ),
    },
    {
      key: 'plantName',
      header: tu.columns.plant,
      width: '104px',
      align: 'center',
      render: (row) => cut(row.plantName),
    },
    {
      key: 'toPlantName',
      header: tu.columns.toPlant,
      width: '104px',
      align: 'center',
      render: (row) => cut(row.toPlantName ?? t.values.empty),
    },
    {
      key: 'itemCode',
      header: tu.columns.itemCode,
      width: '136px',
      render: (row) => cut(row.itemCode),
    },
    itemNameColumn((row) => ({ itemCode: row.itemCode })),
    {
      key: 'qty',
      header: tu.columns.qty,
      align: 'center',
      width: '104px',
      render: (row) => formatBaseQty(row.qty, uoms.codeOf(row.uomId)),
    },
    {
      key: 'nonconformanceNo',
      header: tu.columns.nonconformanceNo,
      width: '152px',
      align: 'center',
      render: (row) =>
        row.nonconformanceId === null || row.nonconformanceNo === null ? (
          t.values.empty
        ) : (
          <RejectionLink id={row.nonconformanceId} no={row.nonconformanceNo} />
        ),
    },
    itemSpecColumn((row) => ({ itemCode: row.itemCode })),
  ];

  return (
    <div className="integration-sync-detail erp-outbound-detail">
      <div className="po-board-list-head">
        <h2 className="pane-title">{tu.title}</h2>
      </div>
      <FilterForm
        applied={filters}
        onApply={(next) => {
          change({
            from: next.from,
            to: next.to,
            [KIND_KEY]: next.kindCode === '' ? null : next.kindCode,
            page: null,
          });
        }}
      />
      {list.isError ? (
        <LoadErrorAlert error={list.error} onRetry={() => void list.refetch()} />
      ) : list.data === undefined ? (
        <div role="status" aria-label={tu.loading}>
          <SkeletonText lines={4} />
        </div>
      ) : (
        <>
          <ListTable
            label={tu.title}
            storageKey="omf-mes:erp-outbound:columns:unsent-returns"
            minWidth="80rem"
            columns={columns}
            rows={list.data.items}
            getRowId={(row) =>
              `${row.documentTypeCode}:${String(row.documentId)}:${String(row.itemId)}`
            }
            empty={
              <div className="list-table-empty-visible">
                <EmptyState size="sm" live title={page > 1 ? tu.beyondLast : tu.empty} />
              </div>
            }
          />
          <PageNav
            meta={list.data.page}
            buttonSize="md"
            onChangePage={(next) => {
              change({ page: next === 1 ? null : String(next) });
            }}
            onChangeSize={(next) => {
              change({ size: String(next), page: null });
            }}
          />
        </>
      )}
    </div>
  );
};
