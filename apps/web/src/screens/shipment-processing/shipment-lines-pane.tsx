import { type Column, EmptyState, IconButton, TextField, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { Select } from '../../patterns/select';
import type { LotCandidateResult } from './lot-candidates';
import {
  lineAllocationIssues,
  toAllocationRows,
  type LineAllocationDraft,
  type ShipmentLineAllocationRow,
} from './line-allocation-draft';

const t = messages.shipmentProcessing.lines;

export interface ShipmentLinesPaneProps {
  lines: readonly LineAllocationDraft[];
  lotCandidates: Record<number, LotCandidateResult>;
  onAddAllocation: (shipmentRequestLineId: number) => void;
  onRemoveAllocation: (shipmentRequestLineId: number, draftId: string) => void;
  onSetAllocationLot: (shipmentRequestLineId: number, draftId: string, lotId: number) => void;
  onSetAllocationQty: (shipmentRequestLineId: number, draftId: string, qty: string) => void;
  onSetShippedQty: (shipmentRequestLineId: number, shippedQty: string) => void;
}

export const ShipmentLinesPane = ({
  lines,
  lotCandidates,
  onAddAllocation,
  onRemoveAllocation,
  onSetAllocationLot,
  onSetAllocationQty,
  onSetShippedQty,
}: ShipmentLinesPaneProps) => {
  const rows = toAllocationRows(lines);
  const lineById = new Map(lines.map((line) => [line.shipmentRequestLineId, line]));

  const columns: Column<ShipmentLineAllocationRow>[] = [
    {
      key: 'lot',
      header: (
        <>
          {t.fields.lot}
          <span className="required-mark" aria-hidden="true">
            {' *'}
          </span>
        </>
      ),
      align: 'center',
      render: (row) => {
        if (row.isPlaceholder) return t.values.noAllocations;

        const candidates = lotCandidates[row.itemId];
        const options = (candidates?.items ?? []).map((lot) => ({
          value: String(lot.lotId),
          label: lot.held ? `${lot.lotNo}${t.values.heldSuffix}` : lot.lotNo,
          disabled: lot.held,
        }));

        return (
          <Select
            aria-label={`${t.fields.lot} · ${t.fields.line} ${String(row.lineNo)}`}
            placeholder={t.lotSelectPlaceholder}
            aria-required="true"
            disabled={candidates?.isLoading ?? true}
            options={options}
            value={row.lotId === null ? null : String(row.lotId)}
            onChange={(value) => {
              onSetAllocationLot(row.shipmentRequestLineId, row.draftId, Number(value));
            }}
          />
        );
      },
    },
    {
      key: 'qty',
      header: (
        <>
          {t.fields.qty}
          <span className="required-mark" aria-hidden="true">
            {' *'}
          </span>
        </>
      ),
      align: 'center',
      render: (row) =>
        row.isPlaceholder ? null : (
          <TextField
            aria-label={`${t.fields.qty} · ${t.fields.line} ${String(row.lineNo)}`}
            aria-required="true"
            type="number"
            min="0"
            value={row.qty}
            onChange={(event) => {
              onSetAllocationQty(row.shipmentRequestLineId, row.draftId, event.target.value);
            }}
          />
        ),
    },
    {
      key: 'manage',
      header: t.fields.manage,
      align: 'center',
      render: (row) =>
        row.isPlaceholder ? null : (
          <IconButton
            icon="delete"
            size="sm"
            variant="standard"
            aria-label={t.actions.removeLot}
            onClick={() => {
              onRemoveAllocation(row.shipmentRequestLineId, row.draftId);
            }}
          />
        ),
    },
  ];

  if (lines.length === 0) {
    return (
      <section className="pane" aria-label={messages.shipmentProcessing.panes.lines}>
        <EmptyState size="sm" title={messages.shipmentProcessing.detail.unavailable} />
      </section>
    );
  }

  return (
    <section className="pane" aria-label={messages.shipmentProcessing.panes.lines}>
      <div className="wide-table">
        <Table
          density="compact"
          columns={columns}
          rows={rows}
          getRowId={(row) => row.rowKey}
          sort={null}
          groupBy={(row) => String(row.shipmentRequestLineId)}
          renderGroupHeader={(groupKey) => {
            const line = lineById.get(Number(groupKey));
            if (line === undefined) return groupKey;

            const issues = lineAllocationIssues(line);

            return (
              <div>
                <span>
                  {t.fields.line} {line.lineNo} · {t.values.itemLabel(line.itemId)} ·{' '}
                  {t.fields.requestedQty} {line.requestedQty} / {t.fields.allocatedQty}{' '}
                  {line.allocatedQty} / {t.fields.pickedQty} {line.pickedQty}
                </span>
                <div className="field-cell">
                  <TextField
                    label={t.fields.shippedQty}
                    required
                    type="number"
                    min="0"
                    value={line.shippedQty}
                    onChange={(event) => {
                      onSetShippedQty(line.shipmentRequestLineId, event.target.value);
                    }}
                  />
                </div>
                <button
                  type="button"
                  className="link-cell"
                  onClick={() => {
                    onAddAllocation(line.shipmentRequestLineId);
                  }}
                >
                  {t.actions.addLot}
                </button>
                {issues.length > 0 ? (
                  <p className="field-note">{issues.map((issue) => t.issues[issue]).join(' ')}</p>
                ) : null}
              </div>
            );
          }}
          empty={<EmptyState size="sm" title={t.values.noAllocations} />}
        />
      </div>
    </section>
  );
};
