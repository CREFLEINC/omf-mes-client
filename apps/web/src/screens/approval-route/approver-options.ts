import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { AppUser, PageMeta, SelectOption } from './types';

const t = messages.approvalRoute;

export interface ApproverOption extends SelectOption {
  appUserId: number;
  approverName: string;
  isActive: boolean;
}

export interface ApproverLookup {
  options: ApproverOption[];
  isError: boolean;
  truncated: boolean;
  refetch: () => void;
}

const toApproverName = (user: AppUser): string =>
  user.userName === '' ? user.loginId : user.userName;

export const toApproverOptions = (users: readonly AppUser[]): ApproverOption[] =>
  users.map((user) => {
    const approverName = toApproverName(user);

    return {
      value: String(user.appUserId),
      label: user.userName === '' ? user.loginId : `${approverName} · ${user.loginId}`,
      appUserId: user.appUserId,
      approverName,
      isActive: user.isActive,
    };
  });

export const approverNote = (lookup: ApproverLookup): string | undefined => {
  if (lookup.isError) return t.notes.approverListFailed;
  if (lookup.truncated) return t.notes.approverListTruncated;

  return undefined;
};

const EMPTY_OPTIONS: ApproverOption[] = [];

const isTruncated = (page: PageMeta, shown: number): boolean => page.total > shown;

export const approverKeys = {
  users: ['approval-route-lookups', 'approver-users'] as const,
};

export const useApproverLookup = (enabled: boolean): ApproverLookup => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: approverKeys.users,
    enabled,
    queryFn: ({ signal }) => runRequest(() => client.GET('/app/users', { signal })),
  });

  const data = query.data;

  return {
    options: data === undefined ? EMPTY_OPTIONS : toApproverOptions(data.items),
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError: query.isError,
    refetch: () => {
      void query.refetch();
    },
  };
};
