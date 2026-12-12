import { messages } from '@omf-mes/i18n';

const t = messages.usersRoles;

export type UsersRolesTabId = 'users' | 'roles';

export interface UsersRolesTabDefinition {
  id: UsersRolesTabId;
  label: string;
}

export const USERS_ROLES_TABS: readonly [UsersRolesTabDefinition, ...UsersRolesTabDefinition[]] = [
  { id: 'users', label: t.tabs.users },
  { id: 'roles', label: t.tabs.roles },
];

export const resolveTab = (param: string | null): UsersRolesTabDefinition =>
  USERS_ROLES_TABS.find((tab) => tab.id === param) ?? USERS_ROLES_TABS[0];

export const tabSearchParams = (tabId: string): URLSearchParams =>
  new URLSearchParams({ tab: tabId });
