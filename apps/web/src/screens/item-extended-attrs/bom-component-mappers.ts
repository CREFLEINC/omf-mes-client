import type { components } from '@omf-mes/api-client';

type BomComponent = components['schemas']['BomComponent'];
type BomComponentUpdate = components['schemas']['BomComponentUpdate'];

export interface BomComponentFormValues {
  routingOperationId: string;
  actualUseProcessId: string;
  lotTraceRequired: boolean;
  backflushAllowed: boolean;
}

export const BOM_COMPONENT_FORM_FIELDS: readonly string[] = [
  'routingOperationId',
  'lotTraceRequired',
  'backflushAllowed',
];

const optionalNumberText = (value: number | null | undefined): string =>
  value === null || value === undefined ? '' : String(value);

export const componentToFormValues = (component: BomComponent): BomComponentFormValues => ({
  routingOperationId: optionalNumberText(component.routingOperationId),
  actualUseProcessId: optionalNumberText(component.actualUseProcessId),
  lotTraceRequired: component.lotTraceRequired,
  backflushAllowed: component.backflushAllowed,
});

export const toBomComponentUpdate = (values: BomComponentFormValues): BomComponentUpdate => ({
  routingOperationId: values.routingOperationId === '' ? null : Number(values.routingOperationId),
  actualUseProcessId: values.actualUseProcessId === '' ? null : Number(values.actualUseProcessId),
  lotTraceRequired: values.lotTraceRequired,
  backflushAllowed: values.backflushAllowed,
});

export const isSameBomComponentValues = (
  a: BomComponentFormValues,
  b: BomComponentFormValues,
): boolean =>
  a.routingOperationId === b.routingOperationId &&
  a.actualUseProcessId === b.actualUseProcessId &&
  a.lotTraceRequired === b.lotTraceRequired &&
  a.backflushAllowed === b.backflushAllowed;
