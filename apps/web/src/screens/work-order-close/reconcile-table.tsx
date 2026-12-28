import { Button, Chip, IconButton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { Fragment, useState, type JSX } from 'react';

import type { AdjustTarget } from './adjustment-dialog';
import {
  fillQtyOf,
  formatQtyNumber,
  isExpandedByDefault,
  judgementOf,
  lotsOfMaterial,
} from './final-close-model';
import { CutHint } from '../../patterns/cut-hint';
import { ItemSpec } from '../../patterns/item-spec';
import { LotReviewTable } from './lot-review-table';
import type { WorkOrderFinalClosePreview, WorkOrderFinalClosePreviewMaterial } from './queries';

const t = messages.workOrderClose.finalClose;
const BASE_COLUMN_COUNT = 11;

const qty = (value: number | null): string => (value === null ? '—' : formatQtyNumber(value));

export interface ReconcileTableProps {
  preview: WorkOrderFinalClosePreview;
  canWrite: boolean;
  onAction: (target: AdjustTarget) => void;
}

export const ReconcileTable = ({
  preview,
  canWrite,
  onAction,
}: ReconcileTableProps): JSX.Element => {
  const [toggled, setToggled] = useState<ReadonlySet<number>>(new Set());
  const showTransfer = preview.materials.some(
    (material) => material.transferredInQty > 0 || material.transferredOutQty > 0,
  );
  const fillOf = (material: WorkOrderFinalClosePreviewMaterial): number | null =>
    canWrite && material.judgement !== 'NOT_RECONCILED' ? fillQtyOf(material) : null;
  const showActions = preview.materials.some((material) => fillOf(material) !== null);
  const columnCount = BASE_COLUMN_COUNT + (showTransfer ? 2 : 0) + (showActions ? 1 : 0);
  const expanded = (material: WorkOrderFinalClosePreviewMaterial): boolean =>
    isExpandedByDefault(material, preview.lots) !== toggled.has(material.itemId);
  const toggle = (itemId: number): void =>
    setToggled((current) => {
      const next = new Set(current);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });

  return (
    <div className="wide-table work-order-close-table work-order-final-close-table">
      <table>
        <caption className="visually-hidden">{t.pane}</caption>
        <thead>
          <tr>
            {showActions && <th scope="col">{t.lotColumns.actions}</th>}
            <th scope="col">{t.columns.itemCode}</th>
            <th scope="col">{t.columns.itemName}</th>
            <th scope="col">{messages.common.itemSpec}</th>
            <th scope="col">{t.columns.unit}</th>
            <th scope="col" className="is-number">
              {t.columns.expected}
            </th>
            <th scope="col" className="is-number">
              {t.columns.issued}
            </th>
            {showTransfer && (
              <>
                <th scope="col" className="is-number">
                  {t.columns.transferredIn}
                </th>
                <th scope="col" className="is-number">
                  {t.columns.transferredOut}
                </th>
              </>
            )}
            <th scope="col" className="is-number">
              {t.columns.returned}
            </th>
            <th scope="col" className="is-number">
              {t.columns.scrapped}
            </th>
            <th scope="col" className="is-number">
              {t.columns.filled}
            </th>
            <th scope="col" className="is-number">
              {t.columns.actual}
            </th>
            <th scope="col" className="is-number">
              {t.columns.diff}
            </th>
          </tr>
        </thead>
        <tbody>
          {preview.materials.map((material, index) => {
            const parity = index % 2 === 0 ? 'odd' : 'even';
            if (material.judgement === 'NOT_RECONCILED')
              return (
                <tr key={material.itemId} data-parity={parity}>
                  {showActions && <td />}
                  <td data-align="start">{material.itemCode}</td>
                  <td data-align="start" className="work-order-final-close-name">
                    <CutHint className="cut-hint-text" text={material.itemName}>
                      {material.itemName}
                    </CutHint>
                  </td>
                  <td data-align="start" className="work-order-final-close-name">
                    <ItemSpec of={{ itemId: material.itemId }} />
                  </td>
                  <td>{material.uomCode}</td>
                  <td colSpan={columnCount - 4 - (showActions ? 1 : 0)} data-align="center">
                    <Chip variant="status" size="sm" status="idle">
                      {t.judgements.NOT_RECONCILED}
                    </Chip>
                  </td>
                </tr>
              );
            const lots = lotsOfMaterial(preview.lots, material.itemId);
            const open = expanded(material);
            const judgement = judgementOf(material);
            const fill = fillOf(material);
            return (
              <Fragment key={material.itemId}>
                <tr data-parity={parity}>
                  {showActions && (
                    <td>
                      {fill !== null && (
                        <Button
                          size="sm"
                          variant="outlined"
                          aria-label={t.rowActions.on(
                            t.rowActions.fill(formatQtyNumber(fill)),
                            material.itemCode,
                          )}
                          onClick={() => onAction({ kind: 'FILL', material, shortageQty: fill })}
                        >
                          {t.rowActions.fill(formatQtyNumber(fill))}
                        </Button>
                      )}
                    </td>
                  )}
                  <td data-align="start">
                    <span className="work-order-final-close-item-row">
                      {lots.length > 0 && (
                        <IconButton
                          size="sm"
                          variant="standard"
                          icon={open ? 'expand_more' : 'chevron_right'}
                          aria-expanded={open}
                          aria-label={
                            open
                              ? t.toggle.collapse(material.itemCode)
                              : t.toggle.expand(material.itemCode)
                          }
                          onClick={() => toggle(material.itemId)}
                        />
                      )}
                      {material.itemCode}
                    </span>
                  </td>
                  <td data-align="start" className="work-order-final-close-name">
                    <CutHint className="cut-hint-text" text={material.itemName}>
                      {material.itemName}
                    </CutHint>
                  </td>
                  <td data-align="start" className="work-order-final-close-name">
                    <ItemSpec of={{ itemId: material.itemId }} />
                  </td>
                  <td>{material.uomCode}</td>
                  <td className="is-number" data-align="end">
                    {qty(material.expectedQty)}
                  </td>
                  <td className="is-number" data-align="end">
                    {qty(material.issuedQty)}
                  </td>
                  {showTransfer && (
                    <>
                      <td className="is-number" data-align="end">
                        {qty(material.transferredInQty)}
                      </td>
                      <td className="is-number" data-align="end">
                        {qty(material.transferredOutQty)}
                      </td>
                    </>
                  )}
                  <td className="is-number" data-align="end">
                    {qty(material.returnedQty)}
                  </td>
                  <td className="is-number" data-align="end">
                    {qty(material.scrappedQty)}
                  </td>
                  <td className="is-number" data-align="end">
                    {qty(material.filledQty)}
                  </td>
                  <td className="is-number" data-align="end">
                    {qty(material.actualQty)}
                  </td>
                  <td className="is-number" data-align="end">
                    <Chip variant="status" size="sm" status={judgement.tone}>
                      {judgement.text}
                    </Chip>
                  </td>
                </tr>
                {open && lots.length > 0 && (
                  <tr className="work-order-final-close-sub">
                    <td colSpan={columnCount}>
                      <LotReviewTable
                        material={material}
                        lots={lots}
                        showTransfer={showTransfer}
                        scanProcess={preview.materialInputScan}
                        canWrite={canWrite}
                        onAction={onAction}
                      />
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
