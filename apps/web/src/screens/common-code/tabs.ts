import { messages } from '@omf-mes/i18n';

const t = messages.commonCode;

export type CommonCodeTabId = 'code' | 'org' | 'worker' | 'partner';

export interface CommonCodeTabDefinition {
  id: CommonCodeTabId;
  label: string;
}

export const COMMON_CODE_TABS: readonly [CommonCodeTabDefinition, ...CommonCodeTabDefinition[]] = [
  { id: 'code', label: t.tabs.code },
  { id: 'org', label: t.tabs.org },
  { id: 'worker', label: t.tabs.worker },
  { id: 'partner', label: t.tabs.partner },
];

export const resolveTab = (param: string | null): CommonCodeTabDefinition =>
  COMMON_CODE_TABS.find((tab) => tab.id === param) ?? COMMON_CODE_TABS[0];

export const tabSearchParams = (tabId: string): URLSearchParams =>
  new URLSearchParams({ tab: tabId });
