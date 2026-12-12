import { type Column, Chip, EmptyState, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { ListTable } from '../../patterns/list-table';
import { type StatusWord, statusWord } from '../../patterns/status-words';
import type { ShipmentGateBlocker } from './candidate-gate';
import { PageNav } from './page-nav';
import type { PageView } from './pagination';
import { SHIPMENT_PROGRESS_WORDS, shipmentProgressLabel } from './progress-label';

const t = messages.shipmentProcessing.list;

export interface ShipmentProcessingCandidateRow {
  shipmentRequestId: number;
  shipmentRequestNo: string;
  customerLabel: string | null;
  requestedShipDate: string;
  shipmentProgressCode: string;
  blockers: readonly ShipmentGateBlocker[];
}

export interface ShipmentProcessingCandidateListPaneProps {
  rows: ShipmentProcessingCandidateRow[];
  selectedShipmentRequestId: number | null;
  isLoading: boolean;
  loadError: ReactNode;
  page: PageView;
  onSelect: (shipmentRequestId: number) => void;
  onChangePage: (page: number) => void;
  pageSizes?: readonly number[];
  onChangePageSize?: (size: number) => void;
  head?: ReactNode;
}

const customerLabel = (value: ShipmentProcessingCandidateRow['customerLabel']): string =>
  value === null || value.trim() === '' ? t.values.missingCustomer : value;

export const GATE_WORDS: Record<ShipmentGateBlocker | 'ready', StatusWord> = {
  ready: 'Ready',
  LINES_UNAVAILABLE: 'No Line',
  PICKING_INCOMPLETE: 'Picking',
  INSPECTION_NOT_PASSED: 'No OQC',
};

const GateBadge = ({ blockers }: { blockers: readonly ShipmentGateBlocker[] }) => {
  if (blockers.length === 0) {
    return (
      <Chip variant="status" status="success" size="sm">
        {GATE_WORDS.ready}
      </Chip>
    );
  }

  return (
    <>
      {blockers.map((blocker) => (
        <Chip key={blocker} variant="status" status="warning" size="sm">
          {GATE_WORDS[blocker]}
        </Chip>
      ))}
    </>
  );
};

export const ShipmentProcessingCandidateListPane = ({
  rows,
  selectedShipmentRequestId,
  isLoading,
  loadError,
  page,
  onSelect,
  onChangePage,
  pageSizes,
  onChangePageSize,
  head,
}: ShipmentProcessingCandidateListPaneProps) => {
  const columns: Column<ShipmentProcessingCandidateRow>[] = [
    {
      key: 'shipmentRequestNo',
      header: t.fields.shipmentRequestNo,
      width: '160px',
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.shipmentRequestNo}>
          {row.shipmentRequestNo}
        </CutHint>
      ),
    },
    {
      key: 'customer',
      header: t.fields.customer,
      render: (row) => {
        const label = customerLabel(row.customerLabel);
        return (
          <CutHint className="cut-hint-text" text={label}>
            {label}
          </CutHint>
        );
      },
    },
    {
      key: 'requestedShipDate',
      header: t.fields.requestedShipDate,
      align: 'center',
      width: '104px',
    },
    {
      key: 'status',
      header: t.fields.status,
      align: 'center',
      width: '104px',
      render: (row) => (
        <Chip variant="status" size="sm">
          {statusWord(
            SHIPMENT_PROGRESS_WORDS,
            row.shipmentProgressCode,
            shipmentProgressLabel(row.shipmentProgressCode),
          )}
        </Chip>
      ),
    },
    {
      key: 'gate',
      header: t.fields.gate,
      align: 'center',
      width: '200px',
      render: (row) => <GateBadge blockers={row.blockers} />,
    },
  ];

  if (loadError !== null && loadError !== undefined) {
    return (
      <section className="pane" aria-label={t.pane}>
        {head}
        {loadError}
      </section>
    );
  }

  if (isLoading) {
    return (
      <section className="pane" aria-label={t.pane}>
        {head}
        <div role="status" aria-label={t.loading}>
          <SkeletonText lines={3} />
        </div>
      </section>
    );
  }

  return (
    <section className="pane" aria-label={t.pane}>
      {head}
      <ListTable
        label={t.pane}
        storageKey="omf-mes:shipment-processing:columns:candidates"
        columns={columns}
        rows={rows}
        getRowId={(row) => String(row.shipmentRequestId)}
        pick={{
          currentId: selectedShipmentRequestId === null ? null : String(selectedShipmentRequestId),
          onPick: (row) => {
            onSelect(row.shipmentRequestId);
          },
          label: (row) => t.actions.select(row.shipmentRequestNo),
        }}
        sort={null}
        empty={
          <EmptyState
            size="sm"
            live
            title={page.isBeyondLast ? t.empty.beyondTitle : t.empty.title}
            description={page.isBeyondLast ? t.empty.beyondDescription : t.empty.description}
          />
        }
      />
      <PageNav
        view={page}
        onChange={onChangePage}
        sizes={pageSizes}
        onChangeSize={onChangePageSize}
      />
    </section>
  );
};
