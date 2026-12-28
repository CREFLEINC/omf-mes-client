import { AlertBanner, Button, Checkbox, Chip, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState, type JSX } from 'react';
import { ItemName, ItemSpec } from '../../patterns/item-spec';

import {
  batchBodyOf,
  checkedRowsOf,
  defaultCheckedKeysOf,
  failedIndexOf,
  materialOf,
  planRowsOf,
  type PlanRow,
} from './adjustment-plan-model';
import { adjustmentErrorText, formatQtyNumber } from './final-close-model';
import { useCloseAdjustmentBatchMutation } from './mutations';
import type { WorkOrderFinalClosePreview } from './queries';

const t = messages.workOrderClose.finalClose;
const p = t.plan;

const DetailCell = ({ row }: { row: PlanRow }): JSX.Element => {
  if (row.kind === 'INPUT_CONFIRM') return <>{row.reason ?? ''}</>;
  if (row.stockUnconfirmed)
    return (
      <Chip variant="status" size="sm" status="warning">
        {p.stockUnconfirmed}
      </Chip>
    );
  return <>{p.available(formatQtyNumber(row.availableQty ?? 0))}</>;
};

export interface AdjustmentPlanProps {
  workOrderId: number;
  preview: WorkOrderFinalClosePreview;
}

export const AdjustmentPlan = ({ workOrderId, preview }: AdjustmentPlanProps): JSX.Element => {
  const toast = useToast();
  const plan = preview.adjustmentPlan;
  const rows = planRowsOf(plan);
  const [checked, setChecked] = useState<ReadonlySet<string>>(() => defaultCheckedKeysOf(rows));
  const [sent, setSent] = useState<PlanRow[]>([]);
  const apply = useCloseAdjustmentBatchMutation({
    workOrderId,
    onSuccess: (items) => {
      toast.show({ variant: 'success', description: p.applied(items.length) });
    },
  });
  const chosen = checkedRowsOf(rows, checked);
  const itemCodeOf = (itemId: number): string =>
    materialOf(preview.materials, itemId)?.itemCode ?? '';
  const unitOf = (itemId: number): string => materialOf(preview.materials, itemId)?.uomCode ?? '';
  const toggle = (key: string, on: boolean): void =>
    setChecked((current) => {
      const next = new Set(current);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
  const errorText = (): string | null => {
    const error = apply.error;
    if (error === null) return null;
    const message = adjustmentErrorText(error, p.failed);
    const index = failedIndexOf(error);
    const row = index === null ? undefined : sent[index];
    return row === undefined || index === null
      ? message
      : p.failedRow(index + 1, p.kinds[row.kind], row.lotNo, message);
  };
  const failure = errorText();
  const showUnconfirmedNote = rows.some((row) => row.stockUnconfirmed);

  return (
    <section className="work-order-close-adjust-records work-order-close-plan" aria-label={p.title}>
      <div className="work-order-close-adjust-records-head">
        <h3 className="work-order-close-adjust-records-title">{p.title}</h3>
        {rows.length > 0 && (
          <span className="po-board-list-count">{p.applyCount(rows.length)}</span>
        )}
      </div>
      {failure !== null && <AlertBanner variant="error">{failure}</AlertBanner>}
      {rows.length > 0 && (
        <div className="wide-table work-order-close-table work-order-final-close-table">
          <table>
            <caption className="visually-hidden">{p.title}</caption>
            <thead>
              <tr>
                <th scope="col">
                  <Checkbox
                    aria-label={p.checkAll}
                    checked={chosen.length === rows.length}
                    indeterminate={chosen.length > 0 && chosen.length < rows.length}
                    disabled={apply.isSaving}
                    onChange={(event) =>
                      setChecked(
                        event.target.checked ? new Set(rows.map((row) => row.key)) : new Set(),
                      )
                    }
                  />
                </th>
                <th scope="col">{p.columns.kind}</th>
                <th scope="col">{p.columns.itemCode}</th>
                <th scope="col">{messages.common.itemName}</th>
                <th scope="col">{messages.common.itemSpec}</th>
                <th scope="col">{p.columns.lot}</th>
                <th scope="col" className="is-number">
                  {p.columns.qty}
                </th>
                <th scope="col">{p.columns.detail}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={row.key} data-parity={index % 2 === 0 ? 'odd' : 'even'}>
                  <td data-align="center">
                    <Checkbox
                      aria-label={p.checkRow(p.kinds[row.kind], row.lotNo)}
                      checked={checked.has(row.key)}
                      disabled={apply.isSaving}
                      onChange={(event) => toggle(row.key, event.target.checked)}
                    />
                  </td>
                  <td data-align="center">{p.kinds[row.kind]}</td>
                  <td data-align="start">{itemCodeOf(row.itemId)}</td>
                  <td data-align="start" className="work-order-final-close-name">
                    <ItemName of={{ itemId: row.itemId }} />
                  </td>
                  <td data-align="start" className="work-order-final-close-name">
                    <ItemSpec of={{ itemId: row.itemId }} />
                  </td>
                  <td className="is-mono">{row.lotNo}</td>
                  <td className="is-number" data-align="end">
                    {row.qty === null ? '—' : `${formatQtyNumber(row.qty)} ${unitOf(row.itemId)}`}
                  </td>
                  <td data-align="start">
                    <DetailCell row={row} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {plan.leftovers.length > 0 && (
        <div className="work-order-close-plan-leftovers">
          {plan.leftovers.map((leftover) => (
            <p key={leftover.itemId}>
              <Chip variant="status" size="sm" status="warning">
                {p.leftoverTitle}
              </Chip>{' '}
              {p.leftover(
                itemCodeOf(leftover.itemId),
                formatQtyNumber(leftover.surplusQty),
                leftover.lotCount,
              )}
            </p>
          ))}
          <p className="field-note">{p.leftoverNote}</p>
        </div>
      )}
      {rows.length > 0 && (
        <div className="work-order-close-plan-foot">
          <span className="field-note">
            {showUnconfirmedNote ? `${p.note} ${p.stockUnconfirmedNote}` : p.note}
          </span>
          <Button
            disabled={chosen.length === 0 || apply.isSaving}
            onClick={() => {
              if (apply.isSaving || chosen.length === 0) return;
              setSent(chosen);
              apply.write(batchBodyOf(chosen));
            }}
          >
            {apply.isSaving ? p.applying : `${p.apply} ${p.applyCount(chosen.length)}`}
          </Button>
        </div>
      )}
    </section>
  );
};
