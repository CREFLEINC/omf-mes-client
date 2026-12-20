import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { itemSpecCell } from '../../patterns/item-spec';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { PlanViewLauncher } from '../iqc-inspection/plan-view-launcher';
import type { PlanVersionView } from '../pqc-inspection/queries';
import type { InspectionRequestDetail } from '../pqc-inspection/types';
import { useItem, useLotDetail } from '../production-result/flow-queries';
import { useTargetLots, useWorkOrder } from '../production-result/queries';

const t = messages.pqcInspectionRegister.web.summary;
const empty = messages.pqcInspection.emptyValue;
const VOIDED_LIFECYCLE = 'VOIDED';

export interface WebSummaryProps {
  detail: InspectionRequestDetail;
  planVersion: PlanVersionView | null;
  uomCode: string | null;
}

export const WebSummary = ({ detail, planVersion, uomCode }: WebSummaryProps) => {
  const workOrder = useWorkOrder(detail.workOrderId);
  const item = useItem(detail.itemId);
  const lot = useLotDetail(detail.lotId);
  const workOrderLots = useTargetLots(detail.lotId === null ? detail.workOrderId : null);
  const lotNos = (workOrderLots.data ?? [])
    .filter((row) => row.lifecycleStatusCode !== VOIDED_LIFECYCLE)
    .map((row) => row.lotNo);
  const [firstLotNo, ...restLotNos] = lotNos;
  const lotValue: ReactNode =
    detail.lotId !== null ? (
      (lot.data?.lot.lotNo ?? empty)
    ) : firstLotNo === undefined ? (
      empty
    ) : (
      <span title={lotNos.join('\n')}>
        {restLotNos.length === 0 ? firstLotNo : t.lotMore(firstLotNo, restLotNos.length)}
      </span>
    );

  const itemName = item.data?.itemName;
  const itemCode = item.data?.itemCode ?? workOrder.data?.itemCode;
  const targetQty =
    uomCode === null ? String(detail.targetQty) : `${String(detail.targetQty)} ${uomCode}`;

  const cells: DetailHeadCell[] = [
    { key: 'no', label: t.inspectionRequestNo, value: detail.inspectionRequestNo },
    { key: 'workOrder', label: t.workOrder, value: workOrder.data?.workOrderNo ?? empty },
    { key: 'type', label: t.inspectionType, value: t.inspectionTypeName },
    { key: 'item', label: t.itemCode, value: itemCode ?? empty, code: true },
    { key: 'itemName', label: t.itemName, value: itemName ?? empty, size: 'wide' },
    itemSpecCell({ itemId: detail.itemId }),
    { key: 'qty', label: t.targetQty, value: targetQty },
    { key: 'lot', label: t.lot, value: lotValue },
    {
      key: 'at',
      label: t.requestedAt,
      value: formatPlantDateTime(detail.requestedAt) ?? detail.requestedAt,
    },
    {
      key: 'plan',
      label: t.plan,
      size: 'row',
      valueClassName: 'detail-head-action',
      value:
        detail.inspectionPlanVersionId === null ? (
          t.noPlan
        ) : (
          <>
            <span>
              {planVersion === null
                ? empty
                : messages.iqcInspection.detail.planVersion(planVersion.planVersion)}
            </span>
            <PlanViewLauncher
              size="sm"
              inspectionPlanVersionId={detail.inspectionPlanVersionId}
              label={messages.iqcInspection.detail.openPlan}
            />
          </>
        ),
    },
  ];

  return (
    <section className="pqc-web-section pqc-web-summary" aria-label={t.heading}>
      <DetailHead label={t.heading} cells={cells} />
    </section>
  );
};
