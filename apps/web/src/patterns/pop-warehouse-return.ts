import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { popAccessKeys } from './pop-access';
import { popTerminalWarehouseKeys } from './pop-terminal-warehouse';
import { puToast } from './pop-uniform';
import { popWarehouseSwitchKeys } from './pop-warehouse-switch';
import { popWorkWarehouse, usePopWorkWarehouseId } from './pop-work-warehouse';

const KEPT_KEYS: readonly (readonly unknown[])[] = [
  popAccessKeys.session.slice(0, 2),
  popAccessKeys.terminal(0).slice(0, 2),
  popTerminalWarehouseKeys.list,
  popWarehouseSwitchKeys.all,
];

const isKept = (queryKey: readonly unknown[]): boolean =>
  KEPT_KEYS.some((kept) => kept.every((part, index) => queryKey[index] === part));

export const usePopWarehouseReturn = ({
  defaultId,
  isStale,
  refresh,
}: {
  defaultId: number | null | undefined;
  isStale: boolean;
  refresh: () => Promise<void>;
}): void => {
  const queryClient = useQueryClient();
  const chosenId = usePopWorkWarehouseId();
  const shownId = useRef(chosenId);

  useEffect(() => {
    if (defaultId !== undefined) popWorkWarehouse.rememberDefault(defaultId);
  }, [defaultId]);

  useEffect(() => {
    if (isStale) popWorkWarehouse.revoke();
  }, [isStale]);

  useEffect(() => {
    if (shownId.current === chosenId) return;
    shownId.current = chosenId;
    void queryClient.resetQueries({ predicate: (query) => !isKept(query.queryKey) });

    if (!popWorkWarehouse.takeRevoked()) return;
    puToast(messages.popChrome.header.warehouseSwitch.returned, 'warn');
    void refresh();
  }, [chosenId, queryClient, refresh]);
};
