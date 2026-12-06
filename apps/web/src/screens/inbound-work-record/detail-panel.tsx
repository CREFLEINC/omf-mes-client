import { AlertBanner, Button, Chip, EmptyState, Icon, Skeleton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useState } from 'react';

import { LoadErrorAlert } from '../../patterns/load-error-banner';
import { AllocationSection } from './allocation-editor';
import type { WorkRecordDetail } from './forward-contract';
import { useWorkRecordDetail } from './queries';
import { formatAt, formatQty, materialLotStatus, reasonOf, viewOf } from './types';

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

/**
 * 고른 입하 LOT 머리 — 입고 관리 상세의 발주 머리와 같은 모양(이름표 + 값 칸, 사용자 지시 2026-12-06).
 * 할 일([최종 마감])은 칸들과 같은 줄의 오른쪽 끝.
 */
const Head = ({ detail, action }: { detail: WorkRecordDetail; action: ReactNode }) => {
  const closedAt = formatAt(detail.receivedClosedAt);
  return (
    <header className="po-board-order-head">
      <div className="po-board-order-title">
        <span className="po-board-order-eyebrow">{td.inboundLot}</span>
        <span className="po-board-order-no">{detail.inboundLotNo}</span>
      </div>
      <dl className="po-board-order-facts">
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
          <dd>{detail.itemCode}</dd>
        </div>
        <div>
          <dt>{td.itemName}</dt>
          <dd>{detail.itemName}</dd>
        </div>
        <div>
          <dt>{td.receivingDate}</dt>
          <dd>{detail.receivingDate}</dd>
        </div>
        <div>
          <dt>{td.receiptClosed}</dt>
          <dd>
            {closedAt === null
              ? td.notClosed
              : `${closedAt}${detail.closedAutomatically ? td.autoClosedSuffix : ''}`}
          </dd>
        </div>
        <div>
          <dt>{td.receivedQty}</dt>
          <dd>
            {td.receivedValue(formatQty(detail.receivedQty), detail.uomCode, detail.lotCount)}
          </dd>
        </div>
        <div>
          <dt>{td.goodsReceivedQty}</dt>
          <dd>
            {formatQty(detail.goodsReceivedQty)} {detail.uomCode}
          </dd>
        </div>
      </dl>
      {action}
    </header>
  );
};

const LotsSection = ({ detail }: { detail: WorkRecordDetail }) => (
  <section className="iwr-section" aria-label={td.lotsLabel}>
    <h3 className="iwr-section-title">{td.lotsTitle(detail.lots.length)}</h3>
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
                <td data-align="center">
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

/**
 * 입하 LOT 상세 — 목록 오른쪽 구획(입고 관리 상세와 같은 짜임 · 사용자 지시 2026-12-06, 종전 오른쪽 덮개 창).
 * 최종 마감이면 읽기 전용(🔒 문구), 진행 중이면 막힘 이유, 마감 승인 대기면 [최종 마감]. 닫기 단추는 없다 — 목록에서 고른 줄을
 * 다시 누르면 고르기가 풀린다. ⛔ 「ERP 구매입고: …」 표시와 [ERP 반영] 흉내는 두지 않는다(#265).
 */
export const DetailPane = ({
  inboundLotId,
  onFinalize,
}: {
  inboundLotId: number | null;
  onFinalize: (detail: WorkRecordDetail) => void;
}) => {
  if (inboundLotId === null) return <EmptyState size="sm" title={td.pickTitle} />;
  /* 고른 건이 바뀌면 편집 상태까지 새로 — 다른 LOT 의 매칭 편집이 남지 않게. */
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

  if (detail.isError)
    return <LoadErrorAlert error={detail.error} onRetry={() => void detail.refetch()} />;
  const data = detail.data;
  if (data === undefined) return <Skeleton variant="rect" height="16rem" />;

  const view = viewOf(data);
  const finalizedAt = formatAt(data.finalizedAt) ?? '—';
  const action =
    view === 'ready' ? (
      <div className="po-board-order-actions">
        <Button
          size="sm"
          disabled={editing}
          leadingIcon={<Icon name="lock" size={16} aria-hidden />}
          onClick={() => onFinalize(data)}
        >
          {td.finalize}
        </Button>
      </div>
    ) : null;

  return (
    <div className="iwr-drawer-body">
      <Head detail={data} action={action} />
      {view === 'final' && (
        <AlertBanner variant="info" icon="lock" className="iwr-lock-banner">
          {data.finalizedByName == null
            ? td.finalizedNoName(finalizedAt)
            : td.finalized(finalizedAt, data.finalizedByName)}
        </AlertBanner>
      )}
      {view === 'prog' && (
        <AlertBanner
          variant="warning"
          icon="hourglass_top"
          title={td.blocked(reasonOf(data, data.finalizeBlockers))}
        />
      )}
      <AllocationSection key={data.versionNo} detail={data} onEditingChange={setEditing} />
      <LotsSection detail={data} />
    </div>
  );
};
