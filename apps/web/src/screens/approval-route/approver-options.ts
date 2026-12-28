import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { PAGED_SELECT_SIZE, type PagedSource } from '../../patterns/select';
import type { AppUser, SelectOption } from './types';

export interface ApproverOption extends SelectOption {
  appUserId: number;
  approverName: string;
  isActive: boolean;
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

export const useApproverSource = (): PagedSource => {
  const { client } = useApiClient();

  return {
    queryKey: ['approval-route-lookups', 'approver-users'],
    fetchPage: async (q, page) => {
      const data = await runRequest(() =>
        client.GET('/app/users', {
          params: { query: { ...(q === '' ? {} : { q }), page, size: PAGED_SELECT_SIZE } },
        }),
      );
      return {
        options: toApproverOptions(data.items).map((option) => ({
          value: option.value,
          label: option.label,
          data: option,
        })),
        total: data.page.total,
      };
    },
  };
};
