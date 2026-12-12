import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { toDecimalText } from './decimal-text';

type Bom = components['schemas']['Bom'];
type BomComponent = components['schemas']['BomComponent'];

const t = messages.itemExtendedAttrs.component;

export const scrapRateText = (scrapRate: number): string => toDecimalText(scrapRate);

export const requiredQtyText = (requiredQty: number, uomLabel: string): string =>
  t.values.quantity(toDecimalText(requiredQty), uomLabel);

export const processText = (registeredLabel: string, actualLabel: string): string =>
  t.values.process(registeredLabel, actualLabel);

export const extensionLabels = (component: BomComponent): string[] => {
  const labels: string[] = [];

  if (component.lotTraceRequired) labels.push(t.values.lotTraceRequired);
  if (component.backflushAllowed) labels.push(t.values.backflushAllowed);

  return labels;
};

export const componentRowName = (sequenceNo: number, itemLabel: string): string =>
  `${String(sequenceNo)}. ${itemLabel}`;

export const bomName = (bom: Bom): string =>
  messages.itemExtendedAttrs.bom.values.name(bom.bomCode, bom.bomVersion);
