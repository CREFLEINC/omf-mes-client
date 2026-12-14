import type { ApiClient } from '@omf-mes/api-client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, use, useCallback, useEffect } from 'react';
import { useLocation } from 'react-router';

import { useApiClient } from '../api-context';
import { useDeviceExpired } from '../device-expired-notice';
import { useDeviceRegistration } from '../device-registration';
import { readLocal, writeLocal } from '../local-store';
import { plantToday } from '../plant-time';
import { decideUpdate, type ReleaseLookup, type UpdateDecision } from './decide';
import { useAppUpdater } from './native';

export const APP_UPDATE_SNOOZED_KEY = 'app-update-snoozed-on';

export const mobileReleaseKey = ['mobile-release', 'latest'] as const;

const currentVersionKey = ['mobile-release', 'current-version-code'] as const;

const snoozedOnKey = ['mobile-release', 'snoozed-on'] as const;

const HOME_PATH = '/screens';

const NOT_FOUND = 404;

const NO_DECISION: UpdateDecision = { kind: 'none' };

export interface AppUpdate {
  decision: UpdateDecision;
  snooze(): Promise<void>;
}

const lookupRelease = async (client: ApiClient['client']): Promise<ReleaseLookup> => {
  try {
    const { data, response } = await client.GET('/app/mobile-releases/latest');

    if (response.status === NOT_FOUND) return { status: 'none' };
    if (!response.ok || data === undefined) return { status: 'failed' };

    return { status: 'found', release: data };
  } catch {
    return { status: 'failed' };
  }
};

export const useAppUpdate = (): AppUpdate => {
  const { client } = useApiClient();
  const updater = useAppUpdater();
  const { status } = useDeviceRegistration();
  const expired = useDeviceExpired();
  const { pathname } = useLocation();
  const queryClient = useQueryClient();

  const version = useQuery({
    queryKey: currentVersionKey,
    queryFn: () => updater.currentVersionCode().catch(() => null),
    staleTime: Infinity,
  });
  const snoozedOn = useQuery({
    queryKey: snoozedOnKey,
    queryFn: () => readLocal(APP_UPDATE_SNOOZED_KEY).catch(() => null),
    staleTime: Infinity,
  });

  const currentVersionCode = version.data ?? null;
  const enabled = status === 'registered' && !expired && currentVersionCode !== null;

  const release = useQuery({
    queryKey: mobileReleaseKey,
    queryFn: () => lookupRelease(client),
    enabled,
  });

  const { refetch } = release;
  const atHome = pathname === HOME_PATH;

  useEffect(() => {
    if (enabled && atHome) {
      void refetch({ cancelRefetch: false });
    }
  }, [enabled, atHome, refetch]);

  const snooze = useCallback(async () => {
    const today = plantToday();
    queryClient.setQueryData(snoozedOnKey, today);
    await writeLocal(APP_UPDATE_SNOOZED_KEY, today);
  }, [queryClient]);

  const decision =
    !enabled || release.data === undefined || snoozedOn.data === undefined
      ? NO_DECISION
      : decideUpdate({
          currentVersionCode,
          lookup: release.data,
          snoozedOn: snoozedOn.data,
          today: plantToday(),
        });

  return { decision, snooze };
};

export const AppUpdateContext = createContext<AppUpdate | null>(null);

export const useProvidedAppUpdate = (): AppUpdate | null => use(AppUpdateContext);
