import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, type ReactNode } from 'react';
import { useLocation } from 'react-router';

import { AppUpdateContext, useAppUpdate } from '../patterns/app-update/use-app-update';
import { DeviceExpiredNotice, useDeviceExpired } from '../patterns/device-expired-notice';
import { useDeviceRegistration } from '../patterns/device-registration';
import { deviceTokenKey } from '../patterns/load-failure';
import { useLocalNetwork } from '../patterns/local-network';
import { RequiredUpdateScreen } from '../screens/app-update/required-update-screen';
import { DeviceRegistrationScreen } from '../screens/device-registration/screen';

const t = messages.deviceRegistration;

const HOME_PATH = '/';

const OUTBOX_PATH = '/outbox';

export const ShellGate = ({ children }: { children: ReactNode }) => {
  const { status } = useDeviceRegistration();
  const queryClient = useQueryClient();
  const expired = useDeviceExpired();
  const { pathname } = useLocation();
  const update = useAppUpdate();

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
  const { decision } = update;
  const work =
    decision.kind === 'required' && pathname !== OUTBOX_PATH ? (
      <RequiredUpdateScreen release={decision.release} />
    ) : (
      children
    );

  return (
    <AppUpdateContext value={update}>
      <DeviceExpiredNotice />
      {workHidden ? null : work}
    </AppUpdateContext>
  );
};
