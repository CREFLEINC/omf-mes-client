import type { components } from '@omf-mes/api-client';

import { type IssueFormValue, isIssueInputComplete } from './issue-form';
import type { SelectedItem } from './types';
import { isEmergencyTypeCodeKnown } from './work-order-type';

export type WorkOrderCreateBody = components['schemas']['WorkOrderCreate'];
export type WorkOrderReleaseBody = components['schemas']['WorkOrderRelease'];

export interface IssueCommand {
  form: IssueFormValue;
  item: SelectedItem;
  routingOperationId: number | null;
  typeCode: string;
}

export const toWorkOrderCreateBody = (command: IssueCommand): WorkOrderCreateBody | undefined => {
  if (!isIssueInputComplete(command.form)) return undefined;
  if (command.routingOperationId === null) return undefined;
  if (!isEmergencyTypeCodeKnown(command.typeCode)) return undefined;

  const due = command.form.dueDate.trim();

  return {
    productionPlanId: null,
    routingOperationId: command.routingOperationId,
    itemId: Number(command.form.itemId.trim()),
    orderQty: Number(command.form.orderQty.trim()),
    uomId: command.item.baseUomId,
    workOrderTypeCode: command.typeCode.trim(),
    remarks: command.form.remarks.trim(),
    ...(due === '' ? {} : { dueDate: due }),
  };
};

export const toWorkOrderReleaseBody = (orderQty: string): WorkOrderReleaseBody | undefined => {
  const qty = Number(orderQty.trim());

  return Number.isFinite(qty) && qty > 0 ? { lotSize: qty } : undefined;
};
