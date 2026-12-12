import type { components } from '@omf-mes/api-client';

export type Bom = components['schemas']['Bom'];

export type ErpBomComponent = components['schemas']['BomComponent'] & {
  erpChildItemSeq?: number | null;
};
