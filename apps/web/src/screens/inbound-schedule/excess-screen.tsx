import {
  AlertBanner,
  Button,
  Chip,
  type Column,
  Dialog,
  EmptyState,
  Icon,
  SkeletonText,
  TextField,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { FormEvent, ReactNode } from 'react';
import { useEffect, useId, useState } from 'react';
import { useSearchParams } from 'react-router';

import { BoardFrame } from '../../patterns/board-frame';
import { BoardTable } from '../../patterns/board-table';
import { InfoCodeName, InfoFacts, InfoLines } from '../../patterns/info-facts';
import { SaveErrorBanner } from '../../patterns/master';
import { toPlantDateTimeParts } from '../../patterns/plant-time';
import { toApiError } from '../../patterns/request';
import { Select } from '../../patterns/select';
import { readExcessEntry } from './excess-entry';
import {
  EXCESS_PAGE_SIZE,
  useExcessCandidates,
  useLinkExcess,
  useUnallocatedLines,
} from './excess-queries';
import type {
  ExcessCandidate,
  InboundAllocation,
  OrderLineRef,
  UnallocatedLine,
} from './excess-types';
import { LoadErrorBanner } from './load-error-banner';
import { formatDate } from './period';
import { formatQty, OneLine, orEmpty } from './receipt-status';

const t = messages.inboundSchedule.excess;

const NO_EXCESSES: UnallocatedLine[] = [];
const NO_CANDIDATES: ExcessCandidate[] = [];

interface ExcessFilters {
  supplier: string;
  itemCode: string;
}

const NO_FILTERS: ExcessFilters = { supplier: '', itemCode: '' };

export const filterExcesses = (
  rows: readonly UnallocatedLine[],
  filters: ExcessFilters,
): UnallocatedLine[] => {
  const needle = filters.itemCode.trim().toLocaleLowerCase('ko-KR');

  return rows.filter(
    (row) =>
      (filters.supplier === '' || String(row.supplierId) === filters.supplier) &&
      (needle === '' || row.itemCode.toLocaleLowerCase('ko-KR').includes(needle)),
  );
};

const receiptDateOf = (excess: UnallocatedLine): string => {
  const date = toPlantDateTimeParts(excess.receiptDatetime)?.date;

  return date === undefined ? orEmpty(null) : formatDate(date);
};

const qtyWithUom = (qty: number, uomCode: string): string => `${formatQty(qty)} ${uomCode}`;

export const orderLineText = (ref: OrderLineRef | null): string =>
  ref === null ? orEmpty(null) : t.orderLine(ref.purchaseOrderNo, ref.lineNo);

const allocatedOrdersText = (allocations: readonly InboundAllocation[]): string =>
  allocations.length === 0
    ? orEmpty(null)
    : allocations.map((allocation) => orderLineText(allocation.orderLine)).join(', ');

export const orderExcesses = (
  rows: readonly UnallocatedLine[],
  focusReceiptNo: string | null,
): UnallocatedLine[] =>
  focusReceiptNo === null
    ? [...rows]
    : [
        ...rows.filter((row) => row.inboundReceiptNo === focusReceiptNo),
        ...rows.filter((row) => row.inboundReceiptNo !== focusReceiptNo),
      ];

export const InboundExcessScreen = () => {
  const [searchParams] = useSearchParams();
  const entry = readExcessEntry(searchParams);

  const [selectedExcessId, setSelectedExcessId] = useState<number | null>(
    entry.inboundReceiptLineId,
  );
  const [selectedLineId, setSelectedLineId] = useState<number | null>(entry.purchaseOrderLineId);
  const [done, setDone] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const confirmId = useId();
  const supplierFieldId = useId();
  const itemCodeFieldId = useId();
  const [draft, setDraft] = useState<ExcessFilters>(NO_FILTERS);
  const [applied, setApplied] = useState<ExcessFilters>(NO_FILTERS);

  const unlinked = useUnallocatedLines({ size: EXCESS_PAGE_SIZE });
  const allRows = orderExcesses(unlinked.data?.items ?? NO_EXCESSES, entry.receiptNo);
  const rows = filterExcesses(allRows, applied);
  const isFiltered = applied.supplier !== '' || applied.itemCode.trim() !== '';
  const suppliers = [
    ...new Map(allRows.map((row) => [row.supplierId, row] as const)).values(),
  ].sort((left, right) => left.supplierName.localeCompare(right.supplierName, 'ko'));

  const selectedExcess = rows.find((row) => row.inboundReceiptLineId === selectedExcessId) ?? null;
  const candidates = useExcessCandidates(selectedExcess?.inboundReceiptLineId ?? null);
  const candidateRows = candidates.data?.items ?? NO_CANDIDATES;
  const selectedCandidate =
    candidateRows.find((row) => row.purchaseOrderLineId === selectedLineId) ?? null;

  const link = useLinkExcess();
  const isSaving = link.isPending;
  const saveError = link.error;

  const unlinkedItems = unlinked.data?.items;
  useEffect(() => {
    if (unlinkedItems === undefined) return;
    setSelectedExcessId((current) => {
      if (current !== null && unlinkedItems.some((row) => row.inboundReceiptLineId === current)) {
        return current;
      }
      const focused = unlinkedItems.filter((row) => row.inboundReceiptNo === entry.receiptNo);
      const only =
        focused.length === 1
          ? focused[0]
          : unlinkedItems.length === 1
            ? unlinkedItems[0]
            : undefined;

      return only?.inboundReceiptLineId ?? null;
    });
  }, [unlinkedItems, entry.receiptNo]);

  const candidateItems = candidates.data?.items;
  useEffect(() => {
    if (candidateItems === undefined) return;
    setSelectedLineId((current) => {
      if (current !== null && candidateItems.some((row) => row.purchaseOrderLineId === current)) {
        return current;
      }
      const exact = candidateItems.filter((row) => row.exactMatch);
      const only =
        candidateItems.length === 1 ? candidateItems[0] : exact.length === 1 ? exact[0] : undefined;

      return only?.purchaseOrderLineId ?? null;
    });
  }, [candidateItems]);

  const pickExcess = (row: UnallocatedLine): void => {
    if (isSaving || row.inboundReceiptLineId === selectedExcessId) return;
    setSelectedExcessId(row.inboundReceiptLineId);
    setSelectedLineId(null);
    setDone(null);
    link.reset();
  };

  const unpickExcess = (): void => {
    if (isSaving) return;
    setSelectedExcessId(null);
    setSelectedLineId(null);
    setDone(null);
    link.reset();
  };

  const pickLine = (row: ExcessCandidate): void => {
    if (isSaving) return;
    setSelectedLineId(row.purchaseOrderLineId);
    setDone(null);
    link.reset();
  };

  const unpickLine = (): void => {
    if (isSaving) return;
    setSelectedLineId(null);
    setDone(null);
    link.reset();
  };

  const runLink = (): void => {
    if (selectedExcess === null || selectedCandidate === null) return;
    const qty = qtyWithUom(selectedExcess.unallocatedQty, selectedExcess.uomCode);
    const order = t.orderLine(selectedCandidate.purchaseOrderNo, selectedCandidate.lineNo);
    link.mutate(
      {
        inboundReceiptLineId: selectedExcess.inboundReceiptLineId,
        purchaseOrderLineId: selectedCandidate.purchaseOrderLineId,
        qty: selectedExcess.unallocatedQty,
      },
      {
        onSuccess: () => {
          setDone(t.done.linked(qty, order));
          setSelectedExcessId(null);
          setSelectedLineId(null);
        },
      },
    );
  };

  const sentence = ((): string => {
    if (selectedExcess === null) return t.blocked.noExcess;
    if (selectedCandidate === null) return t.blocked.noLine;

    return t.confirmLink(
      qtyWithUom(selectedExcess.unallocatedQty, selectedExcess.uomCode),
      t.orderLine(selectedCandidate.purchaseOrderNo, selectedCandidate.lineNo),
    );
  })();
  const canRun = !isSaving && selectedExcess !== null && selectedCandidate !== null;

  const excessColumns: Column<UnallocatedLine>[] = [
    {
      key: 'receiptDate',
      header: t.table.receiptDate,
      align: 'center',
      width: '100px',
      render: receiptDateOf,
    },
    {
      key: 'supplier',
      header: t.table.supplier,
      width: '160px',
      render: (row) => <OneLine text={orEmpty(row.supplierName)} />,
    },
    {
      key: 'itemCode',
      header: t.table.itemCode,
      width: '200px',
      render: (row) => (
        <span className="excess-receipt-cell">
          {row.itemCode}
          {row.inboundReceiptNo === entry.receiptNo && (
            <Chip variant="status" status="info" size="sm">
              {t.justRegistered}
            </Chip>
          )}
        </span>
      ),
    },
    {
      key: 'itemName',
      header: t.table.itemName,
      render: (row) => <OneLine text={row.itemName} />,
    },
    {
      key: 'excessQty',
      header: t.table.excessQty,
      width: '104px',
      align: 'end',
      render: (row) => <strong>{qtyWithUom(row.unallocatedQty, row.uomCode)}</strong>,
    },
  ];

  const candidateColumns: Column<ExcessCandidate>[] = [
    {
      key: 'purchaseOrderNo',
      header: t.candidates.purchaseOrderNo,
      render: (row) => (
        <span className="excess-receipt-cell">
          {row.purchaseOrderNo}
          {row.exactMatch && (
            <Chip variant="status" status="success" size="sm">
              {t.candidates.exact}
            </Chip>
          )}
          {row.purchaseOrderId === entry.purchaseOrderId && (
            <Chip variant="status" status="info" size="sm">
              {t.candidates.current}
            </Chip>
          )}
        </span>
      ),
    },
    {
      key: 'orderDate',
      header: t.candidates.orderDate,
      align: 'center',
      width: '100px',
      render: (row) => formatDate(row.orderDate),
    },
    {
      key: 'dueDate',
      header: t.candidates.dueDate,
      align: 'center',
      width: '100px',
      render: (row) =>
        row.expectedReceiptDate === null ? orEmpty(null) : formatDate(row.expectedReceiptDate),
    },
    {
      key: 'ordered',
      header: t.candidates.ordered,
      width: '96px',
      align: 'end',
      render: (row) => formatQty(row.orderedQty),
    },
    {
      key: 'received',
      header: t.candidates.received,
      width: '96px',
      align: 'end',
      render: (row) => formatQty(row.receivedQty),
    },
    {
      key: 'room',
      header: t.candidates.room,
      width: '96px',
      align: 'end',
      render: (row) => formatQty(row.roomQty),
    },
  ];

  const search = (event: FormEvent): void => {
    event.preventDefault();
    setApplied(draft);
    void unlinked.refetch();
    if (selectedExcess !== null && filterExcesses([selectedExcess], draft).length === 0)
      unpickExcess();
  };

  const filters = (
    <form className="filter-bar excess-filter-bar" onSubmit={search}>
      <div className="field-cell excess-filter-supplier">
        <label className="field-label" htmlFor={supplierFieldId}>
          {t.filters.supplier}
        </label>
        <Select
          id={supplierFieldId}
          fitValue
          value={draft.supplier}
          options={[
            { value: '', label: t.filters.supplierAll },
            ...suppliers.map((row) => ({
              value: String(row.supplierId),
              label: `${row.supplierName} ${row.supplierCode}`,
            })),
          ]}
          onChange={(value) => setDraft((prev) => ({ ...prev, supplier: value ?? '' }))}
        />
      </div>
      <div className="field-cell excess-filter-item">
        <label className="field-label" htmlFor={itemCodeFieldId}>
          {t.filters.itemCode}
        </label>
        <TextField
          id={itemCodeFieldId}
          leadingIcon={<Icon name="search" size={18} />}
          fullWidth
          placeholder={t.filters.itemCodePlaceholder}
          type="search"
          value={draft.itemCode}
          onChange={(event) => setDraft((prev) => ({ ...prev, itemCode: event.target.value }))}
        />
      </div>
      <div className="field-cell field-cell-unlabeled filter-actions-end">
        <div className="filter-actions">
          <Button type="submit">{messages.common.search}</Button>
        </div>
      </div>
    </form>
  );

  const listBody = (): ReactNode => {
    if (unlinked.isError) {
      return (
        <LoadErrorBanner
          error={unlinked.error}
          onRetry={() => {
            void unlinked.refetch();
          }}
        />
      );
    }
    if (unlinked.isPending) {
      return (
        <div role="status" aria-label={t.loading}>
          <SkeletonText lines={3} />
        </div>
      );
    }
    const total = unlinked.data.page.total;

    return (
      <>
        <BoardTable
          label={t.listTitle}
          widthKey="omf-mes:inbound-excess:columns:excess:v2"
          minWidth="720px"
          columns={excessColumns}
          rows={rows}
          getRowId={(row) => String(row.inboundReceiptLineId)}
          pick={{
            columnKey: 'itemCode',
            label: (row) => t.pickExcess(row.inboundReceiptNo, row.lineNo),
            currentId: selectedExcessId === null ? null : String(selectedExcessId),
            onPick: pickExcess,
            onUnpick: unpickExcess,
          }}
          empty={<EmptyState size="sm" title={isFiltered ? t.filters.empty : t.emptyTitle} />}
        />
        {total > rows.length && <p className="field-note">{t.truncated(rows.length, total)}</p>}
      </>
    );
  };

  const candidateBody = (): ReactNode => {
    if (candidates.isError) {
      return (
        <LoadErrorBanner
          error={candidates.error}
          onRetry={() => {
            void candidates.refetch();
          }}
        />
      );
    }
    if (candidates.isPending) {
      return (
        <div role="status" aria-label={t.candidates.loading}>
          <SkeletonText lines={2} />
        </div>
      );
    }

    return (
      <BoardTable
        label={t.candidates.title}
        widthKey="omf-mes:inbound-excess:columns:candidates:v4"
        minWidth="600px"
        columns={candidateColumns}
        rows={candidateRows}
        getRowId={(row) => String(row.purchaseOrderLineId)}
        pick={{
          columnKey: 'purchaseOrderNo',
          label: (row) => t.pickLine(row.purchaseOrderNo, row.lineNo),
          currentId: selectedLineId === null ? null : String(selectedLineId),
          onPick: pickLine,
          onUnpick: unpickLine,
        }}
        empty={
          <EmptyState
            size="sm"
            title={t.candidates.emptyTitle}
            description={t.candidates.emptyDescription}
          />
        }
      />
    );
  };

  const detailBody = (): ReactNode => {
    const feedback = (
      <>
        {done !== null && (
          <div role="status">
            <AlertBanner variant="success">{done}</AlertBanner>
          </div>
        )}
        {saveError !== null && <SaveErrorBanner error={toApiError(saveError)} />}
      </>
    );

    if (selectedExcess === null) {
      return (
        <>
          {feedback}
          <EmptyState size="sm" title={t.blocked.noExcess} />
        </>
      );
    }

    return (
      <>
        <div className="bom-parent-box inbound-head">
          <dl className="bom-parent-grid" aria-label={t.table.receiptNo}>
            <div>
              <dt>{t.table.receiptNo}</dt>
              <dd>{selectedExcess.inboundReceiptNo}</dd>
            </div>
            <div>
              <dt>{t.table.receiptDate}</dt>
              <dd>{receiptDateOf(selectedExcess)}</dd>
            </div>
            <div>
              <dt>{t.table.supplier}</dt>
              <dd>{orEmpty(selectedExcess.supplierName)}</dd>
            </div>
            <div>
              <dt>{t.table.itemCode}</dt>
              <dd className="bom-tree-code">{selectedExcess.itemCode}</dd>
            </div>
            <div className="inbound-head-full">
              <dt>{t.table.itemName}</dt>
              <dd>{selectedExcess.itemName}</dd>
            </div>
            <div>
              <dt>{t.table.excessQty}</dt>
              <dd>
                <strong>{qtyWithUom(selectedExcess.unallocatedQty, selectedExcess.uomCode)}</strong>
              </dd>
            </div>
            <div>
              <dt>{t.table.sourceOrder}</dt>
              <dd>{allocatedOrdersText(selectedExcess.allocations)}</dd>
            </div>
            <div data-wide className="inbound-head-full">
              <dt>{t.table.lot}</dt>
              <dd>{orEmpty(selectedExcess.lotNo)}</dd>
            </div>
          </dl>
        </div>
        {feedback}
        <div className="excess-section-head">
          <h3 className="excess-section-title">{t.candidates.title}</h3>
          {candidates.data !== undefined && (
            <span className="excess-section-count">{t.candidates.count(candidateRows.length)}</span>
          )}
          <span className="excess-section-actions">
            <span id={confirmId} className="po-board-checked-count" aria-live="polite">
              {sentence}
            </span>
            <Button
              size="sm"
              disabled={!canRun}
              loading={isSaving}
              aria-describedby={confirmId}
              onClick={() => setAsking(true)}
            >
              {t.actions.link}
            </Button>
          </span>
        </div>
        {candidateBody()}
      </>
    );
  };

  const linkDialog =
    asking && selectedExcess !== null && selectedCandidate !== null ? (
      <Dialog
        className="dialog-icon-link"
        open
        size="md"
        closeOnBackdropClick={false}
        title={t.linkDialog.title}
        onClose={() => setAsking(false)}
        footer={
          <>
            <Button variant="outlined" onClick={() => setAsking(false)}>
              {t.linkDialog.cancel}
            </Button>
            <Button
              onClick={() => {
                setAsking(false);
                runLink();
              }}
            >
              {t.linkDialog.confirm}
            </Button>
          </>
        }
      >
        <InfoFacts
          rows={[
            [
              {
                label: t.linkDialog.receiptLine,
                isKey: true,
                value: (
                  <InfoLines
                    lines={[
                      selectedExcess.inboundReceiptNo,
                      <InfoCodeName
                        key="item"
                        code={selectedExcess.itemCode}
                        name={selectedExcess.itemName}
                      />,
                    ]}
                  />
                ),
              },
            ],
            [
              {
                label: t.linkDialog.order,
                value: t.orderLine(selectedCandidate.purchaseOrderNo, selectedCandidate.lineNo),
              },
              {
                label: t.linkDialog.qty,
                value: qtyWithUom(selectedExcess.unallocatedQty, selectedExcess.uomCode),
              },
            ],
          ]}
        />
      </Dialog>
    ) : null;

  return (
    <>
      {linkDialog}
      <BoardFrame
        splitKey="omf-mes:inbound-excess:split"
        initialRatio={0.55}
        splitter={{ label: t.splitter, collapseLabel: t.listCollapse, expandLabel: t.listExpand }}
        above={{
          label: t.filters.label,
          content: <div className="pane po-board-filter">{filters}</div>,
        }}
        list={{
          label: t.listTitle,
          count:
            unlinked.data === undefined
              ? undefined
              : isFiltered
                ? rows.length
                : unlinked.data.page.total,
          content: listBody(),
        }}
        detail={{
          label: t.candidates.title,
          content: detailBody(),
          openKey: selectedExcessId === null ? null : String(selectedExcessId),
        }}
      />
    </>
  );
};
