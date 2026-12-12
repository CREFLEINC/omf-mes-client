import { Button, Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { JSX } from 'react';

import type { AdjustTarget } from './adjustment-dialog';
import {
  formatQtyNumber,
  lotActionsOf,
  needsInputConfirm,
  type LotRowAction,
} from './final-close-model';
import type { IssuedLotRow, WorkOrderFinalClosePreviewMaterial } from './queries';

const t = messages.workOrderClose.finalClose;

const actionLabel: Record<LotRowAction, string> = {
  INPUT_CONFIRM: t.rowActions.inputConfirm,
  FIELD_RETURN: t.rowActions.fieldReturn,
  SCRAP: t.rowActions.scrap,
  PRODUCTION_LOT_RETURN: t.rowActions.lotReturn,
};

export interface LotReviewTableProps {
  material: WorkOrderFinalClosePreviewMaterial;
  lots: readonly IssuedLotRow[];
  scanProcess: boolean;
  showTransfer: boolean;
  canWrite: boolean;
  onAction: (target: AdjustTarget) => void;
}

export const LotReviewTable = ({
  material,
  lots,
  scanProcess,
  showTransfer,
  canWrite,
  onAction,
}: LotReviewTableProps): JSX.Element => (
  <table className="work-order-final-close-lots" aria-label={t.toggle.expand(material.itemCode)}>
    <thead>
      <tr>
        <th scope="col">{t.lotColumns.lot}</th>
        <th scope="col" className="is-number">
          {t.lotColumns.issued}
        </th>
        {showTransfer && (
          <>
            <th scope="col" className="is-number">
              {t.lotColumns.transferredIn}
            </th>
            <th scope="col" className="is-number">
              {t.lotColumns.transferredOut}
            </th>
          </>
        )}
        <th scope="col" className="is-number">
          {t.lotColumns.fieldReturn}
        </th>
        <th scope="col" className="is-number">
          {t.lotColumns.warehouseReturn}
        </th>
        <th scope="col" className="is-number">
          {t.lotColumns.scrapped}
        </th>
        <th scope="col" className="is-number">
          {t.lotColumns.remaining}
        </th>
        {scanProcess && <th scope="col">{t.lotColumns.input}</th>}
        <th scope="col">
          <span className="visually-hidden">{t.lotColumns.actions}</span>
        </th>
      </tr>
    </thead>
    <tbody>
      {lots.map((lot) => {
        const actions = canWrite ? lotActionsOf(lot, material) : [];
        return (
          <tr key={lot.lotId}>
            <td className="is-mono">{lot.lotNo}</td>
            <td className="is-number" data-align="end">
              {formatQtyNumber(lot.issuedQty)}
            </td>
            {showTransfer && (
              <>
                <td className="is-number" data-align="end">
                  {formatQtyNumber(lot.transferredInQty)}
                </td>
                <td className="is-number" data-align="end">
                  {formatQtyNumber(lot.transferredOutQty)}
                </td>
              </>
            )}
            <td className="is-number" data-align="end">
              {formatQtyNumber(lot.fieldReturnQty)}
            </td>
            <td className="is-number" data-align="end">
              {formatQtyNumber(lot.warehouseReturnQty)}
            </td>
            <td className="is-number" data-align="end">
              {formatQtyNumber(lot.scrappedQty)}
            </td>
            <td className="is-number" data-align="end">
              <b>{formatQtyNumber(lot.remainingQty)}</b>
            </td>
            {scanProcess && (
              <td data-align="center">
                <Chip
                  variant="status"
                  size="sm"
                  status={
                    needsInputConfirm(lot)
                      ? 'error'
                      : lot.inputState === 'NONE'
                        ? 'idle'
                        : 'success'
                  }
                >
                  {t.inputStates[lot.inputState]}
                </Chip>
              </td>
            )}
            <td data-align="center">
              <span className="work-order-final-close-acts">
                {actions.map((action) => (
                  <Button
                    key={action}
                    size="sm"
                    variant="outlined"
                    aria-label={t.rowActions.on(actionLabel[action], lot.lotNo)}
                    onClick={() => onAction({ kind: action, lot, material })}
                  >
                    {actionLabel[action]}
                  </Button>
                ))}
              </span>
            </td>
          </tr>
        );
      })}
    </tbody>
  </table>
);
