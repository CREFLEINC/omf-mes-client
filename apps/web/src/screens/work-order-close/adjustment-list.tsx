import { AlertBanner, Button, Chip, Dialog, SkeletonText, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState, type JSX } from 'react';

import { formatPlantDateTime } from '../../patterns/plant-time';
import { adjustmentErrorText, formatFinalCloseQty } from './final-close-model';
import { useCloseAdjustmentCancelMutation } from './mutations';
import { useWorkOrderCloseAdjustments, type WorkOrderCloseAdjustment } from './queries';

const t = messages.workOrderClose.finalClose;
const r = t.records;

const isCancelled = (record: WorkOrderCloseAdjustment): boolean =>
  record.cancelledAt !== undefined && record.cancelledAt !== null;

const qtyText = (record: WorkOrderCloseAdjustment): string =>
  record.qty === undefined ? '—' : formatFinalCloseQty(record.qty, record.uomCode ?? '');

/** 이관 줄 가운데 이 작업지시가 받은 것 — 받은 이관은 `toWorkOrderId` 가 조회한 작업지시다(방향 칸은 없다). */
const isReceived = (record: WorkOrderCloseAdjustment, workOrderId: number): boolean =>
  record.kind === 'TRANSFER' && record.toWorkOrderId === workOrderId;

const kindText = (record: WorkOrderCloseAdjustment, workOrderId: number): string =>
  isReceived(record, workOrderId) ? r.kindReceived : r.kinds[record.kind];

/** 「사유 · 재고」 칸 — 채움은 재고 차감 여부, 이관은 상대 작업지시, POP 현장 반납은 단말·작업자, 그 밖은 사유. */
const DetailCell = ({
  record,
  workOrderId,
}: {
  record: WorkOrderCloseAdjustment;
  workOrderId: number;
}) => {
  if (record.kind === 'TRANSFER')
    return (
      <>
        {isReceived(record, workOrderId)
          ? r.transferFrom(record.workOrderNo ?? '')
          : r.transferTo(record.toWorkOrderNo ?? '')}
      </>
    );
  if (record.kind === 'FILL') {
    if (record.stockPosted === false)
      return (
        <Chip variant="status" size="sm" status="warning">
          {r.stockUnconfirmed}
        </Chip>
      );
    const location = record.stockLocationName ?? '';
    return <>{location === '' ? r.stockPosted : r.stockPostedAt(location)}</>;
  }
  if (record.terminalKindCode === 'POP')
    return <>{r.pop(record.terminalCode ?? '', record.workerName ?? '')}</>;
  return <>{record.reason ?? ''}</>;
};

const createdText = (record: WorkOrderCloseAdjustment): string =>
  r.createdBy(
    formatPlantDateTime(record.createdAt) ?? '',
    record.terminalKindCode === 'POP' ? '' : (record.createdByName ?? ''),
  );

export interface AdjustmentListProps {
  workOrderId: number;
  /** 등록·취소 단추를 둘지 — `W-02-05-FINAL` 이 있고 최종 마감 전일 때만(FR-025 · FR-026). */
  canWrite: boolean;
}

/**
 * 조정 기록(020 시안 ② 아래) — 등록한 현장 반납(POP 포함)·사용 후 폐기·채움·투입 확인·이관. 취소한 기록은 지우지 않고
 * 「취소됨」으로 남는다. 창고 반납 입고(019)는 여기 없다 — LOT 표 「창고 반납」 칸에만 보인다. 표 아래 이 안내문은 뺐다
 * (사용자 지시 2026-12-10). 표 모양은 마감된 작업지시 목록과 같다(머리 바탕 · 줄무늬 · 제목 옆 건수).
 *
 * ⭐ 이관은 이 작업지시가 이관한 것과 이관 받은 것이 함께 온다(서버 #1325). 이관 받은 줄의 취소는 보낸 작업지시 쪽
 *    기록이라, 취소 요청은 줄의 `workOrderId`(보낸 작업지시)로 보낸다.
 */
export const AdjustmentList = ({ workOrderId, canWrite }: AdjustmentListProps): JSX.Element => {
  const records = useWorkOrderCloseAdjustments(workOrderId);
  const [cancelling, setCancelling] = useState<WorkOrderCloseAdjustment | null>(null);
  const items = records.data ?? [];

  return (
    <section className="work-order-close-adjust-records" aria-label={r.title}>
      <div className="work-order-close-adjust-records-head">
        <h3 className="work-order-close-adjust-records-title">{r.title}</h3>
        {records.data !== undefined && (
          <span className="po-board-list-count">{r.count(items.length)}</span>
        )}
      </div>
      {records.data === undefined ? (
        records.isError ? (
          <AlertBanner
            variant="error"
            action={<Button onClick={() => void records.refetch()}>{messages.common.retry}</Button>}
          >
            {r.loadFailed}
          </AlertBanner>
        ) : (
          <div role="status" aria-label={r.loading}>
            <SkeletonText lines={2} />
          </div>
        )
      ) : items.length === 0 ? (
        <p className="field-note">{r.empty}</p>
      ) : (
        <div className="wide-table work-order-close-table work-order-final-close-table">
          <table>
            <thead>
              <tr>
                <th scope="col">{r.columns.kind}</th>
                <th scope="col">{r.columns.lot}</th>
                <th scope="col" className="is-number">
                  {r.columns.qty}
                </th>
                <th scope="col">{r.columns.detail}</th>
                <th scope="col">{r.columns.created}</th>
                <th scope="col">
                  <span className="visually-hidden">{r.columns.actions}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((record, index) => {
                const cancelled = isCancelled(record);
                return (
                  <tr
                    key={record.adjustmentId}
                    className={cancelled ? 'is-cancelled' : undefined}
                    data-parity={index % 2 === 0 ? 'odd' : 'even'}
                  >
                    <td data-align="center">{kindText(record, workOrderId)}</td>
                    <td className="is-mono">{record.lotNo}</td>
                    <td className="is-number" data-align="end">
                      {qtyText(record)}
                    </td>
                    <td>
                      <DetailCell record={record} workOrderId={workOrderId} />
                    </td>
                    <td data-align="center">{createdText(record)}</td>
                    <td data-align="center">
                      {cancelled ? (
                        <Chip variant="status" size="sm" status="idle">
                          {r.cancelled}
                        </Chip>
                      ) : canWrite ? (
                        <Button
                          size="sm"
                          variant="outlined"
                          aria-label={r.cancelOf(kindText(record, workOrderId), record.lotNo)}
                          onClick={() => setCancelling(record)}
                        >
                          {r.cancel}
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {cancelling !== null && (
        <CancelRecordDialog
          workOrderId={cancelling.workOrderId}
          record={cancelling}
          onClose={() => setCancelling(null)}
        />
      )}
    </section>
  );
};

const c = t.adjust.cancelRecord;

/** 기록 취소 확인(020 시안 ③ 「기록 취소」) — 채움 차감이면 재고를 되돌린다(역전기). */
const CancelRecordDialog = ({
  workOrderId,
  record,
  onClose,
}: {
  workOrderId: number;
  record: WorkOrderCloseAdjustment;
  onClose: () => void;
}) => {
  const toast = useToast();
  const cancel = useCloseAdjustmentCancelMutation({
    workOrderId,
    onSuccess: () => {
      toast.show({
        variant: 'success',
        description: t.adjust.cancelled(r.kinds[record.kind], record.lotNo),
      });
      onClose();
    },
  });
  const kind = r.kinds[record.kind];
  return (
    <Dialog
      className="dialog-icon-cancel"
      open
      size="sm"
      role="alertdialog"
      title={c.title(kind)}
      closeOnBackdropClick={false}
      onClose={() => {
        if (!cancel.isSaving) onClose();
      }}
      footer={
        <>
          <Button variant="outlined" disabled={cancel.isSaving} onClick={onClose}>
            {c.close}
          </Button>
          <Button
            loading={cancel.isSaving}
            onClick={() => cancel.write({ adjustmentId: record.adjustmentId })}
          >
            {c.confirm}
          </Button>
        </>
      }
    >
      {cancel.error !== null && (
        <AlertBanner variant="error">{adjustmentErrorText(cancel.error, c.failed)}</AlertBanner>
      )}
      <p>{`${record.lotNo} ${qtyText(record)} ${createdText(record)}`}</p>
      {record.kind === 'FILL' && (
        <p className="field-note">
          {record.stockPosted === true ? c.fillPosted(qtyText(record)) : c.fillUnconfirmed}
        </p>
      )}
      <p className="field-note">{c.keep}</p>
    </Dialog>
  );
};
