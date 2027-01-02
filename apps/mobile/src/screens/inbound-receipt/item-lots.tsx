import { Checkbox, Dialog, Icon } from '@crefle/web-ui';
import type { InboundLotDetail, InboundLotMaterialLot } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { Button } from '../../patterns/button';
import { ConfirmDialog } from '../../patterns/confirm-dialog';
import { DialogNote } from '../../patterns/dialog-note';
import { ListLoading } from '../../patterns/list-loading';
import { isLongLotLabel, listLotNos } from '../../patterns/lot-short-no';
import { packageUnitOf, qtyNumber, qtyText } from './lot-format';
import { isReceiving, receivedLotsOf } from './receipt';
import { Words } from '../../patterns/words';
import '../../patterns/item-sheet.css';

import '../../patterns/lot-table.css';
import '../../patterns/list-box.css';

const t = messages.inboundReceipt;

export interface ItemLotsProps {
  detail: InboundLotDetail;
  editable: boolean;
  closeLock: string | null;
  closing: boolean;
  onUnregister: (lots: InboundLotMaterialLot[]) => void;
  onEditSupplierLot: (lot: InboundLotMaterialLot) => void;
  onCloseItem: () => void;
  onDismiss: () => void;
}

export const ItemLots = ({
  detail,
  editable,
  closeLock,
  closing,
  onUnregister,
  onEditSupplierLot,
  onCloseItem,
  onDismiss,
}: ItemLotsProps) => {
  const lots = receivedLotsOf(detail);
  const shortNos = listLotNos(lots.map((lot) => lot.lotNo));
  const receiving = isReceiving(detail);
  const lockId = useId();
  const [checked, setChecked] = useState<ReadonlySet<number>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const chosen = lots.filter((lot) => checked.has(lot.lotId));
  const allChosen = lots.length > 0 && chosen.length === lots.length;

  const toggle = (lotId: number): void => {
    const next = new Set(checked);
    if (!next.delete(lotId)) next.add(lotId);
    setChecked(next);
  };

  if (confirming && chosen.length > 0) {
    return (
      <ConfirmDialog
        open
        title={t.unregisterDialog.title(chosen.length)}
        cancelLabel={t.unregisterDialog.cancel}
        proceedLabel={t.unregisterDialog.proceed}
        proceedDisabled={!editable}
        onCancel={() => {
          setConfirming(false);
        }}
        onProceed={() => {
          setConfirming(false);
          setChecked(new Set());
          onUnregister(chosen);
        }}
      >
        <p>
          <strong>{detail.itemCode}</strong> <Words text={detail.itemName} />
        </p>
        <p>
          {t.unregisterDialog.body(
            qtyText(
              chosen.reduce((sum, lot) => sum + lot.lotQty, 0),
              detail.uomCode,
            ),
          )}
        </p>
        {allChosen ? <DialogNote tone="warning" title={t.unregisterDialog.last} /> : null}
      </ConfirmDialog>
    );
  }

  return (
    <Dialog open onClose={onDismiss} title={t.lots.title} size="sm" className="item-sheet">
      <section className="item-lots" aria-label={t.lots.label}>
        <dl className="item-lots__head">
          <dt>{t.lots.fields.itemCode}</dt>
          <dd className="item-lots__code">{detail.itemCode}</dd>
          <dt>{t.lots.fields.itemName}</dt>
          <dd className="item-lots__name">
            <Words text={detail.itemName} />
          </dd>
          <dt>{t.lots.fields.supplier}</dt>
          <dd>{detail.supplierName}</dd>
          <dt>{t.lots.fields.received}</dt>
          <dd>{t.lots.summary(detail.lotCount, qtyText(detail.receivedQty, detail.uomCode))}</dd>
        </dl>
        <div className="list-box">
          <table className="lot-table item-lots__table" aria-label={t.lots.label}>
            <thead>
              <tr>
                {receiving ? (
                  <th scope="col" className="item-lots__check">
                    <Checkbox
                      aria-label={t.lots.checkAll}
                      checked={allChosen}
                      indeterminate={chosen.length > 0 && !allChosen}
                      disabled={!editable}
                      onChange={() => {
                        setChecked(allChosen ? new Set() : new Set(lots.map((lot) => lot.lotId)));
                      }}
                    />
                  </th>
                ) : null}
                <th scope="col" className="item-lots__no">
                  {t.lots.columns.no}
                </th>
                <th scope="col">{t.lots.columns.lotNo}</th>
                <th scope="col">{t.lots.columns.qty}</th>
                <th scope="col" className="item-lots__supplier-cell">
                  <span className="item-lots__clip">{t.lots.columns.supplierLot}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {lots.map((lot, index) => (
                <tr
                  key={lot.lotId}
                  data-latest={checked.has(lot.lotId)}
                  onClick={(event) => {
                    if ((event.target as Element).closest('label, button') !== null) return;
                    if (receiving && editable) toggle(lot.lotId);
                  }}
                >
                  {receiving ? (
                    <td className="item-lots__check">
                      <Checkbox
                        aria-label={t.lots.check(lot.lotNo)}
                        checked={checked.has(lot.lotId)}
                        disabled={!editable}
                        onChange={() => {
                          toggle(lot.lotId);
                        }}
                      />
                    </td>
                  ) : null}
                  <td className="item-lots__no">{index + 1}</td>
                  <td
                    data-full-lot={lot.lotNo}
                    data-long={isLongLotLabel(shortNos.get(lot.lotNo) ?? lot.lotNo)}
                    className="lot-table__no"
                  >
                    {shortNos.get(lot.lotNo) ?? lot.lotNo}
                  </td>
                  <td>
                    {qtyNumber(lot.lotQty)}
                    <small className="item-lots__uom">{detail.uomCode}</small>
                    {lot.package === null
                      ? ''
                      : t.lots.package(packageUnitOf(lot.package), lot.package.count)}
                  </td>
                  <td className="item-lots__supplier-cell">
                    <button
                      type="button"
                      className="item-lots__supplier"
                      aria-label={t.lots.editSupplierLot(lot.lotNo)}
                      disabled={!editable}
                      onClick={() => {
                        onEditSupplierLot(lot);
                      }}
                    >
                      <span data-full-lot={lot.supplierLotNo} className="item-lots__supplier-text">
                        {lot.supplierLotNo ?? t.lots.noSupplierLot}
                      </span>
                      {editable ? <Icon name="edit" size={14} /> : null}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {receiving ? (
          <>
            <div className="item-lots__actions">
              <Button
                variant="outlined"
                disabled={!editable || chosen.length === 0}
                note={chosen.length === 0 ? undefined : t.lots.count(chosen.length)}
                onClick={() => {
                  setConfirming(true);
                }}
              >
                {t.lots.unregister}
              </Button>
              <Button
                variant="outlined"
                className="item-lots__close"
                disabled={closeLock !== null || closing}
                loading={closing}
                note={t.lots.count(detail.lotCount)}
                aria-describedby={closeLock === null ? undefined : lockId}
                onClick={onCloseItem}
              >
                {t.close.one}
              </Button>
            </div>
            {closeLock === null ? null : (
              <p id={lockId} className="item-lots__lock">
                {closeLock}
              </p>
            )}
          </>
        ) : (
          <p className="item-lots__lock">{t.tally.closed}</p>
        )}
      </section>
    </Dialog>
  );
};

export const ItemLotsPending = ({
  failure,
  onRetry,
  onDismiss,
}: {
  failure: string | null;
  onRetry: () => void;
  onDismiss: () => void;
}) => (
  <Dialog open onClose={onDismiss} title={t.lots.title} size="sm" className="item-sheet">
    {failure === null ? (
      <ListLoading label={t.lots.loading} rows={3} />
    ) : (
      <DialogNote tone="error" title={failure}>
        <Button variant="outlined" size="lg" onClick={onRetry}>
          {t.tally.retry}
        </Button>
      </DialogNote>
    )}
  </Dialog>
);
