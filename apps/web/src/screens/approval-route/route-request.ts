import type { components } from '@omf-mes/api-client';

import { parseRangeValue } from './route-validation';
import type { RouteFormValues, RouteView } from './types';

export type ApprovalRouteCreate = components['schemas']['ApprovalRouteCreate'];
export type ApprovalRouteUpdate = components['schemas']['ApprovalRouteUpdate'];

export const emptyRouteFormValues = (): RouteFormValues => ({
  approvalTypeCode: '',
  businessUnitId: '',
  minValue: '',
  maxValue: '',
});

export const routeToFormValues = (route: RouteView): RouteFormValues => ({
  approvalTypeCode: route.approvalTypeCode,
  businessUnitId: route.businessUnitId === null ? '' : String(route.businessUnitId),
  minValue: route.minValue === null ? '' : String(route.minValue),
  maxValue: route.maxValue === null ? '' : String(route.maxValue),
});

export const isSameRouteValues = (a: RouteFormValues, b: RouteFormValues): boolean =>
  a.approvalTypeCode === b.approvalTypeCode &&
  a.businessUnitId === b.businessUnitId &&
  a.minValue === b.minValue &&
  a.maxValue === b.maxValue;

const IDENTIFIER = /^\d+$/;

export const toBusinessUnitId = (raw: string): number | null =>
  IDENTIFIER.test(raw) && Number(raw) >= 1 ? Number(raw) : null;

const toRangeValue = (raw: string): number | null => {
  const parsed = parseRangeValue(raw);

  return parsed.kind === 'number' ? parsed.value : null;
};

export const toRouteCreate = (values: RouteFormValues): ApprovalRouteCreate => ({
  approvalTypeCode: values.approvalTypeCode.trim() as ApprovalRouteCreate['approvalTypeCode'],
  businessUnitId: toBusinessUnitId(values.businessUnitId),
  minValue: toRangeValue(values.minValue),
  maxValue: toRangeValue(values.maxValue),
});

export const toRouteUpdate = (values: RouteFormValues): ApprovalRouteUpdate => ({
  businessUnitId: toBusinessUnitId(values.businessUnitId),
  minValue: toRangeValue(values.minValue),
  maxValue: toRangeValue(values.maxValue),
});
