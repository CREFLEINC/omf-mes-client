import { messages } from '@omf-mes/i18n';

import { CutHint } from '../../patterns/cut-hint';
import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { itemSpecCell } from '../../patterns/item-spec';
import { inspectionTypeLabel } from './code-options';
import { RoutingSummary } from './plan-pane';
import type { ItemNameParts, RoutingRevision } from './queries';
import type { InspectionPlan } from './types';

const t = messages.inspectionStandard;

const OneLine = ({ text }: { text: string }) => (
  <CutHint className="cut-hint-text inspection-standard-fact-oneline" text={text}>
    {text}
  </CutHint>
);

export interface PlanDetailHeadProps {
  plan: InspectionPlan;
  itemParts: ItemNameParts | null;
  routingRevision: RoutingRevision | undefined;
}

export const PlanDetailHead = ({ plan, itemParts, routingRevision }: PlanDetailHeadProps) => {
  const cells: DetailHeadCell[] = [
    {
      key: 'type',
      label: t.fields.inspectionType,
      value: inspectionTypeLabel(plan.inspectionTypeCode),
    },
    {
      key: 'code',
      label: t.fields.inspectionPlanCode,
      size: 'wide',
      value: plan.inspectionPlanCode,
    },
    {
      key: 'itemCode',
      label: t.listColumns.itemCode,
      value: itemParts?.code ?? t.values.empty,
      code: itemParts !== null,
    },
    {
      key: 'itemName',
      label: t.listColumns.itemName,
      size: 'wide',
      value: <OneLine text={itemParts?.name ?? t.detail.itemUnset} />,
    },
    itemSpecCell({ itemId: plan.itemId }),
    {
      key: 'name',
      label: t.fields.inspectionPlanName,
      size: 'row',
      value: <OneLine text={plan.inspectionPlanName} />,
    },
    ...(routingRevision === undefined
      ? []
      : [
          {
            key: 'routing',
            label: t.fields.routing,
            size: 'row' as const,
            valueClassName: 'inspection-standard-plan-routing-fact',
            value: <RoutingSummary revision={routingRevision} />,
          },
        ]),
  ];

  return (
    <DetailHead label={t.detail.title} className="inspection-standard-plan-facts" cells={cells} />
  );
};
