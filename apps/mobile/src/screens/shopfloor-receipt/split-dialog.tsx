import { messages } from '@omf-mes/i18n';

import { ConfirmDialog } from '../../patterns/confirm-dialog';

const t = messages.shopfloorReceipt.split;

export interface SplitRow {
  key: string;
  itemCode: string;
  itemName: string;
  qty: string;
  unitName: string;
}

const SplitTable = ({
  title,
  rows,
  receiving,
}: {
  title: string;
  rows: readonly SplitRow[];
  receiving: boolean;
}) => (
  <section aria-label={title}>
    <h3 className="shopfloor-receipt__split-title">{title}</h3>
    <div className="list-box">
      <table className="shopfloor-receipt__split-table" data-receiving={receiving}>
        <tbody>
          {rows.map(({ key, itemCode, itemName, qty, unitName }) => (
            <tr key={key}>
              <td>
                <b>{itemCode}</b>
                <span>{itemName}</span>
              </td>
              <td>
                {qty} <small>{unitName}</small>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </section>
);

export const SplitDialog = ({
  count,
  total,
  receiving,
  staying,
  toStaging,
  onBack,
  onProceed,
}: {
  count: number;
  total: number;
  receiving: readonly SplitRow[];
  staying: readonly SplitRow[];
  toStaging: boolean;
  onBack: () => void;
  onProceed: () => void;
}) => (
  <ConfirmDialog
    open
    title={t.title}
    cancelLabel={t.back}
    proceedLabel={t.proceed}
    proceedNote={t.lots(count, total)}
    onCancel={onBack}
    onProceed={onProceed}
  >
    <div className="shopfloor-receipt__batch">
      <SplitTable title={t.receiving(receiving.length)} rows={receiving} receiving />
      <SplitTable title={t.staying(staying.length)} rows={staying} receiving={false} />
    </div>
    {toStaging ? (
      <p className="shopfloor-receipt__note">{messages.shopfloorReceipt.batch.toStaging}</p>
    ) : null}
  </ConfirmDialog>
);
