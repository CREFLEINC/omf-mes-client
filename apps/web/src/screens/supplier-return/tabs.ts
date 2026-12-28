import { messages } from '@omf-mes/i18n';

const t = messages.supplierReturn;

export const SUPPLIER_RETURN_TABS = ['register', 'history'] as const;

export type SupplierReturnTab = (typeof SUPPLIER_RETURN_TABS)[number];

export const TAB_KEY = 'tab';

const DEFAULT_TAB: SupplierReturnTab = 'register';

const TAB_LABELS: Record<SupplierReturnTab, string> = {
  register: t.tabs.register,
  history: t.tabs.history,
};

export const tabLabel = (tab: SupplierReturnTab): string => TAB_LABELS[tab];

export const readTab = (params: URLSearchParams): SupplierReturnTab =>
  SUPPLIER_RETURN_TABS.find((tab) => tab === params.get(TAB_KEY)) ?? DEFAULT_TAB;

export const withTab = (params: URLSearchParams, tab: SupplierReturnTab): URLSearchParams => {
  const next = new URLSearchParams(params);

  if (tab === DEFAULT_TAB) next.delete(TAB_KEY);
  else next.set(TAB_KEY, tab);

  return next;
};
