import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, type ReactNode } from 'react';
import { useLocation } from 'react-router';

import { DeviceExpiredNotice, useDeviceExpired } from '../patterns/device-expired-notice';
import { useDeviceRegistration } from '../patterns/device-registration';
import { deviceTokenKey } from '../patterns/load-failure';
import { useLocalNetwork } from '../patterns/local-network';
import { DeviceRegistrationScreen } from '../screens/device-registration/screen';

const t = messages.deviceRegistration;

const HOME_PATH = '/';

export const ShellGate = ({ children }: { children: ReactNode }) => {
  const { status } = useDeviceRegistration();
  const queryClient = useQueryClient();
  const expired = useDeviceExpired();
  const { pathname } = useLocation();

  useEffect(() => {
    if (status === 'unregistered') {
      queryClient.removeQueries({ queryKey: deviceTokenKey });
    }
  }, [queryClient, status]);

  const localNetwork = useLocalNetwork();
  const { request: requestLocalNetwork } = localNetwork;
  const askLocalNetwork = status !== 'loading' && localNetwork.status === 'unknown';

  useEffect(() => {
    if (askLocalNetwork) {
      requestLocalNetwork();
    }
  }, [askLocalNetwork, requestLocalNetwork]);

  if (status === 'loading' || !localNetwork.settled) {
    return <p role="status">{t.checking}</p>;
  }

  if (status === 'unregistered') {
    return <DeviceRegistrationScreen />;
  }

  const workHidden = expired && pathname !== HOME_PATH;

  return (
    <>
      <DeviceExpiredNotice />
      {workHidden ? null : children}
    </>
  );
};
