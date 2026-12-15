import { Fragment, type ReactNode } from 'react';
import { RevisionDetailButton } from './revision-detail';
import { AlertBanner, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueries } from '@tanstack/react-query';
import { useApiClient } from '../../../patterns/api-context';
import { runRequest } from '../../../patterns/request';
import { toPlantDateTimeParts } from '../../../patterns/plant-time';
import type { ProductionPlanFact } from '../../production-plan/types';
import { useRoutingOperations } from '../../routing/queries';
import { toWorkOrderFact, workOrderKeys, type WorkOrderFact } from '../../work-order/queries';
import { useWorkOrderEquipment, useWorkOrderLocations } from '../../work-order/resource-queries';
import { useWorkOrderMold } from '../../work-order/people-tool-queries';
import { AdjustableNativeTable } from './adjustable-table';
import type { ReleaseLine } from './release-step';
import { formatQty } from './process-model';
import './release-review.css';

export const ReleaseInformationTable = ({
  rows,
  label,
  paired = false,
}: {
  rows: readonly (readonly ReactNode[])[];
  label: string;
  paired?: boolean;
}) => {
  const count = paired ? 2 : 1;
  const groups = Array.from({ length: Math.ceil(rows.length / count) }, (_, at) =>
    rows.slice(at * count, (at + 1) * count),
  );
  return (
    <table
      className={`erp-release-information-table${paired ? ' is-paired' : ''}`}
      aria-label={label}
    >
      <tbody>
        {groups.map((group, at) => (
          <tr key={at}>
            {group.map(([name, value]) => (
              <Fragment key={String(name)}>
                <th scope="row">{name}</th>
                <td>{value}</td>
              </Fragment>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
};

export const ReleaseFactGrid = ({
  lines,
  label,
}: {
  lines: readonly (readonly (readonly ReactNode[])[])[];
  label: string;
}) => (
  <table className="erp-release-information-table is-paired" aria-label={label}>
    <tbody>
      {lines.map((line, at) => (
        <tr key={at}>
          {line.map(([name, value]) => (
            <Fragment key={String(name)}>
              <th scope="row">{name}</th>
              <td colSpan={line.length === 1 ? 3 : undefined}>{value}</td>
            </Fragment>
          ))}
        </tr>
      ))}
    </tbody>
  </table>
);

export interface ReleaseReviewPlan extends ProductionPlanFact {
  revisionContent?: { bom?: ReactNode; routing?: ReactNode };
  bomLabel: string;
  routingLabel: string;
}
interface Props {
  view?: 'plan' | 'assign';
  plans: ReleaseReviewPlan[];
  lines: ReleaseLine[];
  plantId: number | null;
  lineNameOf?: (id: number | null) => string;
  uomLabelOf: (id: number) => string;
}
const rel = messages.erpWorkOrderFlow.process.release;
const tv = rel.view;
const w = messages.erpWoAssign;
const rv = w.review;
const dateTime = (value: string | null) => {
  if (!value) return rel.unassigned;
  const parts = toPlantDateTimeParts(value);
  return parts ? `${parts.date} ${parts.time}` : value;
};
const name = (id: number | null, value: string | undefined, pending: boolean, failed: boolean) =>
  id === null
    ? rel.unassigned
    : value || `${failed ? tv.nameFailed : pending ? rel.loadingValue : tv.nameUnknown} (ID ${id})`;

interface AssignmentFactsProps {
  fact: WorkOrderFact;
  equipmentRequired: boolean;
  moldRequired: boolean;
  plantId: number | null;
  lineNameOf?: Props['lineNameOf'];
}

export const useAssignmentValues = ({
  fact,
  equipmentRequired,
  moldRequired,
  plantId,
  lineNameOf,
}: AssignmentFactsProps): string[][] => {
  const equipment = useWorkOrderEquipment(equipmentRequired ? fact.plannedEquipmentId : null);
  const mold = useWorkOrderMold(moldRequired ? fact.plannedMoldId : null);
  const locations = useWorkOrderLocations(fact.defaultFgLocationId === null ? null : plantId);
  const values = [
    [
      rel.line,
      fact.productionLineId === null
        ? rel.unassigned
        : lineNameOf?.(fact.productionLineId) || `ID ${fact.productionLineId}`,
    ],
    ...(equipmentRequired
      ? [
          [
            tv.equipment,
            name(
              fact.plannedEquipmentId,
              equipment.data
                ? `${equipment.data.equipmentName} (${equipment.data.equipmentCode})`
                : undefined,
              equipment.isPending,
              equipment.isError,
            ),
          ],
        ]
      : []),
    ...(moldRequired
      ? [
          [
            tv.mold,
            name(
              fact.plannedMoldId,
              mold.data ? `${mold.data.moldName} (${mold.data.moldCode})` : undefined,
              mold.isPending,
              mold.isError,
            ),
          ],
        ]
      : []),
    ...(fact.fgWarehouseDiffersFromErp
      ? [
          [
            tv.fgWarehouseCheck,
            tv.fgWarehouseDiffers(
              String(fact.erpStorageLocationCode),
              String(fact.fgWarehouseCode),
            ),
          ],
        ]
      : []),
    [
      tv.fgWarehouse,
      name(
        fact.defaultFgLocationId,
        (() => {
          const location = locations.items.find(
            (row) => row.locationId === fact.defaultFgLocationId,
          );
          return location?.warehouseName
            ? `${location.warehouseName}${location.warehouseCode ? ` (${location.warehouseCode})` : ''}`
            : undefined;
        })(),
        locations.isPending,
        locations.isError,
      ),
    ],
  ];
  return values;
};

export const AssignmentFacts = (props: AssignmentFactsProps) => (
  <ReleaseInformationTable rows={useAssignmentValues(props)} label={tv.assignInfo} />
);

export const releaseDateTime = (value: string | null): string => dateTime(value);
const ReviewPlan = ({
  plan,
  lines,
  plantId,
  lineNameOf,
  uomLabelOf,
  view,
}: Props & { plan: ReleaseReviewPlan }) => {
  const { client } = useApiClient();
  const operations = useRoutingOperations(plan.routingId);
  const details = useQueries({
    queries: lines.map((line) => ({
      queryKey: workOrderKeys.detail(line.workOrder.workOrderId),
      retry: false,
      queryFn: async () =>
        toWorkOrderFact(
          await runRequest(() =>
            client.GET('/production/work-orders/{workOrderId}', {
              params: { path: { workOrderId: line.workOrder.workOrderId } },
            }),
          ),
        ),
    })),
  });
  return (
    <section className="erp-wo-final-plan" aria-label={rv.finalCheck(plan.planNo)}>
      <h3>{plan.planNo}</h3>
      {view !== 'assign' && (
        <section aria-label={rv.planInfo}>
          <h4>{rv.plan}</h4>
          <table className="erp-release-information-table" aria-label={rv.planInfo}>
            <tbody>
              {[
                [rv.planDate, plan.planDate],
                [rv.plannedQty, `${formatQty(plan.plannedQty)} ${uomLabelOf(plan.uomId)}`],
                [
                  rv.line,
                  lineNameOf?.(plan.plannedLineId) ??
                    (plan.plannedLineId === null ? w.common.unset : `ID ${plan.plannedLineId}`),
                ],
                ['BOM', plan.bomLabel],
                ['Routing', plan.routingLabel],
              ].map(([label, value]) => (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  <td
                    className={
                      label === 'BOM' || label === 'Routing' ? 'erp-wo-final-revision' : undefined
                    }
                  >
                    {value}
                    {label === 'BOM' && (
                      <RevisionDetailButton
                        iconOnly
                        kind="BOM"
                        value={String(plan.bomId)}
                        content={plan.revisionContent?.bom}
                        availabilityContext={{ plantId, quantity: plan.plannedQty }}
                      />
                    )}{' '}
                    {label === 'Routing' && (
                      <RevisionDetailButton
                        iconOnly
                        kind="Routing"
                        content={plan.revisionContent?.routing}
                        value={String(plan.routingId)}
                        label={plan.routingLabel}
                      />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <section aria-label={rv.workOrders}>
        <h4>{rv.workOrdersCount(lines.length)}</h4>
        <AdjustableNativeTable
          storageKey="omf-mes:release-final:work-orders"
          className="erp-wo-final-table"
          labels={[
            rv.columns.operationSeq,
            rv.columns.workOrderNo,
            rv.columns.operation,
            rv.columns.orderQty,
            rv.columns.line,
            rv.columns.plannedStart,
            rv.columns.plannedEnd,
          ]}
          widths={[80, 190, 180, 110, 200, 180, 180]}
        >
          <tbody>
            {lines.map((line, index) => {
              const fact = details[index]?.data;
              return (
                <tr key={line.workOrder.workOrderId}>
                  <td data-align="end">
                    {fact
                      ? (operations.data?.items.find(
                          (operation) => operation.routingOperationId === fact.routingOperationId,
                        )?.operationSeq ?? w.common.needsCheck)
                      : w.common.loading}
                  </td>
                  <td className="nowrap-cell">{line.workOrder.workOrderNo}</td>
                  <td>{line.workOrder.operationName}</td>
                  <td data-align="end">
                    {formatQty(line.workOrder.orderQty)} {uomLabelOf(line.workOrder.uomId)}
                  </td>
                  <td>
                    {lineNameOf?.(
                      fact?.productionLineId ?? line.workOrder.productionLineId ?? null,
                    ) ?? '—'}
                  </td>
                  <td data-align="center">
                    {fact
                      ? dateTime(fact.plannedStartAt)
                      : details[index]?.isError
                        ? w.common.loadFailed
                        : w.common.loading}
                  </td>
                  <td data-align="center">
                    {fact
                      ? dateTime(fact.plannedEndAt)
                      : details[index]?.isError
                        ? w.common.loadFailed
                        : w.common.loading}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </AdjustableNativeTable>
      </section>
      {view !== 'plan' && (
        <section aria-label={rv.assignCheck}>
          <h4>{rv.assign}</h4>
          {operations.isError && (
            <AlertBanner variant="warning" title={rv.operationSettingsFailed} />
          )}
          {lines.map((line, index) => {
            const result = details[index];
            const fact = result?.data;
            const operation = operations.data?.items.find(
              (row) => row.routingOperationId === fact?.routingOperationId,
            );
            return (
              <section className="erp-wo-final-operation" key={line.workOrder.workOrderId}>
                <ReleaseInformationTable
                  label={rv.workOrderInfo}
                  rows={[
                    [rv.columns.workOrderNo, line.workOrder.workOrderNo],
                    [rv.columns.operation, line.workOrder.operationName],
                  ]}
                />
                {!fact ? (
                  result?.isError ? (
                    <AlertBanner variant="error" title={rv.assignmentFailed} />
                  ) : (
                    <SkeletonText lines={2} />
                  )
                ) : (
                  <>
                    <AssignmentFacts
                      fact={fact}
                      equipmentRequired={operation?.equipmentRequired === true}
                      moldRequired={operation?.moldRequired === true}
                      plantId={plantId}
                      lineNameOf={lineNameOf}
                    />
                    {operations.isPending && (
                      <p className="field-note">{rv.operationSettingsLoading}</p>
                    )}
                  </>
                )}
              </section>
            );
          })}
        </section>
      )}
    </section>
  );
};
export const ReleaseReview = (props: Props) => (
  <section className="erp-wo-final-review" aria-label={rv.planAndAssign}>
    <h2 className="section-title">
      {props.view === 'plan' ? rv.plan : props.view === 'assign' ? rv.assign : rv.planAndAssign}
    </h2>
    {props.plans
      .filter((plan) =>
        props.lines.some((line) => line.workOrder.productionPlanId === plan.productionPlanId),
      )
      .map((plan) => (
        <ReviewPlan
          key={plan.productionPlanId}
          {...props}
          plan={plan}
          lines={props.lines.filter(
            (line) => line.workOrder.productionPlanId === plan.productionPlanId,
          )}
        />
      ))}
  </section>
);
