import { messages } from '@omf-mes/i18n';

const t = messages.itemExtendedAttrs;

export type ItemExtendedAttrsTabId = 'attrs' | 'uom' | 'res';

export interface ItemExtendedAttrsTabDefinition {
  id: ItemExtendedAttrsTabId;
  label: string;
}

export const TAB_KEY = 'tab';

export const ITEM_EXTENDED_ATTRS_TABS: readonly [
  ItemExtendedAttrsTabDefinition,
  ...ItemExtendedAttrsTabDefinition[],
] = [
  { id: 'attrs', label: t.tabs.attrs },
  { id: 'uom', label: t.tabs.uomConversion },
  { id: 'res', label: t.tabs.resourceMap },
];

export const ITEM_DETAIL_TABS = ITEM_EXTENDED_ATTRS_TABS;

export const DEFAULT_TAB_ID: ItemExtendedAttrsTabId = ITEM_EXTENDED_ATTRS_TABS[0].id;

export const resolveTab = (param: string | null): ItemExtendedAttrsTabDefinition =>
  ITEM_EXTENDED_ATTRS_TABS.find((tab) => tab.id === param) ?? ITEM_EXTENDED_ATTRS_TABS[0];
