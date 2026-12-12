import { messages } from '@omf-mes/i18n';

import type { InspectionRequestDetail } from '../pqc-inspection/types';
import { useItem, useLotDetail } from '../production-result/flow-queries';
import { useWorkOrder } from '../production-result/queries';

const t = messages.pqcInspection.detail;
const empty = messages.pqcInspection.emptyValue;

export interface PanelTargetHeaderProps {
  detail: InspectionRequestDetail;
}

export const PanelTargetHeader = ({ detail }: PanelTargetHeaderProps) => {
  const workOrder = useWorkOrder(detail.workOrderId);
  const item = useItem(detail.itemId);
  const lot = useLotDetail(detail.lotId);

  const items = [
    { key: 'workOrder', label: t.fields.workOrderId, value: workOrder.data?.workOrderNo },
    {
      key: 'item',
      label: t.fields.itemId,
      value: item.data?.itemCode ?? workOrder.data?.itemCode,
    },
    { key: 'lot', label: t.fields.lotId, value: lot.data?.lot.lotNo },
  ];

  return (
    <p className="pop-context" aria-label={t.heading}>
      {items.map((entry) => `${entry.label} ${entry.value ?? empty}`).join(' · ')}
    </p>
  );
};
