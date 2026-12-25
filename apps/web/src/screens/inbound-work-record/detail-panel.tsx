import { AlertBanner, Button, Chip, EmptyState, Icon, Skeleton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useId, useState } from 'react';

import { ItemSpecEntry } from '../../patterns/item-spec';
import { LoadErrorAlert } from '../../patterns/load-error-banner';
import { AllocationSection } from './allocation-editor';
import type { WorkRecordDetail } from './forward-contract';
import { useWorkRecordDetail } from './queries';
import { ReplacementSection } from './replacement-editor';
import {
  allocatedQtyOf,
  formatAt,
  formatQty,
  materialLotStatus,
  reasonOf,
  viewOf,
  withoutPoQtyOf,
} from './types';

const t = messages.inboundWorkRecord;
const td = t.detail;

const StatusChips = ({ detail }: { detail: WorkRecordDetail }) => {
  const view = viewOf(detail);
  return (
    <span className="iwr-chips">
      {view === 'final' ? (
        <Chip size="sm" status="idle" leadingIcon={<Icon name="lock" size={14} aria-hidden />}>
          {td.status.final}
        </Chip>
      ) : view === 'ready' ? (
        <Chip size="sm" status="success">
          {td.status.ready}
        </Chip>
      ) : (
        <Chip size="sm" status="warning">
          {td.status.prog}
        </Chip>
      )}
      {detail.closedAutomatically && (
        <Chip size="sm" status="idle">
          {t.list.autoClosed}
        </Chip>
      )}
    </span>
  );
};

const Head = ({ detail }: { detail: WorkRecordDetail }) => {
  const closedAt = formatAt(detail.receivedClosedAt);
  return (
    <div className="bom-parent-box inbound-head iwr-head">
      <dl className="bom-parent-grid" aria-label={td.inboundLot}>
        <div>
          <dt>{td.inboundLot}</dt>
          <dd>{detail.inboundLotNo}</dd>
        </div>
        <div>
          <dt>{td.statusLabel}</dt>
          <dd>
            <StatusChips detail={detail} />
          </dd>
        </div>
        <div>
          <dt>{td.supplier}</dt>
          <dd>{detail.supplierName}</dd>
        </div>
        <div>
          <dt>{td.itemCode}</dt>
          <dd className="bom-tree-code">{detail.itemCode}</dd>
        </div>
        <div data-wide className="inbound-head-full">
          <dt>{td.itemName}</dt>
          <dd>{detail.itemName}</dd>
        </div>
        <ItemSpecEntry of={{ itemCode: detail.itemCode }} data-wide className="inbound-head-full" />
        <div>
          <dt>{td.receivingDate}</dt>
          <dd>{detail.receivingDate}</dd>
        </div>
        <div data-wide>
          <dt>{td.receiptClosed}</dt>
          <dd>
            {closedAt === null
              ? td.notClosed
              : `${closedAt}${detail.closedAutomatically ? td.autoClosedSuffix : ''}`}
          </dd>
        </div>
      </dl>
    </div>
  );
};

const CheckLine = ({ detail, action }: { detail: WorkRecordDetail; action: ReactNode }) => {
  const matched = allocatedQtyOf(detail);
  const returned = detail.returnedQty ?? 0;
  const withoutPo = withoutPoQtyOf(detail);
  const matchedOk = detail.unallocatedQty <= 0;
  const goodsOk = detail.goodsReceivedQty === detail.receivedQty;
  const ok = matchedOk && goodsOk;
  return (
    <div
      className="iwr-check"
      role="group"
      aria-label={td.check.label}
      data-state={ok ? 'ok' : 'mismatch'}
    >
      <span className="iwr-check-state">
        <Icon name={ok ? 'check_circle' : 'error'} size={20} aria-hidden />
        {ok ? td.check.ok : td.check.mismatch}
      </span>
      <span>
        {td.check.received} <strong>{formatQty(detail.receivedQty)}</strong>
      </span>
      <span className="iwr-check-eq" aria-hidden="true">
        {matchedOk ? '=' : '≠'}
      </span>
      <span>
        {td.check.matched}{' '}
        <strong data-invalid={matchedOk ? undefined : true}>{formatQty(matched)}</strong>
      </span>
      {returned > 0 && (
        <span>
          + {td.check.returned} <strong>{formatQty(returned)}</strong>
        </span>
      )}
      {withoutPo > 0 && (
        <span>
          + {td.check.withoutPo} <strong>{formatQty(withoutPo)}</strong>
        </span>
      )}
      <span className="iwr-check-eq" aria-hidden="true">
        {goodsOk ? '=' : '≠'}
      </span>
      <span>
        {td.check.goods}{' '}
        <strong data-invalid={goodsOk ? undefined : true}>
          {formatQty(detail.goodsReceivedQty)}
        </strong>{' '}
        {detail.uomCode}
      </span>
      {detail.unallocatedQty > 0 && (
        <span className="iwr-check-note">
          {td.check.unallocated(formatQty(detail.unallocatedQty))}
        </span>
      )}
      {action}
    </div>
  );
};

const LotsSection = ({ detail }: { detail: WorkRecordDetail }) => (
  <section className="iwr-section" aria-label={td.lotsLabel}>
    <div className="iwr-section-head">
      <h3 className="iwr-section-title">{td.lotsTitle}</h3>
      <span className="iwr-section-count">{td.lotsCount(detail.lots.length)}</span>
    </div>
    <div className="iwr-table-scroll">
      <table className="iwr-table" aria-label={td.lotsLabel}>
        <thead>
          <tr>
            <th scope="col">{td.lotColumns.lotNo}</th>
            <th scope="col" className="is-number">
              {td.lotColumns.qty}
            </th>
            <th scope="col">{td.lotColumns.status}</th>
          </tr>
        </thead>
        <tbody>
          {detail.lots.map((lot) => {
            const status = materialLotStatus(lot, detail.statusCode, detail.finalizeBlockers ?? []);
            return (
              <tr key={lot.lotId}>
                <td className="iwr-code">{lot.lotNo}</td>
                <td className="is-number" data-align="end">
                  {formatQty(lot.lotQty)} <span className="iwr-unit">{detail.uomCode}</span>
                </td>
                <td>
                  <Chip size="sm" status={status.status}>
                    {status.label}
                  </Chip>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  </section>
);

export const DetailPane = ({
  inboundLotId,
  onFinalize,
}: {
  inboundLotId: number | null;
  onFinalize: (detail: WorkRecordDetail) => void;
}) => {
  if (inboundLotId === null) return <EmptyState size="sm" title={td.pickTitle} />;
  return <DetailBody key={inboundLotId} inboundLotId={inboundLotId} onFinalize={onFinalize} />;
};

const DetailBody = ({
  inboundLotId,
  onFinalize,
}: {
  inboundLotId: number;
  onFinalize: (detail: WorkRecordDetail) => void;
}) => {
  const detail = useWorkRecordDetail(inboundLotId);
  const [editing, setEditing] = useState(false);
  const blockedId = useId();

  if (detail.isError)
    return <LoadErrorAlert error={detail.error} onRetry={() => void detail.refetch()} />;
  const data = detail.data;
  if (data === undefined) return <Skeleton variant="rect" height="16rem" />;

  const view = viewOf(data);
  const finalizedAt = formatAt(data.finalizedAt) ?? '—';
  const action =
    view === 'final' ? null : (
      <span className="iwr-check-action">
        <Button
          disabled={view !== 'ready' || editing}
          aria-describedby={view === 'prog' ? blockedId : undefined}
          leadingIcon={<Icon name="lock" size={16} aria-hidden />}
          onClick={() => onFinalize(data)}
        >
          {td.finalize}
        </Button>
      </span>
    );

  return (
    <div className="iwr-drawer-body">
      <Head detail={data} />
      <CheckLine detail={data} action={action} />
      {view === 'final' && (
        <AlertBanner variant="info" icon="lock" className="iwr-lock-banner">
          {data.finalizedByName == null
            ? td.finalizedNoName(finalizedAt)
            : td.finalized(finalizedAt, data.finalizedByName)}
        </AlertBanner>
      )}
      {view === 'prog' && (
        <div id={blockedId}>
          <AlertBanner
            variant="warning"
            icon="hourglass_top"
            title={td.blocked(reasonOf(data, data.finalizeBlockers))}
          />
        </div>
      )}
      {view !== 'final' && data.customsMissing.length > 0 && (
        <AlertBanner variant="warning" title={td.customsTitle}>
          <ul className="iwr-customs-notes">
            {data.customsMissing.map((line) => (
              <li key={line.purchaseOrderLineId}>
                {td.customsLine(line.erpPurchaseOrderNo, line.lineNo, line.itemCode, line.itemName)}
              </li>
            ))}
          </ul>
          <p className="iwr-customs-guide">{td.customsGuide}</p>
        </AlertBanner>
      )}
      <AllocationSection
        key={data.versionNo}
        detail={data}
        editLocked={editing}
        onEditingChange={setEditing}
      />
      <ReplacementSection
        key={`replacement-${String(data.versionNo)}`}
        detail={data}
        editLocked={editing}
        onEditingChange={setEditing}
      />
      <LotsSection detail={data} />
    </div>
  );
};
