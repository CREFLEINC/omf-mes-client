import { AlertBanner, Button, Chip, Dialog, SkeletonText, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { InfoFacts } from '../../patterns/info-facts';
import { itemSpecColumn } from '../../patterns/item-spec';
import { ListTable } from '../../patterns/list-table';
import { formatQty } from '../../patterns/package-qty';
import { PageNav } from '../../patterns/page-nav';
import { formatPlantDateTime } from '../../patterns/plant-time';
import {
  DecisionControls,
  DecisionErrorBanner,
  useApprovalDecision,
  useApprovalDetail,
  type Decision,
} from './approval-decision';
import { useBatch } from './batch-queries';
import { useRegistrations } from './queries';
import { lotNoText, STATUS_TONE, type Registration } from './types';

const t = messages.stockDirectRegistration;
const d = t.batch.dialog;
const LINE_PAGE_SIZE = 50;

const requestStatusName = (code: string): string =>
  messages.approvalInbox.requestStatusNames[code] ?? code;

export interface BatchDialogProps {
  batchId: number;
  reasonNameOf: (code: string) => string;
  placeOf: (row: Registration) => string;
  onClose: () => void;
  onDecided: (decision: Decision) => void;
}

export const BatchDialog = ({
  batchId,
  reasonNameOf,
  placeOf,
  onClose,
  onDecided,
}: BatchDialogProps) => {
  const [page, setPage] = useState(1);
  const batch = useBatch(batchId);
  const lines = useRegistrations(
    {
      stockDirectRegistrationBatchId: batchId,
      sort: 'createdAt,asc',
      ...(page === 1 ? {} : { page }),
      size: LINE_PAGE_SIZE,
    },
    true,
  );
  const requestId = batch.data?.approvalRequestId ?? null;
  const progress = useApprovalDetail(requestId, requestId !== null);
  const decision = useApprovalDecision(requestId, onDecided, [['stock-direct-registration-batch']]);
  const canDecide = batch.data?.canDecide === true && requestId !== null;

  const progressText =
    progress.data === undefined
      ? null
      : progress.data.steps
          .map(
            (step) =>
              `${step.approverName ?? '—'} ${requestStatusName(step.decisionCode ?? 'PENDING')}`,
          )
          .join(' › ');

  const columns: Column<Registration>[] = [
    { key: 'registrationNo', header: t.columns.registrationNo, width: '150px', align: 'center' },
    { key: 'itemCode', header: t.columns.itemCode, width: '130px' },
    { key: 'itemName', header: t.columns.itemName, width: '180px' },
    itemSpecColumn((row) => ({ itemCode: row.itemCode })),
    {
      key: 'quantity',
      header: t.columns.quantity,
      width: '90px',
      align: 'center',
      render: (row) => formatQty(row.quantity),
    },
    { key: 'uomCode', header: t.columns.uom, width: '64px', align: 'center' },
    {
      key: 'place',
      header: t.columns.place,
      width: '200px',
      align: 'center',
      render: (row) => placeOf(row),
    },
    {
      key: 'lotNo',
      header: t.columns.lotNo,
      width: '170px',
      align: 'center',
      render: (row) => lotNoText(row) ?? '—',
    },
  ];

  const info = batch.data;
  const status = info?.statusCode;

  return (
    <Dialog
      className={`sdr-batch-dialog ${canDecide ? 'dialog-icon-check' : 'dialog-icon-info'}`}
      open
      size="lg"
      title={canDecide ? d.decideTitle : d.title}
      closeOnBackdropClick={false}
      showCloseButton={false}
      onClose={() => {
        if (!decision.isSaving) onClose();
      }}
      footer={
        <Button variant="outlined" disabled={decision.isSaving} onClick={onClose}>
          {t.actions.close}
        </Button>
      }
    >
      {decision.loadError && <AlertBanner variant="error">{t.detailLoadError}</AlertBanner>}
      <DecisionErrorBanner error={decision.error} />
      {batch.isError ? (
        <AlertBanner variant="error">{d.loadError}</AlertBanner>
      ) : info === undefined ? (
        <div role="status" aria-label={d.title}>
          <SkeletonText lines={4} />
        </div>
      ) : (
        <InfoFacts
          rows={[
            [
              { label: d.batchNo, value: info.batchNo, isKey: true },
              {
                label: d.status,
                value:
                  status === undefined ? null : (
                    <Chip variant="status" size="sm" status={STATUS_TONE[status]}>
                      {t.status[status]}
                    </Chip>
                  ),
                isKey: true,
              },
              { label: d.lineCount, value: d.lineCountValue(info.lineCount) },
            ],
            [
              { label: d.reason, value: reasonNameOf(info.reasonCode) },
              { label: d.createdBy, value: info.createdByName ?? null },
              { label: d.createdAt, value: formatPlantDateTime(info.createdAt) ?? info.createdAt },
            ],
            [{ label: d.remarks, value: info.remarks ?? null }],
            [{ label: d.progress, value: progressText }],
          ]}
        />
      )}
      <h3 className="sdr-batch-dialog-lines">{d.lines}</h3>
      {lines.isError ? (
        <AlertBanner variant="error">{t.loadError}</AlertBanner>
      ) : lines.isPending ? (
        <div role="status" aria-label={d.lines}>
          <SkeletonText lines={4} />
        </div>
      ) : (
        <div className="sdr-batch-dialog-table">
          <ListTable
            label={d.lines}
            storageKey="omf-mes:stock-direct-registration:batch-lines:columns:v1"
            fitContent
            columns={columns}
            rows={lines.data.items}
            getRowId={(row) => String(row.stockDirectRegistrationId)}
          />
          <PageNav meta={lines.data.page} onChangePage={setPage} />
        </div>
      )}
      {canDecide && <DecisionControls decision={decision} note={d.approveNote} />}
    </Dialog>
  );
};
