import type { components } from '@omf-mes/api-client';

export type CodeValue = components['schemas']['CodeValue'];
export type CodeValuePageMeta = components['schemas']['PageMeta'];

export interface CodeValueFormValues {
  code: string;
  codeName: string;
  displayOrder: string;
  effectiveFrom: string;
  effectiveTo: string;
}
