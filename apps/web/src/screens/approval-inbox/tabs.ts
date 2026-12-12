import { messages } from '@omf-mes/i18n';

const t = messages.approvalInbox;

export const INBOX_TABS = ['pending', 'requested', 'all'] as const;

export type InboxTab = (typeof INBOX_TABS)[number];

export const DEFAULT_TAB: InboxTab = 'pending';

export const canSeeAllRequests = false as boolean;

export interface TabScopeQuery {
  assignedToMe?: boolean;
  pendingOnly?: boolean;
  requestedByMe?: boolean;
}

const TAB_SCOPE_QUERIES: Record<InboxTab, TabScopeQuery> = {
  pending: { assignedToMe: true, pendingOnly: true },
  requested: { requestedByMe: true },
  all: {},
};

export const toTabScopeQuery = (tab: InboxTab): TabScopeQuery => ({ ...TAB_SCOPE_QUERIES[tab] });

const TAB_LABELS: Record<InboxTab, string> = {
  pending: t.tabs.pending,
  requested: t.tabs.requested,
  all: t.tabs.all,
};

export const tabLabel = (tab: InboxTab): string => TAB_LABELS[tab];

export const visibleTabs = (canSeeAll: boolean): InboxTab[] =>
  INBOX_TABS.filter((tab) => tab !== 'all' || canSeeAll);

export const readTab = (raw: string | null, canSeeAll: boolean): InboxTab => {
  const allowed = visibleTabs(canSeeAll);
  const found = allowed.find((tab) => tab === raw);

  return found ?? DEFAULT_TAB;
};
