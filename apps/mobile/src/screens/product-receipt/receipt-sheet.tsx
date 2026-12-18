import { Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { Words } from '../../patterns/words';
import type { DraftLine } from './receipt';
import '../../patterns/item-sheet.css';

const t = messages.productReceipt;

interface ReceiptSheetProps {
  line: DraftLine;
  item: { itemCode: string; itemName: string };
  lotNo: string;
  manufacturedAt: string | null;
  expiryDate: string | null;
  onDismiss: () => void;
}

export const ReceiptSheet = ({
  line,
  item,
  lotNo,
  manufacturedAt,
  expiryDate,
  onDismiss,
}: ReceiptSheetProps) => (
  <Dialog open onClose={onDismiss} title={t.sheet.title} size="sm" className="item-sheet">
    <section aria-label={lotNo}>
      <dl className="sheet-facts">
        <dt>{t.sheet.fields.itemCode}</dt>
        <dd className="sheet-facts__code">{item.itemCode}</dd>
        <dt>{t.sheet.fields.itemName}</dt>
        <dd>
          <Words text={item.itemName} />
        </dd>
        <dt>{t.sheet.fields.lot}</dt>
        <dd data-full-lot={lotNo} className="sheet-facts__code receipt-sheet__lot">{lotNo}</dd>
        <dt>{t.sheet.fields.expectedGood}</dt>
        <dd>{String(line.expectedQty)}</dd>
        {manufacturedAt === null ? null : (
          <>
            <dt>{t.sheet.fields.manufactured}</dt>
            <dd>{manufacturedAt.slice(0, 10)}</dd>
          </>
        )}
        {expiryDate === null ? null : (
          <>
            <dt>{t.sheet.fields.expiry}</dt>
            <dd>{expiryDate}</dd>
          </>
        )}
      </dl>
    </section>
  </Dialog>
);
