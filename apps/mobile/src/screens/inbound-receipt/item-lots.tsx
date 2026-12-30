import { Dialog, Icon, IconButton } from '@crefle/web-ui';
import type { InboundLotDetail, InboundLotMaterialLot } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { Button } from '../../patterns/button';
import { DialogNote } from '../../patterns/dialog-note';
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
  onUnregister: (lot: InboundLotMaterialLot) => void;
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
                <th scope="col" className="item-lots__no">
                  {t.lots.columns.no}
                </th>
                <th scope="col">{t.lots.columns.lotNo}</th>
                <th scope="col">{t.lots.columns.qty}</th>
                <th scope="col" className="item-lots__supplier-cell">
                  <span className="item-lots__clip">{t.lots.columns.supplierLot}</span>
                </th>
                {receiving ? <th scope="col" aria-label={t.lots.unregister} /> : null}
              </tr>
            </thead>
            <tbody>
              {lots.map((lot, index) => (
                <tr key={lot.lotId}>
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
                  {receiving ? (
                    <td className="lot-table__x">
                      <IconButton
                        icon="close"
                        size="md"
                        aria-label={t.lots.unregister}
                        disabled={!editable}
                        onClick={() => {
                          onUnregister(lot);
                        }}
                      />
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {receiving ? (
          <>
            <Button
              variant="outlined"
              className="item-lots__close"
              disabled={closeLock !== null || closing}
              loading={closing}
              aria-describedby={closeLock === null ? undefined : lockId}
              onClick={onCloseItem}
            >
              {t.close.one(detail.lotCount)}
            </Button>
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
      <p role="status">{t.lots.loading}</p>
    ) : (
      <DialogNote tone="error" title={failure}>
        <Button variant="outlined" size="lg" onClick={onRetry}>
          {t.tally.retry}
        </Button>
      </DialogNote>
    )}
  </Dialog>
);
