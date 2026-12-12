import { messages } from '@omf-mes/i18n';

import type { PolicyFilters, RatioFormValues, ScopeValues } from './types';

export interface CodeOption {
  value: string;
  label: string;
}

export const emptyScope: ScopeValues = {
  itemId: '',
  processId: '',
  plantId: '',
  businessUnitId: '',
};

export const defaultPolicyFilters: PolicyFilters = { effectiveOn: '' };

export const emptyRatioForm = (): RatioFormValues => ({
  scope: { ...emptyScope },
  ratio: '',
  effectiveFrom: '',
  effectiveTo: '',
});

export const orNotRecorded = (value: string | null | undefined): string =>
  value === null || value === undefined || value === ''
    ? messages.shotConversion.fields.notRecorded
    : value;
