import { AlertBanner, Button, Chip, EmptyState, Icon, Skeleton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useId, useState } from 'react';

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
 * 고른 입하 LOT 머리 — 이름표 | 값 격자 표(품목·BOM 정보 상세와 같은 모양, 사용자 지시 2026-12-06). 수량은 아래 마감
 * 점검 줄(`CheckLine`)이 진다.
 */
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

/**
 * 마감 점검 줄 — 입하 = P/O 매칭 = 입고(사용자 결정 2026-12-06 안 B). 마감해도 되는지를 숫자 셋으로 본다. 어긋나면 노란 바탕에
 * 어긋난 숫자만 빨강, P/O 없음 수량이 있으면 그 수량을 덧붙인다. [최종 마감]은 줄 끝에 선다(부르는 쪽이 넘긴다).
 */
const CheckLine = ({ detail, action }: { detail: WorkRecordDetail; action: ReactNode }) => {
  const matched = detail.receivedQty - Math.max(0, detail.unallocatedQty);
  const matchedOk = matched === detail.receivedQty;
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
  const blockedId = useId();

  if (detail.isError)
    return <LoadErrorAlert error={detail.error} onRetry={() => void detail.refetch()} />;
  const data = detail.data;
  if (data === undefined) return <Skeleton variant="rect" height="16rem" />;

  const view = viewOf(data);
  const finalizedAt = formatAt(data.finalizedAt) ?? '—';
  /* 마감 승인 대기면 [최종 마감], 진행 중이면 꺼진 단추(막힌 이유는 아래 알림), 최종 마감이면 단추 없음. */
  const action =
    view === 'final' ? null : (
      <span className="iwr-check-action">
        <Button
          disabled={view !== 'ready' || editing}
          /* 진행 중이면 꺼진 까닭은 아래 막힘 알림이다(C-4). */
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
      <AllocationSection key={data.versionNo} detail={data} onEditingChange={setEditing} />
      <LotsSection detail={data} />
    </div>
  );
};
