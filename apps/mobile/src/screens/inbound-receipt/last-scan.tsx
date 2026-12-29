import { Icon, IconButton } from '@crefle/web-ui';
import type { InboundLotDetail } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { Button } from '../../patterns/button';
import { parseMaterialLotNo } from '../../patterns/material-lot-no';
import { qtyNumber, qtyText } from './lot-format';
import type { ScanLine } from './receipt';
import { gapText } from './receive-confirm';
import '../../patterns/scan-result.css';
import { FitName } from '../../patterns/fit-name';

const t = messages.inboundReceipt;

export interface LastScanProps {
  line: ScanLine;
  detail: InboundLotDetail | undefined;
  canUndo: boolean;
  onUndo: () => void;
  onDismiss: () => void;
}

export const LastScan = ({ line, detail, canUndo, onUndo, onDismiss }: LastScanProps) => {
  const close = (
    <IconButton
      className="last-scan__close"
      icon="close"
      size="sm"
      aria-label={t.last.dismiss}
      onClick={onDismiss}
    />
  );

  if (line.kind === 'ok') {
    const parsed = parseMaterialLotNo(line.lotNo);
    const itemCode = detail?.itemCode ?? parsed?.itemCode ?? null;
    const uom = detail?.uomCode ?? '';

    return (
      <section
        className="last-scan"
        data-kind="ok"
        data-over={line.overQty > 0 || line.labelShort !== null || line.labelOver !== null}
        aria-label={t.last.ok}
      >
        <p className="last-scan__bar">
          <Icon name="check_circle" size={20} />
          <span>{t.last.ok}</span>
          {line.overQty > 0 ? (
            <span className="last-scan__tag">{t.last.over(qtyText(line.overQty, uom))}</span>
          ) : null}
          <Button
            className="last-scan__undo"
            variant="outlined"
            size="sm"
            aria-label={t.last.undoLabel(line.lotNo)}
            disabled={!canUndo}
            onClick={onUndo}
          >
            {t.last.undo}
          </Button>
          {close}
        </p>
        <div className="last-scan__body">
          {itemCode === null ? null : <p className="last-scan__code">{itemCode}</p>}
          <p className="last-scan__name">
            {detail === undefined ? t.last.loading : <FitName text={detail.itemName} min={13} />}
          </p>
          {line.qty === null ? null : (
            <p className="last-scan__qty">
              {qtyNumber(line.qty)}
              <small>{uom}</small>
              {line.boxCount === null ? null : (
                <span className="last-scan__boxes">{t.last.boxes(qtyNumber(line.boxCount))}</span>
              )}
            </p>
          )}
          {line.labelShort === null ? null : (
            <p className="last-scan__gap">{t.last.short(gapText(line.labelShort, uom))}</p>
          )}
          {line.labelOver === null ? null : (
            <p className="last-scan__gap">{t.last.more(gapText(line.labelOver, uom))}</p>
          )}
          <p data-full-lot={line.lotNo} className="last-scan__lot">
            {line.lotNo}
          </p>
          {line.autoClosed ? <p className="last-scan__note">{t.last.autoClosed}</p> : null}
        </div>
      </section>
    );
  }

  if (line.kind === 'duplicate') {
    return (
      <section className="last-scan" data-kind="duplicate" aria-label={t.last.duplicate}>
        <p className="last-scan__bar">
          <Icon name="info" size={20} />
          <span>{t.last.duplicate}</span>
          {close}
        </p>
        <div className="last-scan__body">
          <p data-full-lot={line.lotNo} className="last-scan__why">
            {detail === undefined ? line.lotNo : `${detail.itemCode} ${detail.itemName}`}
          </p>
        </div>
      </section>
    );
  }

  const [title, reason, body] =
    line.kind === 'offline'
      ? [t.last.offline, t.last.offlineBody, null]
      : line.kind === 'closed'
        ? [t.last.closed, t.last.closedBody, null]
        : [t.last.rejected, line.reason, line.body];

  return (
    <section className="last-scan" data-kind={line.kind} aria-label={title}>
      <p className="last-scan__bar">
        <Icon name={line.kind === 'offline' ? 'cloud_off' : 'block'} size={20} />
        <span>{title}</span>
        {close}
      </p>
      <div className="last-scan__body">
        <p className="last-scan__why">{reason}</p>
        {body === null ? null : <p className="last-scan__sub">{body}</p>}
        <p data-full-lot={line.lotNo} className="last-scan__lot">
          {line.lotNo}
        </p>
      </div>
    </section>
  );
};
