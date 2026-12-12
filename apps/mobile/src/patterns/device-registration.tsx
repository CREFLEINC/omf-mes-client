import { createContext, use, useCallback, useEffect, useState, type ReactNode } from 'react';

import { clearDeviceToken, readDeviceToken, writeDeviceToken } from './device-token';
import { forgetPlant, readPlantId } from './plant';

export type RegistrationStatus = 'loading' | 'unregistered' | 'registered';

export interface DeviceRegistration {
  status: RegistrationStatus;
  register: (
    token: string,
    verify: () => Promise<void>,
    acknowledge?: () => Promise<void>,
  ) => Promise<void>;
  unregister: () => Promise<void>;
}

const DeviceRegistrationContext = createContext<DeviceRegistration | null>(null);

export const DeviceRegistrationProvider = ({ children }: { children: ReactNode }) => {
  const [status, setStatus] = useState<RegistrationStatus>('loading');

  useEffect(() => {
    let cancelled = false;

    void readDeviceToken()
      .catch(() => null)
      .then(async (token) => {
        await readPlantId().catch(() => null);

        return token;
      })
      .then((token) => {
        if (!cancelled) {
          setStatus(token === null ? 'unregistered' : 'registered');
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const register = useCallback(
    async (token: string, verify: () => Promise<void>, acknowledge?: () => Promise<void>) => {
      await writeDeviceToken(token);

      try {
        await verify();
      } catch (error) {
        await clearDeviceToken().catch(() => undefined);
        await forgetPlant().catch(() => undefined);
        throw error;
      }

      if (acknowledge !== undefined) await acknowledge();

      setStatus('registered');
    },
    [],
  );

  const unregister = useCallback(async () => {
    await clearDeviceToken();

    await forgetPlant().catch(() => undefined);
    setStatus('unregistered');
  }, []);

  return (
    <DeviceRegistrationContext value={{ status, register, unregister }}>
      {children}
    </DeviceRegistrationContext>
  );
};

export const useDeviceRegistration = (): DeviceRegistration => {
  const registration = use(DeviceRegistrationContext);

  if (registration === null) {
    throw new Error('useDeviceRegistration은 DeviceRegistrationProvider 안에서만 쓸 수 있습니다.');
  }

  return registration;
};
