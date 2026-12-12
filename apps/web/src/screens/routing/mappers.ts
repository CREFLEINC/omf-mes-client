import type { components } from '@omf-mes/api-client';

import type { Routing, RoutingHeaderFormValues } from './types';

type RoutingUpdate = components['schemas']['RoutingUpdate'];
type RoutingCreate = components['schemas']['RoutingCreate'];

export const routingToFormValues = (routing: Routing): RoutingHeaderFormValues => ({
  routingCode: routing.routingCode,
  effectiveFrom: routing.effectiveFrom ?? '',
  effectiveTo: routing.effectiveTo ?? '',
});

export const emptyHeaderFormValues = (): RoutingHeaderFormValues => ({
  routingCode: '',
  effectiveFrom: '',
  effectiveTo: '',
});

export const toRoutingUpdate = (values: RoutingHeaderFormValues): RoutingUpdate => ({
  routingCode: values.routingCode.trim(),
  ...(values.effectiveFrom === '' ? {} : { effectiveFrom: values.effectiveFrom }),
  effectiveTo: values.effectiveTo === '' ? null : values.effectiveTo,
});

export const toRoutingCreate = (
  values: RoutingHeaderFormValues,
  itemId: number,
): RoutingCreate => ({
  ...toRoutingUpdate(values),
  routingCode: values.routingCode.trim() === '' ? undefined : values.routingCode.trim(),
  itemId,
});

export const isSameHeaderValues = (
  a: RoutingHeaderFormValues,
  b: RoutingHeaderFormValues,
): boolean =>
  a.routingCode === b.routingCode &&
  a.effectiveFrom === b.effectiveFrom &&
  a.effectiveTo === b.effectiveTo;
