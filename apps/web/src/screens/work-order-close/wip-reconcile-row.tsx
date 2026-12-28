import { AlertBanner, Button, Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { JSX } from 'react';
import { ItemSpecSuffix } from '../../patterns/item-spec';

import { formatQtyNumber, wipDiffOf } from './final-close-model';
import type { WorkOrderWipReconcile } from './queries';

const t = messages.workOrderClose.finalClose;
const w = t.wipReconcile;

export interface WipReconcileTableProps {
  wip: WorkOrderWipReconcile;
  trackingSystem: boolean;
  canWrite: boolean;
  onConfirm: () => void;
}

export const wipOperationText = (wip: WorkOrderWipReconcile): string =>
  [
    String(wip.sourceOperation.operationSeq),
    wip.sourceOperation.processCode,
    wip.sourceOperation.processName,
  ]
    .filter((part) => part !== '')
    .join(' ');

export const WipReconcileTable = ({
  wip,
  trackingSystem,
  canWrite,
  onConfirm,
}: WipReconcileTableProps): JSX.Element => {
  const diff = wipDiffOf(wip);
  const canConfirm = canWrite && wip.target && wip.shortageQty > 0;

  return (
    <section className="work-order-final-close-wip" aria-label={w.title}>
      <h3 className="work-order-close-adjust-records-title">
        {w.title}{' '}
        {!wip.target && (
          <Chip variant="status" size="sm" status="idle">
            {w.notReconciled}
          </Chip>
        )}
      </h3>
      {wip.target && <p className="field-note">{w.lead}</p>}
      <div className="wide-table work-order-close-table work-order-final-close-table">
        <table>
          <caption className="visually-hidden">{w.title}</caption>
          <thead>
            <tr>
              <th scope="col">{w.columns.source}</th>
              <th scope="col" className="is-number">
                {w.columns.produced}
              </th>
              <th scope="col" className="is-number">
                {w.columns.input}
              </th>
              <th scope="col" className="is-number">
                {w.columns.shortage}
              </th>
              <th scope="col">
                <span className="visually-hidden">{w.columns.actions}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr data-parity="odd">
              <td data-align="start">
                <span className="work-order-final-close-item">
                  <span>{wip.itemCode}</span>
                  <span className="field-note">
                    {w.sourceDetail(wip.itemName, wipOperationText(wip), wip.uomCode)}
                    <ItemSpecSuffix of={{ itemCode: wip.itemCode }} />
                  </span>
                </span>
              </td>
              <td className="is-number" data-align="end">
                {formatQtyNumber(wip.producedQty)}
              </td>
              <td className="is-number" data-align="end">
                {formatQtyNumber(wip.wipInputQty)}
              </td>
              <td className="is-number" data-align="end">
                {diff === null ? (
                  '—'
                ) : (
                  <Chip variant="status" size="sm" status={diff.tone}>
                    {diff.text}
                  </Chip>
                )}
              </td>
              <td data-align="center">
                {canConfirm && (
                  <Button size="sm" variant="outlined" onClick={onConfirm}>
                    {w.confirmAction}
                  </Button>
                )}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      {!wip.target && (
        <AlertBanner variant="info">
          {trackingSystem ? w.notTarget.tracking : w.notTarget.legacy}
        </AlertBanner>
      )}
    </section>
  );
};
