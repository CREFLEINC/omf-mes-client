import { messages } from '@omf-mes/i18n';

const t = messages.disposalIssue;

export const DISPOSAL_ISSUE_TABS = ['disposal', 'history'] as const;

export type DisposalIssueTab = (typeof DISPOSAL_ISSUE_TABS)[number];

export const DEFAULT_TAB: DisposalIssueTab = 'disposal';

export const TAB_KEY = 'tab';

const TAB_LABELS: Record<DisposalIssueTab, string> = {
  disposal: t.tabs.disposal,
  history: t.tabs.history,
};

export const tabLabel = (tab: DisposalIssueTab): string => TAB_LABELS[tab];

export const readTab = (params: URLSearchParams): DisposalIssueTab => {
  const raw = params.get(TAB_KEY);

  return DISPOSAL_ISSUE_TABS.find((tab) => tab === raw) ?? DEFAULT_TAB;
};

export const toTabParam = (tab: DisposalIssueTab): string | null =>
  tab === DEFAULT_TAB ? null : tab;
