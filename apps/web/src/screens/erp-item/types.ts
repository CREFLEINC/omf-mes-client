import type { components } from '@omf-mes/api-client';

export type ErpItem = components['schemas']['Item'] & {
  erpSpec?: string | null;
  erpItemGroupCode?: string | null;
};

export type PageMeta = components['schemas']['PageMeta'];

export interface ErpItemListResult {
  items: ErpItem[];
  page: PageMeta;
}

export interface SelectOption {
  value: string;
  label: string;
}
