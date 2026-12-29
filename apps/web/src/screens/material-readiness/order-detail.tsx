import type {
  MaterialReadinessLine,
  MaterialReadinessWorkOrder,
  MaterialReadinessRequestLine,
} from '@omf-mes/api-client';
import { Button, Chip, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { DetailHead } from '../../patterns/detail-head';
import { ListTable } from '../../patterns/list-table';
import { formatBaseQty, formatQty } from '../../patterns/package-qty';
import { formatDay } from '../production-warehouse-replenishment/types';
import {
  lineKey,
  lineStatusText,
  orderRequestLines,
  shortLines,
  statusTone,
  unitPlan,
  unitQty,
} from './model';
import { ReturnPendingChip } from './return-pending-chip';
import { UrgentChip } from './urgent-chip';

const t = messages.materialReadiness;
const td = t.orderDetail;
const tc = t.items.columns;

export interface OrderDetailProps {
  order: MaterialReadinessWorkOrder;
  isSaving: boolean;
  onRequest: (lines: MaterialReadinessRequestLine[]) => void;
}

export const OrderDetail = ({ order, isSaving, onRequest }: OrderDetailProps) => {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const short = shortLines(order);
  const request = orderRequestLines(order, counts);

  const nameCell = (line: MaterialReadinessLine) => (
    <CutHint className="cut-hint-text" text={line.itemName}>
      {line.itemName}
    </CutHint>
  );
  const qty = (
    key: string,
    header: string,
    width: string,
    value: (line: MaterialReadinessLine) => number,
  ): Column<MaterialReadinessLine> => ({
    key,
    header,
    width,
    align: 'center',
    render: (line) => formatQty(value(line)),
  });

  const materialColumns: Column<MaterialReadinessLine>[] = [
    { key: 'code', header: tc.code, width: '112px', render: (line) => line.itemCode },
    { key: 'name', header: tc.name, render: nameCell },
    { key: 'uom', header: tc.uom, width: '48px', align: 'center', render: (line) => line.uomCode },
    {
      key: 'status',
      header: tc.status,
      width: '112px',
      align: 'center',
      render: (line) => (
        <span className="readiness-status">
          <Chip size="sm" status={statusTone(line.statusCode, order.dueCode)}>
            {lineStatusText(line, order.dueCode)}
          </Chip>
          <ReturnPendingChip line={line} />
        </span>
      ),
    },
    qty('shortage', tc.shortage, '68px', (line) => line.shortageQty),
    qty('required', tc.required, '76px', (line) => line.requiredQty),
    qty('lineLeftover', tc.lineLeftover, '112px', (line) => line.lineLeftoverQty),
    qty('stock', tc.stock, '104px', (line) => line.stockQty),
    qty('inTransit', tc.inTransit, '68px', (line) => line.inTransitQty),
    qty('pending', tc.pending, '76px', (line) => line.pendingIssueQty),
  ];

  const requestColumns: Column<MaterialReadinessLine>[] = [
    { key: 'name', header: td.columns.name, render: nameCell },
    {
      key: 'shortage',
      header: td.columns.shortage,
      width: '100px',
      align: 'center',
      render: (line) => formatBaseQty(line.shortageQty, line.uomCode),
    },
    {
      key: 'count',
      header: td.columns.count,
      width: '152px',
      align: 'center',
      render: (line) => {
        const plan = unitPlan(line, line.shortageQty);
        const count = counts[lineKey(line)] ?? plan.suggested;
        const change = (next: number): void =>
          setCounts({
            ...counts,
            [lineKey(line)]: Math.min(Math.max(next, 0), plan.max),
          });
        return (
          <span className="readiness-count" role="group" aria-label={td.countLabel(line.itemName)}>
            <button
              type="button"
              aria-label={td.decrease(line.itemName)}
              disabled={count <= 0}
              onClick={() => change(count - 1)}
            >
              -
            </button>
            <output>{`${formatQty(count)} ${plan.unitName}`}</output>
            <button
              type="button"
              aria-label={td.increase(line.itemName)}
              disabled={count >= plan.max}
              onClick={() => change(count + 1)}
            >
              +
            </button>
          </span>
        );
      },
    },
    {
      key: 'qty',
      header: td.columns.qty,
      width: '104px',
      align: 'center',
      render: (line) => {
        const plan = unitPlan(line, line.shortageQty);
        return formatBaseQty(unitQty(plan, counts[lineKey(line)] ?? plan.suggested), line.uomCode);
      },
    },
    {
      key: 'rest',
      header: td.columns.rest,
      width: '112px',
      align: 'center',
      render: (line) => {
        const plan = unitPlan(line, line.shortageQty);
        const rest = unitQty(plan, counts[lineKey(line)] ?? plan.suggested) - line.shortageQty;
        return (
          <span className={rest < 0 ? 'readiness-short' : undefined}>
            {formatBaseQty(rest, line.uomCode)}
          </span>
        );
      },
    },
  ];

  return (
    <div className="replenishment-detail">
      <div className="replenishment-detail-title">
        <h2 className="pane-title">{`${order.itemName} (${order.itemCode})`}</h2>
        <UrgentChip order={order} />
      </div>
      <DetailHead
        label={td.label}
        cells={[
          { key: 'no', label: td.no, value: order.workOrderNo },
          { key: 'qty', label: td.qty, value: formatBaseQty(order.orderQty, order.uomCode) },
          { key: 'date', label: td.date, value: formatDay(order.productionDate) },
          { key: 'due', label: td.due, value: formatDay(order.arrivalDueDate) },
        ]}
      />
      <h3 className="subsection-title">{td.materials}</h3>
      <ListTable
        label={td.materials}
        storageKey="omf-mes:material-readiness:columns:order-lines"
        columns={materialColumns}
        rows={order.lines}
        getRowId={lineKey}
      />
      <p className="field-note readiness-note">{td.note}</p>
      {short.length > 0 && (
        <>
          <div className="replenishment-detail-title">
            <h3 className="subsection-title">{td.requestTitle}</h3>
            <span className="replenishment-detail-actions">
              <Button
                size="sm"
                variant="outlined"
                disabled={isSaving || request.length === 0}
                onClick={() => onRequest(request)}
              >
                {td.request}
              </Button>
            </span>
          </div>
          <ListTable
            label={td.requestTitle}
            storageKey="omf-mes:material-readiness:columns:order-request"
            columns={requestColumns}
            rows={short}
            getRowId={lineKey}
          />
          {short
            .filter((line) => line.materialWarehouseQty < line.shortageQty)
            .map((line) => (
              <p key={lineKey(line)} className="field-note readiness-note readiness-short">
                {td.materialShort(
                  line.itemName,
                  formatBaseQty(line.materialWarehouseQty, line.uomCode),
                )}
              </p>
            ))}
        </>
      )}
    </div>
  );
};
