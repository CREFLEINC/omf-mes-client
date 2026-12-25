import { AlertBanner } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { QrCode } from '@omf-mes/ui';

import { Button } from '../../patterns/button';
import type { ShipmentCompletionBlocker, ShipmentRequest } from './picking';

const t = messages.productPicking;

export const blockerText = (blocker: ShipmentCompletionBlocker): string => {
  switch (blocker.code) {
    case 'PICKING_SHORT':
      return t.blocker.PICKING_SHORT(blocker.lineNo ?? 0);
    case 'SALES_ORDER_LINE_CANCELLED':
      return t.blocker.SALES_ORDER_LINE_CANCELLED(blocker.lineNo ?? 0);
    case 'ALREADY_COMPLETED':
      return t.blocker.ALREADY_COMPLETED;
    default:
      return t.blocker[blocker.code](blocker.lotNo ?? '');
  }
};

export const CodeSheet = ({
  request,
  customerName,
  onClose,
}: {
  request: ShipmentRequest;
  customerName: string | null;
  onClose: () => void;
}) => (
  <div className="picking picking--qr">
    <h2 className="picking__qr-title">{t.qr.title}</h2>
    <QrCode
      className="picking__qr"
      value={request.code}
      size="15.5rem"
      label={t.qr.label(request.shipmentRequestNo)}
    />
    <strong className="picking__qr-no">{request.shipmentRequestNo}</strong>
    <p className="picking__note">{request.code}</p>
    {customerName === null ? null : <p>{customerName}</p>}
    <AlertBanner variant="info" title={t.qr.guide}>
      {t.qr.guideDetail}
    </AlertBanner>
    {request.completionBlockers.length === 0 ? null : (
      <AlertBanner variant="warning" title={t.qr.blockedTitle}>
        <ul className="picking__blockers">
          {request.completionBlockers.map((blocker) => (
            <li
              data-full-lot={blocker.lotNo}
              key={`${blocker.code}-${String(blocker.lineNo)}-${String(blocker.lotNo)}`}
            >
              {blockerText(blocker)}
            </li>
          ))}
        </ul>
      </AlertBanner>
    )}
    <Button className="picking__pick" variant="filled" size="2xl" onClick={onClose}>
      {t.qr.close}
    </Button>
  </div>
);
