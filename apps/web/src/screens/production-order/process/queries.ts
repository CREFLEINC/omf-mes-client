import { getReleaseWorkOrder, type components } from '@omf-mes/api-client';
import { useQueries, useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../../patterns/api-context';
import { fetchAllPages } from '../../../patterns/fetch-all-pages';
import { runRequest } from '../../../patterns/request';
import {
  requiredAssignmentFields,
  type RequiredAssignmentField,
} from '../../work-order/assignment-model';
import { toValidationReport, toWorkOrderFact, workOrderKeys } from '../../work-order/queries';

type WorkOrder = components['schemas']['WorkOrder'] & {
  routingOperationName?: string;
  processId?: number;
  productionOrderId?: number;
};

export interface OrderWorkOrder {
  workOrderId: number;
  workOrderNo: string;
  productionPlanId: number;
  productionLineId?: number | null;
  plannedEquipmentId?: number | null;
  plannedShiftId?: number | null;
  processId?: number;
  operationName: string;
  orderQty: number;
  uomId: number;
  itemId: number;
  statusCode: string;
  priorityNo: number;
  releasedAt?: string | null;
}

export const orderWorkOrderKeys = {
  unreleased: (productionOrderId: number) =>
    ['work-orders', 'by-order', productionOrderId, 'unreleased'] as const,
  all: (productionOrderId: number) =>
    ['work-orders', 'by-order', productionOrderId, 'all'] as const,
};

const toOrderWorkOrder = (item: WorkOrder): OrderWorkOrder => ({
  workOrderId: item.workOrderId,
  workOrderNo: item.workOrderNo,
  productionPlanId: item.productionPlanId,
  productionLineId: item.productionLineId ?? null,
  plannedEquipmentId: item.plannedEquipmentId ?? null,
  plannedShiftId: item.plannedShiftId ?? null,
  processId: item.processId,
  operationName: item.routingOperationName ?? '',
  orderQty: item.orderQty,
  uomId: item.uomId,
  itemId: item.itemId,
  statusCode: item.statusCode,
  priorityNo: item.priorityNo,
  releasedAt: item.releasedAt ?? null,
});

const useOrderWorkOrders = (
  productionOrderId: number | null,
  key: readonly unknown[],
  extra: { released?: false },
) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: key,
    enabled: productionOrderId !== null,
    queryFn: async ({ signal }) => {
      const result = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/production/work-orders', {
            params: { query: { productionOrderId: productionOrderId ?? 0, ...extra, page, size } },
            signal,
          }),
        ),
      );
      return result.items
        .filter((item) => extra.released !== false || item.statusCode !== 'CANCELLED')
        .map((item) => toOrderWorkOrder(item as WorkOrder));
    },
  });
};

export const useUnreleasedWorkOrders = (productionOrderId: number | null) =>
  useOrderWorkOrders(productionOrderId, orderWorkOrderKeys.unreleased(productionOrderId ?? 0), {
    released: false,
  });

export interface WorkOrderReadiness {
  workOrderId: number;
  ready: boolean;
  missingField: RequiredAssignmentField | null;
  finding: string | null;
}

export const useWorkOrderReadiness = (workOrders: readonly OrderWorkOrder[] | undefined) => {
  const { client } = useApiClient();
  const ids = (workOrders ?? []).map((item) => item.workOrderId);
  const details = useQueries({
    queries: ids.map((workOrderId) => ({
      queryKey: workOrderKeys.batched(workOrderId),
      queryFn: async () =>
        toWorkOrderFact(
          await runRequest(() =>
            getReleaseWorkOrder(client, workOrderId, { withValidation: true }),
          ),
        ),
    })),
  });
  const validations = useQueries({
    queries: ids.map((workOrderId) => ({
      queryKey: workOrderKeys.validation(workOrderId),
      queryFn: async () => {
        const { validation } = await runRequest(() =>
          getReleaseWorkOrder(client, workOrderId, { withValidation: true }),
        );

        return toValidationReport({
          passed: validation?.passed === true,
          findings: validation?.findings ?? [],
        });
      },
    })),
  });
  if (
    workOrders === undefined ||
    details.some((q) => q.isPending) ||
    validations.some((q) => q.isPending)
  ) {
    return undefined;
  }
  return ids.map((workOrderId, index): WorkOrderReadiness => {
    const detail = details[index]?.data;
    const report = validations[index]?.data;
    const missingField =
      detail === undefined
        ? null
        : (requiredAssignmentFields(detail).find((field) => detail[field] === null) ?? null);
    const blockedByCheck =
      report === undefined ||
      !report.passed ||
      report.findings.some((finding) => finding.severity === 'BLOCK');
    return {
      workOrderId,
      ready: detail !== undefined && missingField === null && !blockedByCheck,
      missingField,
      finding: report?.findings.find((item) => item.severity === 'BLOCK')?.message ?? null,
    };
  });
};

export const useAllOrderWorkOrders = (productionOrderId: number | null) =>
  useOrderWorkOrders(productionOrderId, orderWorkOrderKeys.all(productionOrderId ?? 0), {});
