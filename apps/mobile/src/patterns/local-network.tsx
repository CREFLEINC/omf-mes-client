import { AlertBanner } from '@crefle/web-ui';
import { Capacitor, registerPlugin, type PermissionState } from '@capacitor/core';
import { messages } from '@omf-mes/i18n';
import { createContext, use, useCallback, useMemo, useRef, useState, type ReactNode } from 'react';

import { Button } from './button';

const t = messages.deviceRegistration;

export type LocalNetworkPermission = 'granted' | 'denied';

export interface LocalNetworkAccess {
  request(): Promise<LocalNetworkPermission>;
}

interface LocalNetworkPlugin {
  checkPermissions(): Promise<{ localNetwork: PermissionState }>;
  requestPermissions(): Promise<{ localNetwork: PermissionState }>;
}

const LocalNetwork = registerPlugin<LocalNetworkPlugin>('LocalNetwork');

export const createCapacitorLocalNetworkAccess = (): LocalNetworkAccess => ({
  request: async () => {
    if (!Capacitor.isNativePlatform()) return 'granted';

    const current = await LocalNetwork.checkPermissions();
    if (current.localNetwork === 'granted') return 'granted';

    const requested = await LocalNetwork.requestPermissions();
    return requested.localNetwork === 'granted' ? 'granted' : 'denied';
  },
});

export type LocalNetworkStatus = 'unknown' | 'requesting' | LocalNetworkPermission;

interface LocalNetworkState {
  status: LocalNetworkStatus;
  settled: boolean;
  request: () => void;
}

const NOT_REQUIRED: LocalNetworkState = {
  status: 'granted',
  settled: true,
  request: () => undefined,
};

const LocalNetworkContext = createContext<LocalNetworkState>(NOT_REQUIRED);

export const LocalNetworkProvider = ({
  access,
  children,
}: {
  access?: LocalNetworkAccess;
  children: ReactNode;
}) => {
  const accessRef = useRef<LocalNetworkAccess | null>(null);
  accessRef.current ??= access ?? createCapacitorLocalNetworkAccess();
  const inFlight = useRef(false);
  const [status, setStatus] = useState<LocalNetworkStatus>('unknown');
  const [settled, setSettled] = useState(false);

  const request = useCallback(() => {
    if (inFlight.current) return;
    inFlight.current = true;
    setStatus('requesting');

    void accessRef
      .current!.request()
      .catch((): LocalNetworkPermission => 'denied')
      .then((answer) => {
        inFlight.current = false;
        setStatus(answer);
        setSettled(true);
      });
  }, []);

  const value = useMemo(() => ({ status, settled, request }), [status, settled, request]);

  return <LocalNetworkContext value={value}>{children}</LocalNetworkContext>;
};

export const useLocalNetwork = (): LocalNetworkState => use(LocalNetworkContext);

export const LocalNetworkNotice = () => {
  const { status, request } = useLocalNetwork();
  if (status !== 'denied') return null;

  return (
    <AlertBanner
      variant="warning"
      title={t.localNetwork.denied}
      action={
        <Button variant="outlined" onClick={request}>
          {t.retry}
        </Button>
      }
    />
  );
};
