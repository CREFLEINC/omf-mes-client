import { Button, Chip, type Column, SkeletonText, type SortState } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { ListEmpty } from '../../patterns/list-empty';
import { ListTable } from '../../patterns/list-table';
import { formatQty } from '../../patterns/package-qty';
import { statusWord, type StatusWord } from '../../patterns/status-words';
import { describeReference, toReference, type ReferenceSource } from './lookups';
import { CONTRACT_SORT_KEYS, toSortState, type SortKey } from './sort';
import { ERP_SEND_WORDS, PROGRESS_WORDS, progressLabel } from './status-options';
import { localToday, readinessOf, type ShipmentRequestView } from './types';

const t = messages.shipmentSchedule;

export interface ShipmentTableProps {
  rows: ShipmentRequestView[];
  isLoading: boolean;
  hasQuery: boolean;
  isBeyondLast: boolean;
  sortKey: SortKey | null;
  onSortChange: (next: SortState | null) => void;
  customerLookup: ReferenceSource;
  onFirstPage: () => void;
  onRetryReferences: () => void;
  onOpen: (shipmentRequestId: number) => void;
  onClose: () => void;
  openedId: number | null;
  erpFiltered?: boolean;
}

const progressTone = (code: string): 'success' | undefined =>
  code === 'SHIPPED' ? 'success' : undefined;

const renderQty = (row: ShipmentRequestView): ReactNode => {
  const totals = row.lineTotals;
  if (totals === null) return t.values.empty;
  const picked = totals.pickedQty === null ? t.values.empty : formatQty(totals.pickedQty);
  const target = totals.allocatedQty === null ? t.values.empty : formatQty(totals.allocatedQty);
  return (
    <>
      {row.overQty > 0 ? (
        <CutHint text={t.board.overHint(formatQty(row.overQty))} always delay={0}>
          <span className="shipment-schedule-over">{picked}</span>
        </CutHint>
      ) : (
        picked
      )}
      {` / ${target}`}
    </>
  );
};

const renderReadiness = (row: ShipmentRequestView, today: string): ReactNode => {
  const mark = readinessOf(row, today);
  if (mark === null) return t.values.empty;
  switch (mark.kind) {
    case 'blocked':
      return (
        <Chip variant="status" status="error" size="sm">
          {`${'Blocked' satisfies StatusWord} ${String(mark.count)}`}
        </Chip>
      );
    case 'delayed':
      return (
        <Chip variant="status" status="warning" size="sm">
          {'Late' satisfies StatusWord}
        </Chip>
      );
    case 'notInspected':
      return (
        <Chip variant="status" size="sm">
          {`${'No QC' satisfies StatusWord} ${String(mark.count)}`}
        </Chip>
      );
    case 'ready':
      return (
        <Chip variant="status" status="success" size="sm">
          {'Wait' satisfies StatusWord}
        </Chip>
      );
  }
};

const renderErp = (status: ShipmentRequestView['erpSendStatus']): ReactNode => {
  if (status === null || status === undefined) return t.values.empty;
  const label = ERP_SEND_WORDS[status];
  if (status === 'SEND_ERROR') {
    return (
      <Chip variant="status" status="error" size="sm">
        {label}
      </Chip>
    );
  }
  if (status === 'PENDING') {
    return (
      <Chip variant="status" status="info" size="sm">
        {label}
      </Chip>
    );
  }
  return label;
};

const SORTABLE_KEYS = new Set<string>(CONTRACT_SORT_KEYS);

export const ShipmentTable = ({
  rows,
  isLoading,
  hasQuery,
  isBeyondLast,
  sortKey,
  onSortChange,
  customerLookup,
  onFirstPage,
  onRetryReferences,
  onOpen,
  onClose,
  openedId,
  erpFiltered = false,
}: ShipmentTableProps) => {
  const today = localToday();
  const columns: Column<ShipmentRequestView>[] = [
    {
      key: 'requestedShipDate',
      align: 'center',
      header: t.table.requestedShipDate,
      width: '112px',
      sortable: SORTABLE_KEYS.has('requestedShipDate'),
    },
    {
      key: 'shipmentRequestNo',
      header: t.table.shipmentRequestNo,
      width: '160px',
      sortable: SORTABLE_KEYS.has('shipmentRequestNo'),
    },
    {
      key: 'customerId',
      header: t.table.customer,
      sortable: SORTABLE_KEYS.has('customerId'),
      render: (row) => {
        const customer =
          row.customerName ?? describeReference(toReference(customerLookup, row.customerId));
        return (
          <CutHint className="cut-hint-text" text={customer}>
            {customer}
          </CutHint>
        );
      },
    },
    {
      key: 'progress',
      align: 'center',
      header: t.table.progress,
      width: '88px',
      render: (row) => (
        <Chip variant="status" status={progressTone(row.shipmentProgressCode)} size="sm">
          {statusWord(
            PROGRESS_WORDS,
            row.shipmentProgressCode,
            progressLabel(row.shipmentProgressCode),
          )}
        </Chip>
      ),
    },
    {
      key: 'qty',
      header: t.board.pickedTarget,
      width: '148px',
      align: 'end',
      render: renderQty,
    },
    {
      key: 'readiness',
      align: 'center',
      header: t.board.readiness,
      width: '88px',
      render: (row) => renderReadiness(row, today),
    },
    {
      key: 'erpSendStatus',
      align: 'center',
      header: t.bu012.erpSend,
      width: '96px',
      render: (row) => renderErp(row.erpSendStatus),
    },
  ];

  if (isLoading) {
    return (
      <div role="status" aria-label={t.loading.list}>
        <SkeletonText lines={3} />
      </div>
    );
  }

  const empty = (): ReactNode => {
    if (!hasQuery) {
      return (
        <ListEmpty title={t.empty.notQueriedTitle} description={t.empty.notQueriedDescription} />
      );
    }
    if (isBeyondLast) {
      return (
        <ListEmpty
          live
          title={t.empty.beyondLastTitle}
          description={t.empty.beyondLastDescription}
          action={
            <Button variant="outlined" onClick={onFirstPage}>
              {t.actions.goFirstPage}
            </Button>
          }
        />
      );
    }
    return (
      <ListEmpty
        live
        title={t.empty.noResultTitle}
        description={erpFiltered ? t.bu012.erpEmptyHint : t.empty.noResultDescription}
      />
    );
  };

  return (
    <>
      <ListTable
        label={t.panes.list}
        storageKey="omf-mes:shipment-schedule:columns:list:v2"
        className="shipment-schedule-table"
        scrollX={false}
        columns={columns}
        rows={rows}
        getRowId={(row) => String(row.shipmentRequestId)}
        sort={hasQuery ? toSortState(sortKey) : null}
        onSortChange={onSortChange}
        empty={empty()}
        pick={{
          columnKey: 'shipmentRequestNo',
          label: (row) => t.table.openDetail(row.shipmentRequestNo),
          currentId: openedId === null ? null : String(openedId),
          onPick: (row) => {
            onOpen(row.shipmentRequestId);
          },
          onUnpick: onClose,
        }}
      />

      {customerLookup.isError && (
        <div className="field-cell">
          <span className="field-note">{t.reasons.referencesFailed}</span>
          <Button variant="outlined" size="sm" onClick={onRetryReferences}>
            {messages.common.retry}
          </Button>
        </div>
      )}
    </>
  );
};
