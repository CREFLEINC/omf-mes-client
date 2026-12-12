import { AlertBanner } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useSyncExternalStore } from 'react';

import { deviceTokenKey, type DeviceTokenState } from './load-failure';

export const DeviceExpiredNotice = () =>
  useDeviceExpired() ? (
    <div className="mobile-shell__notice">
      <AlertBanner variant="error" title={messages.httpError.deviceExpired} />
    </div>
  ) : null;

export const useDeviceExpired = (): boolean => {
  const queryClient = useQueryClient();
  const cache = queryClient.getQueryCache();

  return useSyncExternalStore(
    useCallback((notify: () => void) => cache.subscribe(notify), [cache]),
    () => {
      const state = queryClient.getQueryState<DeviceTokenState>(deviceTokenKey);
      return state?.data === 'dead' && state.fetchStatus === 'idle';
    },
  );
};
