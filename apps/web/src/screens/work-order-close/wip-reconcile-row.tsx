import { AlertBanner, Button, Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { JSX } from 'react';

import { formatQtyNumber, wipDiffOf } from './final-close-model';
import type { WorkOrderWipReconcile } from './queries';

const t = messages.workOrderClose.finalClose;
const w = t.wipReconcile;

export interface WipReconcileTableProps {
  wip: WorkOrderWipReconcile;
  /** 연동 W/O 인가 — 대상이 아닐 때 까닭 한 줄을 고른다. */
  trackingSystem: boolean;
  /** [반제품 투입 확인]을 둘지 — 권한(`W-02-05-FINAL`) · 최종 마감 전. 부족이 있을 때만 단추가 선다. */
  canWrite: boolean;
  onConfirm: () => void;
}

/** 앞 공정 「10 P10 가공」. */
export const wipOperationText = (wip: WorkOrderWipReconcile): string =>
  [
    String(wip.sourceOperation.operationSeq),
    wip.sourceOperation.processCode,
    wip.sourceOperation.processName,
  ]
    .filter((part) => part !== '')
    .join(' ');

/**
 * 「반제품 대조」 작은 표(피처 018 FR-008a · 시안 ③ 확정 — 자재 소모 대조표 아래 따로). 앞 공정 반제품(품목 · 공정 ·
 * 단위) · 실적 · 반제품 투입 · 부족, 부족이면 줄 끝에 [반제품 투입 확인]. 숫자는 서버 미리보기 그대로다(셈은 서버 한 곳).
 *
 * - 대상이 아니면(018 배포 전 · 연동) 숫자는 보이되 판정하지 않고 「대조 안 함」 칩 + 까닭 한 줄.
 * - 앞 공정이 없는 W/O(첫 공정 · 외주 앞 공정)는 부르는 쪽이 이 표를 그리지 않는다(`wipReconcile` null).
 */
export const WipReconcileTable = ({
  wip,
  trackingSystem,
  canWrite,
  onConfirm,
}: WipReconcileTableProps): JSX.Element => {
  const diff = wipDiffOf(wip);
  const canConfirm = canWrite && wip.target && wip.shortageQty > 0;

  return (
    <section className="work-order-final-close-wip" aria-label={w.title}>
      <h3 className="work-order-close-adjust-records-title">
        {w.title}{' '}
        {!wip.target && (
          <Chip variant="status" size="sm" status="idle">
            {w.notReconciled}
          </Chip>
        )}
      </h3>
      {wip.target && <p className="field-note">{w.lead}</p>}
      <div className="wide-table work-order-close-table work-order-final-close-table">
        <table>
          <caption className="visually-hidden">{w.title}</caption>
          <thead>
            <tr>
              <th scope="col">{w.columns.source}</th>
              <th scope="col" className="is-number">
                {w.columns.produced}
              </th>
              <th scope="col" className="is-number">
                {w.columns.input}
              </th>
              <th scope="col" className="is-number">
                {w.columns.shortage}
              </th>
              <th scope="col">
                <span className="visually-hidden">{w.columns.actions}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr data-parity="odd">
              <td>
                <span className="work-order-final-close-item">
                  <span>{wip.itemCode}</span>
                  <span className="field-note">
                    {w.sourceDetail(wip.itemName, wipOperationText(wip), wip.uomCode)}
                  </span>
                </span>
              </td>
              <td className="is-number" data-align="end">
                {formatQtyNumber(wip.producedQty)}
              </td>
              <td className="is-number" data-align="end">
                {formatQtyNumber(wip.wipInputQty)}
              </td>
              <td className="is-number" data-align="end">
                {diff === null ? (
                  '—'
                ) : (
                  <Chip variant="status" size="sm" status={diff.tone}>
                    {diff.text}
                  </Chip>
                )}
              </td>
              <td data-align="center">
                {canConfirm && (
                  <Button size="sm" variant="outlined" onClick={onConfirm}>
                    {w.confirmAction}
                  </Button>
                )}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      {!wip.target && (
        <AlertBanner variant="info">
          {trackingSystem ? w.notTarget.tracking : w.notTarget.legacy}
        </AlertBanner>
      )}
    </section>
  );
};
