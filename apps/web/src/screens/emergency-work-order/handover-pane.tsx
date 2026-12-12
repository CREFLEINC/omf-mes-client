import { AlertBanner, Button, type Column, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import type { HandoverFailure, HandoverTarget } from './handover';
import type { WorkOrder } from './types';

export interface HandoverPaneProps {
  workOrders: WorkOrder[] | undefined;
  total: number | undefined;
  isError: boolean;
  releasingId: number | null;
  releasedNo: string | null;
  failure: HandoverFailure | null;
  uomLabel: (uomId: number | undefined) => string;
  onRelease: (target: HandoverTarget) => void;
}

export const HandoverPane = ({
  workOrders,
  total,
  isError,
  releasingId,
  releasedNo,
  failure,
  uomLabel,
  onRelease,
}: HandoverPaneProps) => {
  const t = messages.emergencyWorkOrder.handover;

  if (!isError && (workOrders === undefined || workOrders.length === 0)) return null;

  const columns: Column<WorkOrder>[] = [
    { key: 'no', header: t.columns.workOrderNo, render: (row) => row.workOrderNo },
    {
      key: 'qty',
      header: t.columns.orderQty,
      align: 'end',
      render: (row) => `${String(row.orderQty)} ${uomLabel(row.uomId)}`,
    },
    {
      key: 'reason',
      header: t.columns.reason,
      render: (row) => (row.remarks ?? '').trim() || t.reasonEmpty,
    },
    {
      key: 'action',
      header: t.retry,
      align: 'center',
      render: (row) => (
        <Button
          size="sm"
          variant="tonal"
          disabled={releasingId !== null}
          onClick={() => {
            onRelease({
              workOrderId: row.workOrderId,
              workOrderNo: row.workOrderNo,
              orderQty: row.orderQty,
            });
          }}
        >
          {releasingId === row.workOrderId ? t.retrying : t.retry}
        </Button>
      ),
    },
  ];

  const rows = workOrders ?? [];
  const isTruncated = total !== undefined && total > rows.length;

  return (
    <section className="pane emergency-work-order-pane" aria-label={t.title}>
      <h2 className="pane-title">{t.title}</h2>

      {isError ? (
        <div className="banner-slot">
          <AlertBanner variant="error">{t.loadError}</AlertBanner>
        </div>
      ) : (
        <>
          <div className="banner-slot">
            <AlertBanner variant="warning">{t.lead}</AlertBanner>
          </div>

          {releasedNo !== null && (
            <div className="banner-slot">
              <AlertBanner variant="success">{t.released(releasedNo)}</AlertBanner>
            </div>
          )}

          {failure !== null && (
            <div className="banner-slot">
              <AlertBanner variant="warning">
                {failure.step === 'unknown'
                  ? t.releaseUnknown(failure.workOrderNo)
                  : t.notSent(failure.workOrderNo)}
              </AlertBanner>
            </div>
          )}

          <div className="emergency-work-order-table">
            <Table
              density="compact"
              columns={columns}
              rows={rows}
              getRowId={(row) => String(row.workOrderId)}
              caption={t.tableCaption}
            />
          </div>

          <p>{t.itemNotShown}</p>

          {isTruncated && <p>{t.truncated(rows.length, total)}</p>}
        </>
      )}
    </section>
  );
};
