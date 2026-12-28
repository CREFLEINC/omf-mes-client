import { AlertBanner, Button, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { CutHint } from '../../patterns/cut-hint';
import { ListTable } from '../../patterns/list-table';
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
    {
      key: 'no',
      header: t.columns.workOrderNo,
      width: '152px',
      align: 'center',
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.workOrderNo}>
          {row.workOrderNo}
        </CutHint>
      ),
    },
    {
      key: 'qty',
      header: t.columns.orderQty,
      align: 'center',
      width: '104px',
      render: (row) => `${String(row.orderQty)} ${uomLabel(row.uomId)}`,
    },
    {
      key: 'reason',
      header: t.columns.reason,
      render: (row) => {
        const reason = (row.remarks ?? '').trim() || t.reasonEmpty;
        return (
          <CutHint className="cut-hint-text" text={reason}>
            {reason}
          </CutHint>
        );
      },
    },
    {
      key: 'action',
      header: t.retry,
      align: 'center',
      width: '160px',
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

          <ListTable
            label={t.tableCaption}
            storageKey="omf-mes:emergency-work-order:columns:handover"
            columns={columns}
            rows={rows}
            getRowId={(row) => String(row.workOrderId)}
          />

          <p>{t.itemNotShown}</p>

          {isTruncated && <p>{t.truncated(rows.length, total)}</p>}
        </>
      )}
    </section>
  );
};
