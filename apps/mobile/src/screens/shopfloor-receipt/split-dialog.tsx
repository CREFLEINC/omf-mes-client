import { messages } from '@omf-mes/i18n';

import { ConfirmDialog } from '../../patterns/confirm-dialog';
import { formatPackQty } from '../../patterns/package-qty';
import type { LotTally } from './receipt';

const t = messages.shopfloorReceipt.split;
const SHOWN_LOTS = 3;

export interface SplitRow {
  key: string;
  itemCode: string;
  now: number;
  uomCode: string;
  tally: LotTally;
}

export const SplitDialog = ({
  count,
  total,
  rows,
  uncheckedLots,
  toStaging,
  onBack,
  onProceed,
}: {
  count: number;
  total: number;
  rows: readonly SplitRow[];
  uncheckedLots: readonly string[];
  toStaging: boolean;
  onBack: () => void;
  onProceed: () => void;
}) => (
  <ConfirmDialog
    open
    title={t.title(count)}
    cancelLabel={t.back}
    proceedLabel={t.proceed}
    proceedNote={t.lots(count, total)}
    onCancel={onBack}
    onProceed={onProceed}
  >
    <div className="shopfloor-receipt__batch">
      <table className="shopfloor-receipt__gaps shopfloor-receipt__gaps--split">
        <thead>
          <tr>
            <th scope="col">{t.columns.item}</th>
            <th scope="col">{t.columns.now}</th>
            <th scope="col">{t.columns.total}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ key, itemCode, now, uomCode, tally }) => (
            <tr key={key}>
              <td>{itemCode}</td>
              <td data-none={now === 0}>{`${formatPackQty(now)} ${uomCode}`.trim()}</td>
              <td>{`${String(tally.done)}/${String(tally.total)}`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    <p className="shopfloor-receipt__note">
      <b>
        {t.unchecked(
          uncheckedLots.slice(0, SHOWN_LOTS).join(', '),
          Math.max(0, uncheckedLots.length - SHOWN_LOTS),
        )}
      </b>
    </p>
    <p className="shopfloor-receipt__note">{t.note}</p>
    {toStaging ? (
      <p className="shopfloor-receipt__note">{messages.shopfloorReceipt.batch.toStaging}</p>
    ) : null}
  </ConfirmDialog>
);
