import { messages } from '@omf-mes/i18n';

import type { RoutingHeaderFormValues } from './types';

const t = messages.routing.validation;

export const ROUTING_HEADER_FORM_FIELDS: readonly string[] = ['routingCode'];

export const validateRoutingHeader = (
  values: RoutingHeaderFormValues,
  mode: 'create' | 'edit' = 'edit',
): Record<string, string> => {
  const errors: Record<string, string> = {};

  if (mode === 'edit') {
    if (values.routingCode === '') {
      errors.routingCode = t.required;
    } else if (values.routingCode.trim() === '') {
      errors.routingCode = t.codeBlank;
    }
  }

  return errors;
};
