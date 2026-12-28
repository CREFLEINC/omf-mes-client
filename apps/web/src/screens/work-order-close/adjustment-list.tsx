import { AlertBanner, Button, Chip, Dialog, SkeletonText, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState, type JSX } from 'react';

import { locationOptionLabel } from '../../patterns/location-label';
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

const isReceived = (record: WorkOrderCloseAdjustment, workOrderId: number): boolean =>
  record.kind === 'TRANSFER' && record.toWorkOrderId === workOrderId;

const kindText = (record: WorkOrderCloseAdjustment, workOrderId: number): string =>
  isReceived(record, workOrderId) ? r.kindReceived : r.kinds[record.kind];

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
    const location =
      record.stockLocationCode === undefined
        ? (record.stockLocationName ?? '')
        : locationOptionLabel({
            locationCode: record.stockLocationCode,
            aliasName: record.stockLocationAliasName,
          });
    return <>{location === '' ? r.stockPosted : r.stockPostedAt(location)}</>;
  }
  const reasonName = record.reasonName?.trim() ?? '';
  const reasonText = record.reason?.trim() ?? '';
  const reason =
    reasonName === ''
      ? reasonText
      : reasonText === ''
        ? reasonName
        : r.withReason(reasonName, reasonText);
  if (record.terminalKindCode === 'POP') {
    const pop = r.pop(record.terminalCode ?? '', record.workerName ?? '');
    return <>{reason === '' ? pop : r.withReason(reason, pop)}</>;
  }
  return <>{reason}</>;
};

const createdText = (record: WorkOrderCloseAdjustment): string =>
  r.createdBy(
    formatPlantDateTime(record.createdAt) ?? '',
    record.terminalKindCode === 'POP' ? '' : (record.createdByName ?? ''),
  );

export interface AdjustmentListProps {
  workOrderId: number;
  canWrite: boolean;
}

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
                    <td data-align="start">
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
