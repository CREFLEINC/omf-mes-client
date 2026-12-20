import { messages } from '@omf-mes/i18n';

import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { itemSpecCell } from '../../patterns/item-spec';
import { PlanViewLauncher } from '../iqc-inspection/plan-view-launcher';
import { useSamplingRule } from '../iqc-inspection/queries';
import type { ItemNameLookup, NameLookup } from './reference-lookup';
import { formatDateTime, type InspectionRequestDetail } from './types';
import { withUom } from './uom-lookup';

const t = messages.oqcInspection.detail;
const queueT = messages.oqcInspection.queue;

export interface RequestDetailPaneProps {
  detail: InspectionRequestDetail;
  uomCode: string | null;
  itemNames: ItemNameLookup;
  lotNumbers: NameLookup;
  unitFact?: { kind: 'serial' | 'lot'; value: string };
}

export const RequestDetailPane = ({
  detail,
  uomCode,
  itemNames,
  lotNumbers,
  unitFact,
}: RequestDetailPaneProps) => {
  const itemParts = itemNames.partsOf(detail.itemId);
  const lotNo = unitFact?.value ?? lotNumbers.labelOf(detail.lotId);
  const typeName = t.inspectionTypeNames[detail.inspectionTypeCode];
  const planRule = useSamplingRule(detail.inspectionPlanVersionId);

  const cells: DetailHeadCell[] = [
    { key: 'no', label: t.fields.inspectionRequestNo, value: detail.inspectionRequestNo },
    {
      key: 'target',
      label: t.fields.target,
      value: queueT.target(
        queueT.targetTypes[detail.targetTypeCode] ?? detail.targetTypeCode,
        detail.targetId,
      ),
    },
    {
      key: 'type',
      label: t.fields.inspectionTypeCode,
      value:
        typeName === undefined
          ? detail.inspectionTypeCode
          : `${detail.inspectionTypeCode} (${typeName})`,
    },
    {
      key: 'item',
      label: t.fields.itemCode,
      value: itemParts === null ? itemNames.labelOf(detail.itemId) : itemParts.code,
      code: true,
    },
    {
      key: 'itemName',
      label: t.fields.itemName,
      value: itemParts === null ? queueT.emptyValue : itemParts.name,
      size: 'wide',
    },
    itemSpecCell({ itemId: detail.itemId }),
    {
      key: 'lot',
      label: unitFact?.kind === 'serial' ? t.serialNo : t.fields.lotId,
      value: lotNo,
      size: 'row',
    },
    {
      key: 'qty',
      label: t.fields.targetQty,
      value: withUom(String(detail.targetQty), uomCode),
    },
    { key: 'requestedAt', label: t.fields.requestedAt, value: formatDateTime(detail.requestedAt) },
    {
      key: 'plan',
      label: t.fields.inspectionPlanVersionId,
      size: 'row',
      valueClassName: 'detail-head-action',
      value:
        detail.inspectionPlanVersionId === null ? (
          t.noPlanVersion
        ) : (
          <>
            <span>
              {planRule.data === undefined
                ? '…'
                : messages.iqcInspection.detail.planVersion(planRule.data.planVersion)}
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
    <section className="oqc-inspection-section" aria-label={t.heading}>
      <DetailHead label={t.heading} cells={cells} />
    </section>
  );
};
