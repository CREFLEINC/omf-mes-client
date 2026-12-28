import { useQuery } from '@tanstack/react-query';

import { useApiClient } from './api-context';
import { usePopIdentity } from './pop-identity';
import { isLabelHubPath } from './pop-label-hub';
import { POP_SCREENS, type PopScreen } from './pop-screen-catalog';
import { usePopViewMode } from './pop-view-mode';
import { runRequest } from './request';

export type PopAccessState = 'loading' | 'unknown' | 'empty' | 'ready';

export interface PopAccess {
  state: PopAccessState;
  screens: readonly PopScreen[];
}

interface AccessCodes {
  codes?: string[];
}

export const popAccessKeys = {
  session: ['pop', 'session', 'permissions'] as const,
  terminal: (terminalId: number) => ['pop', 'terminal', 'accessible-screens', terminalId] as const,
};

const SESSION_STALE_MS = 5 * 60 * 1000;

export const useAccessiblePopScreens = (): PopAccess => {
  const { client } = useApiClient();
  const { terminalId, equipment, warehouseId = null } = usePopIdentity();
  const isPc = usePopViewMode(warehouseId) === 'pc';

  const query = useQuery({
    queryKey: terminalId === null ? popAccessKeys.session : popAccessKeys.terminal(terminalId),
    staleTime: SESSION_STALE_MS,
    queryFn: async ({ signal }): Promise<AccessCodes> => {
      if (terminalId === null) {
        const session = await runRequest(() => client.GET('/app/sessions/current', { signal }));
        return { codes: session.permissions };
      }

      const policy = await runRequest(() =>
        client.GET('/mdm/terminals/{terminalId}/accessible-screens', {
          params: { path: { terminalId } },
          signal,
        }),
      );
      return { codes: policy.screenCodes };
    },
  });

  if (query.isPending) return { state: 'loading', screens: [] };
  if (query.isError) return { state: 'unknown', screens: [] };

  const permissions = query.data?.codes;

  if (permissions === undefined) return { state: 'unknown', screens: [] };

  const granted = new Set(permissions);
  const screens = POP_SCREENS.filter(
    (screen) =>
      granted.has(screen.code) &&
      (warehouseId === null ||
        screen.group !== 'production' ||
        (isPc && isLabelHubPath(screen.path))) &&
      (screen.needsEquipment !== true || equipment !== null),
  );

  return { state: screens.length === 0 ? 'empty' : 'ready', screens };
};
