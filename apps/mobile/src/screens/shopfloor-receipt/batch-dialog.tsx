import { messages } from '@omf-mes/i18n';

import { ConfirmDialog } from '../../patterns/confirm-dialog';
import { useItemLabels } from '../../patterns/masters';
import { hasUnplaced, type CheckedReceipt, type LeftReceipts } from './batch';

const t = messages.shopfloorReceipt.batch;

export const cartNameOf = ({ target }: CheckedReceipt): string =>
  target.cartNo === null ? target.goodsIssueNo : t.cart(target.cartNo);

export const BatchDialog = ({
  receipts,
  left,
  sending,
  onBack,
  onProceed,
}: {
  receipts: readonly CheckedReceipt[];
  left: LeftReceipts;
  sending: boolean;
  onBack: () => void;
  onProceed: () => void;
}) => {
  const items = useItemLabels(
    receipts.flatMap((receipt) => receipt.lines.slice(0, 1).map((line) => line.itemId)),
  );

  return (
    <ConfirmDialog
      open
      title={t.title(receipts.length)}
      cancelLabel={t.back}
      cancelDisabled={sending}
      proceedLabel={sending ? t.sending : t.submit}
      proceedDisabled={sending}
      onCancel={() => {
        if (!sending) onBack();
      }}
      onProceed={onProceed}
    >
      <div className="shopfloor-receipt__batch">
        <table className="shopfloor-receipt__gaps">
          <thead>
            <tr>
              <th scope="col">{t.columns.cart}</th>
              <th scope="col">{t.columns.item}</th>
              <th scope="col">{t.columns.lots}</th>
            </tr>
          </thead>
          <tbody>
            {receipts.map((receipt) => {
              const [lead] = receipt.lines;
              const settled = receipt.target.settledLots ?? 0;
              const others = new Set(receipt.lines.map((line) => line.itemId)).size - 1;

              return (
                <tr key={receipt.goodsIssueId}>
                  <td>{receipt.target.cartNo === null ? t.noCart : cartNameOf(receipt)}</td>
                  <td>
                    <b>{lead === undefined ? '' : items.get(lead.itemId)?.itemCode}</b>
                    {others > 0 ? ` ${messages.shopfloorReceipt.waiting.moreItems(others)}` : null}
                  </td>
                  <td>{`${String(settled + receipt.lines.length)}/${String(settled + receipt.target.lineCount)}`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {receipts.some(hasUnplaced) ? <p className="shopfloor-receipt__note">{t.toStaging}</p> : null}
      {left.unfinished > 0 ? (
        <p className="shopfloor-receipt__note">{t.unfinished(left.unfinished)}</p>
      ) : null}
      {left.short > 0 ? <p className="shopfloor-receipt__note">{t.short(left.short)}</p> : null}
    </ConfirmDialog>
  );
};
