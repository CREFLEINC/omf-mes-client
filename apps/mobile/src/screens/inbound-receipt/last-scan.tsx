import type { InboundLotDetail } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { Button } from '../../patterns/button';
import { parseMaterialLotNo } from '../../patterns/material-lot-no';
import { WorkCard, type WorkStatus } from '../../patterns/work-card';
import { qtyNumber, qtyText } from './lot-format';
import type { ScanLine } from './receipt';

const t = messages.inboundReceipt;

export type ScanOutcome =
  | { kind: 'failure'; text: string }
  | { kind: 'notice'; text: string }
  | { kind: 'line'; line: ScanLine }
  | { kind: 'idle' };

export interface LastScanProps {
  outcome: ScanOutcome;
  detail: InboundLotDetail | undefined;
  canUndo: boolean;
  onUndo: () => void;
}

const StatusOnly = ({ status, label }: { status: WorkStatus; label: string }) => (
  <WorkCard label={label} status={status} item={null} />
);

const ItemCard = ({
  status,
  label,
  lotNo,
  detail,
  qty,
  known = false,
  action,
}: {
  status: WorkStatus;
  label: string;
  lotNo: string;
  detail: InboundLotDetail | undefined;
  qty: number | null;
  known?: boolean;
  action?: ReactNode;
}) => (
  <WorkCard
    label={label}
    status={status}
    action={action}
    item={{
      code: detail?.itemCode ?? parseMaterialLotNo(lotNo)?.itemCode ?? lotNo,
      name: detail?.itemName ?? t.last.loading,
      place: detail?.supplierName,
    }}
  >
    <p className="work-card__total" data-idle={known}>
      {qty === null ? null : (
        <>
          <strong>{qtyNumber(qty)}</strong>
          <span>{detail?.uomCode}</span>
        </>
      )}
    </p>
  </WorkCard>
);

const ReasonCard = ({
  status,
  label,
  lotNo,
  reason,
  body,
}: {
  status: WorkStatus;
  label: string;
  lotNo: string;
  reason: string;
  body: string | null;
}) => (
  <WorkCard label={label} status={status} item={null}>
    <div className="receive-card__reason">
      <p>
        <strong>{reason}</strong>
      </p>
      {body === null ? null : <p>{body}</p>}
      <p data-full-lot={lotNo} className="receive-card__lot">
        {lotNo}
      </p>
    </div>
  </WorkCard>
);

const LineCard = ({
  line,
  detail,
  canUndo,
  onUndo,
}: Omit<LastScanProps, 'outcome'> & { line: ScanLine }) => {
  switch (line.kind) {
    case 'ok':
      return (
        <ItemCard
          label={t.last.ok}
          status={{
            tone: line.overQty > 0 ? 'warning' : 'success',
            title: t.last.ok,
            details: [
              line.overQty > 0 ? t.last.over(qtyText(line.overQty, detail?.uomCode ?? '')) : null,
              line.autoClosed ? t.last.autoClosed : null,
            ],
          }}
          lotNo={line.lotNo}
          detail={detail}
          qty={line.qty}
          action={
            <Button
              className="receive-card__undo"
              variant="outlined"
              size="sm"
              aria-label={t.last.undoLabel(line.lotNo)}
              disabled={!canUndo}
              onClick={onUndo}
            >
              {t.last.undo}
            </Button>
          }
        />
      );
    case 'duplicate':
      return (
        <ItemCard
          label={t.last.duplicate}
          status={{ tone: 'warning', title: t.last.duplicate }}
          lotNo={line.lotNo}
          detail={detail}
          qty={detail?.lots.find((lot) => lot.lotNo === line.lotNo)?.lotQty ?? null}
          known
        />
      );
    case 'offline':
      return (
        <ReasonCard
          label={t.last.offline}
          status={{ tone: 'warning', title: t.last.offline }}
          lotNo={line.lotNo}
          reason={t.last.offlineBody}
          body={null}
        />
      );
    case 'closed':
      return (
        <ReasonCard
          label={t.last.closed}
          status={{ tone: 'error', title: t.last.closed }}
          lotNo={line.lotNo}
          reason={t.last.closedBody}
          body={null}
        />
      );
    case 'reject':
      return (
        <ReasonCard
          label={t.last.rejected}
          status={{ tone: 'error', title: t.last.rejected }}
          lotNo={line.lotNo}
          reason={line.reason}
          body={line.body}
        />
      );
  }
};

export const LastScan = ({ outcome, ...rest }: LastScanProps) => {
  switch (outcome.kind) {
    case 'failure':
      return <StatusOnly label={outcome.text} status={{ tone: 'error', title: outcome.text }} />;
    case 'notice':
      return <StatusOnly label={outcome.text} status={{ tone: 'success', title: outcome.text }} />;
    case 'idle':
      return <StatusOnly label={t.scan.prompt} status={{ tone: 'idle', title: t.scan.prompt }} />;
    case 'line':
      return <LineCard line={outcome.line} {...rest} />;
  }
};
