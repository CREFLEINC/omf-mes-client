import {
  AlertBanner,
  Button,
  Chip,
  type Column,
  SkeletonText,
  type ChipStatus,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { InfoTip } from '../../patterns/info-tip';
import { ListTable } from '../../patterns/list-table';
import { SaveErrorBanner } from '../../patterns/master';
import { formatQty } from '../../patterns/package-qty';
import { plantToday } from '../../patterns/plant-time';
import { OneLine } from '../../patterns/po-board';
import {
  CancelRequestDialog,
  cancelReasonError,
  type CancelConsequences,
} from './cancel-request-dialog';
import { ConfirmDialog } from './confirm-dialog';
import { summaryMessage } from './confirm-run';
import { ExecuteCancelDialog } from './execute-cancel-dialog';
import { uomOfDetail, type ShipmentRequestDetail } from './request-detail';
import {
  useCancelExecuteMutation,
  useCancelRequestMutation,
  useConfirmRunner,
} from './shipment-mutations';
import { useCancelApproval, useShipmentDetail } from './shipment-queries';
import { canConfirm, cancelLockOf, flowOf, type ShipmentFlow } from './shipment-rules';
import type { ErpSendStatus, ShipmentRow } from './shipment-types';

const tc = messages.shipmentConfirm;
const t = messages.shipmentSchedule.bu012;

const ERP_TONE: Record<ErpSendStatus, ChipStatus> = {
  PENDING: 'info',
  SENT: 'success',
  SEND_ERROR: 'error',
  NOT_SENT_NO_SALES_ORDER: 'warning',
  CANCELLED: 'idle',
  NOT_QUEUED: 'idle',
};

const FLOW_TONE: Record<ShipmentFlow, ChipStatus> = {
  completed: 'success',
  legacyUnconfirmed: 'idle',
  expeditedUnconfirmed: 'idle',
  confirmed: 'success',
  cancelled: 'idle',
};

const consequencesOf = (row: ShipmentRow, requestNo: string | null) =>
  flowOf(row) === 'completed'
    ? {
        qty: row.totalQty,
        warehouses: row.warehouses
          .map((w) => (w.qty === null ? w.warehouseName : `${w.warehouseName} ${String(w.qty)}`))
          .join(', '),
        shipmentRequestNo: row.shipmentRequestNo ?? requestNo,
      }
    : null;

const cancelConsequencesOf = (
  row: ShipmentRow,
  requestNo: string | null,
  unit: string,
): CancelConsequences | null =>
  flowOf(row) === 'completed'
    ? {
        qty: row.totalQty,
        unit,
        warehouses: row.warehouses.map((w) => ({ name: w.warehouseName, qty: w.qty })),
        shipmentRequestNo: row.shipmentRequestNo ?? requestNo,
      }
    : null;

export interface ShipmentSectionProps {
  request: ShipmentRequestDetail;
  canAct: boolean;
}

export const ShipmentSection = ({ request, canAct }: ShipmentSectionProps) => {
  const shipments = request.shipments ?? [];

  if (shipments.length === 0) return null;

  const plantOf = new Map<number, string>();
  for (const line of request.lines ?? []) {
    if (line.warehouse !== null && line.warehouse !== undefined) {
      plantOf.set(line.warehouse.warehouseId, line.warehouse.plantName);
    }
  }

  return (
    <section className="shipment-section" aria-label={t.section}>
      {[...shipments]
        .sort((a, b) => b.shipmentId - a.shipmentId)
        .map((shipment) => (
          <ShipmentCard
            key={shipment.shipmentId}
            shipmentId={shipment.shipmentId}
            shipmentRequestNo={request.shipmentRequestNo}
            unit={uomOfDetail(request)}
            plantOf={(warehouseId) => plantOf.get(warehouseId) ?? null}
            canAct={canAct}
          />
        ))}
    </section>
  );
};

interface ShipmentCardProps {
  shipmentId: number;
  shipmentRequestNo: string;
  unit: string;
  plantOf: (warehouseId: number) => string | null;
  canAct: boolean;
}

const ShipmentCard = ({
  shipmentId,
  shipmentRequestNo,
  unit,
  plantOf,
  canAct,
}: ShipmentCardProps) => {
  const actionNoteId = useId();
  const detail = useShipmentDetail(shipmentId);
  const cancelApproval = useCancelApproval(shipmentId);
  const runner = useConfirmRunner();
  const [dialog, setDialog] = useState<'cancel' | 'execute' | 'confirm' | null>(null);
  const [reason, setReason] = useState('');
  const [showReasonError, setShowReasonError] = useState(false);

  const closeDialog = (): void => {
    setDialog(null);
    setReason('');
    setShowReasonError(false);
  };

  const cancelWrite = useCancelRequestMutation({
    shipmentId: dialog === 'cancel' ? shipmentId : null,
    onSuccess: () => {
      closeDialog();
      void detail.refetch();
      void cancelApproval.refetch();
    },
  });
  const executeWrite = useCancelExecuteMutation({
    shipmentId: dialog === 'execute' ? shipmentId : null,
    onSuccess: () => {
      closeDialog();
      void detail.refetch();
      void cancelApproval.refetch();
    },
  });

  if (detail.isError) {
    return (
      <AlertBanner
        variant="error"
        action={
          <Button variant="outlined" size="sm" onClick={() => void detail.refetch()}>
            {messages.common.retry}
          </Button>
        }
      >
        {t.sectionLoadFailed}
      </AlertBanner>
    );
  }

  if (detail.data === undefined) {
    return (
      <div role="status" aria-label={t.sectionLoading}>
        <SkeletonText lines={3} />
      </div>
    );
  }

  const { row } = detail.data;
  const flow = flowOf(row);
  const lock = cancelLockOf(row, cancelApproval.data === 'APPROVED');
  const lockNoteId = lock === null ? undefined : actionNoteId;
  const erpStatus = row.erpSendStatus;
  const cancelAlreadySent =
    cancelWrite.error?.kind === 'conflict' && cancelWrite.error.code === 'ERP_ALREADY_SENT';
  const executeAlreadySent =
    executeWrite.error?.kind === 'conflict' && executeWrite.error.code === 'ERP_ALREADY_SENT';

  const actions = canAct ? (
    <>
      {lock === null ? (
        <InfoTip text={tc.cancelNote} placement="left" />
      ) : (
        <span id={actionNoteId} className="field-note">
          {tc.lock[lock]}
        </span>
      )}
      {lock !== 'cancelled' && lock !== 'sent' && (
        <Button
          variant="outlined"
          disabled={lock !== null || runner.isRunning}
          aria-describedby={lockNoteId}
          onClick={() => {
            cancelWrite.reset();
            setDialog('cancel');
          }}
        >
          {tc.actions.requestCancel}
        </Button>
      )}
      {lock === 'cancelApproved' && (
        <Button
          disabled={runner.isRunning}
          aria-describedby={lockNoteId}
          onClick={() => {
            executeWrite.reset();
            setDialog('execute');
          }}
        >
          {tc.actions.executeCancel}
        </Button>
      )}
      {canConfirm(row) && (
        <Button
          disabled={runner.isRunning || row.cancelRequestPending}
          aria-describedby={lockNoteId}
          onClick={() => {
            runner.reset();
            setDialog('confirm');
          }}
        >
          {tc.actions.confirm}
        </Button>
      )}
    </>
  ) : lock === 'cancelled' ? null : (
    <span className="field-note">{t.noPermission}</span>
  );

  const goodsIssueColumns: Column<ShipmentRow['warehouses'][number]>[] = [
    {
      key: 'no',
      header: t.goodsIssueColumns.no,
      width: '180px',
      align: 'center',
      render: (warehouse) => (
        <OneLine
          text={
            warehouse.goodsIssueNos.length === 0
              ? tc.detail.noValue
              : warehouse.goodsIssueNos.join(', ')
          }
        />
      ),
    },
    {
      key: 'warehouseName',
      header: t.goodsIssueColumns.warehouse,
      render: (warehouse) => <OneLine text={warehouse.warehouseName} />,
    },
    {
      key: 'plant',
      header: t.goodsIssueColumns.plant,
      width: '160px',
      align: 'center',
      render: (warehouse) => <OneLine text={plantOf(warehouse.warehouseId) ?? tc.detail.noValue} />,
    },
    {
      key: 'qty',
      header: t.goodsIssueColumns.qty,
      width: '104px',
      align: 'center',
      render: (warehouse) =>
        warehouse.qty === null ? tc.detail.noValue : formatQty(warehouse.qty),
    },
  ];

  return (
    <article className="shipment-card detail-section" aria-label={row.shipmentNo}>
      <div className="detail-section-head">
        <h3>{row.shipmentNo}</h3>
        <Chip
          status={row.cancelRequestPending && flow !== 'cancelled' ? 'warning' : FLOW_TONE[flow]}
          size="sm"
        >
          {row.cancelRequestPending && flow !== 'cancelled' ? tc.flow.cancelPending : tc.flow[flow]}
        </Chip>
        {erpStatus === null ? null : (
          <Chip status={ERP_TONE[erpStatus]} size="sm">
            {`${t.erpSend} ${tc.erp[erpStatus]}`}
          </Chip>
        )}
        {row.erpDeliveryNo === null ? null : (
          <span className="detail-section-count">{`${tc.detail.fields.erpDeliveryNo} ${row.erpDeliveryNo}`}</span>
        )}
        <span className="detail-section-end">{actions}</span>
      </div>

      {row.cancelRequestPending && (
        <AlertBanner variant="warning">{tc.detail.cancelPendingBanner}</AlertBanner>
      )}
      {flow === 'legacyUnconfirmed' && (
        <AlertBanner variant="info">{tc.detail.legacyBanner}</AlertBanner>
      )}
      {flow === 'expeditedUnconfirmed' && (
        <AlertBanner variant="info">{tc.detail.expeditedBanner}</AlertBanner>
      )}
      {erpStatus === 'SEND_ERROR' && (
        <AlertBanner variant="error">{tc.detail.erpMessage.SEND_ERROR}</AlertBanner>
      )}
      {runner.summary === null ? null : (
        <AlertBanner variant={runner.summary.failed === 0 ? 'success' : 'warning'}>
          {summaryMessage(runner.summary)}
        </AlertBanner>
      )}

      {row.warehouses.length > 0 && (
        <ListTable
          label={t.goodsIssues}
          storageKey="omf-mes:shipment-schedule:columns:goods-issues"
          scrollX={false}
          columns={goodsIssueColumns}
          rows={row.warehouses}
          getRowId={(warehouse) => String(warehouse.warehouseId)}
        />
      )}

      {dialog === 'confirm' && (
        <ConfirmDialog
          rows={[row]}
          isRunning={runner.isRunning}
          onClose={() => {
            if (!runner.isRunning) closeDialog();
          }}
          onConfirm={() => {
            if (runner.isRunning) return;
            void runner.run([row]).then(() => {
              closeDialog();
              void detail.refetch();
            });
          }}
        />
      )}

      {dialog === 'execute' && (
        <ExecuteCancelDialog
          shipmentNo={row.shipmentNo}
          consequences={consequencesOf(row, shipmentRequestNo)}
          banner={
            executeAlreadySent ? (
              <AlertBanner variant="error">{tc.executeDialog.erpAlreadySent}</AlertBanner>
            ) : (
              <SaveErrorBanner error={executeWrite.error} onReload={closeDialog} />
            )
          }
          isSubmitting={executeWrite.isSaving || detail.isFetching}
          onClose={closeDialog}
          onSubmit={() => {
            executeWrite.write({
              businessDate: plantToday(),
              occurredAt: new Date().toISOString(),
            });
          }}
        />
      )}

      {dialog === 'cancel' && (
        <CancelRequestDialog
          shipmentNo={row.shipmentNo}
          consequences={cancelConsequencesOf(row, shipmentRequestNo, unit)}
          reason={reason}
          showError={showReasonError}
          banner={
            cancelAlreadySent ? (
              <AlertBanner variant="error">{tc.cancelDialog.erpAlreadySent}</AlertBanner>
            ) : (
              <SaveErrorBanner error={cancelWrite.error} onReload={closeDialog} />
            )
          }
          isSubmitting={cancelWrite.isSaving || detail.isFetching}
          onChangeReason={setReason}
          onClose={closeDialog}
          onSubmit={() => {
            setShowReasonError(true);
            if (cancelReasonError(reason) !== undefined) return;
            cancelWrite.write({ reason: reason.trim() });
          }}
        />
      )}
    </article>
  );
};
