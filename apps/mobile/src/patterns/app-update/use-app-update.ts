import type { ApiClient, MobileRelease } from '@omf-mes/api-client';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { createContext, use, useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router';

import { useApiClient } from '../api-context';
import { useDeviceExpired } from '../device-expired-notice';
import { useDeviceRegistration } from '../device-registration';
import { readLocal, removeLocal, writeLocal } from '../local-store';
import { plantToday } from '../plant-time';
import { decideUpdate, type ReleaseLookup, type UpdateDecision } from './decide';
import { useAppUpdater } from './native';

export const APP_UPDATE_SNOOZED_KEY = 'app-update-snoozed-on';

export const mobileReleaseKey = ['mobile-release', 'latest'] as const;

const currentVersionKey = ['mobile-release', 'current-version-code'] as const;

const snoozedOnKey = ['mobile-release', 'snoozed-on'] as const;

const HOME_PATH = '/screens';

const NOT_FOUND = 404;

const DATE_CHECK_MS = 60_000;

const NO_DECISION: UpdateDecision = { kind: 'none' };

export interface AppUpdate {
  decision: UpdateDecision;
  snooze(): Promise<void>;
  /** 새로고침(#2604) — 판을 다시 묻고, 단말보다 높은 판이면 오늘의 「나중에」를 풀어 안내를 다시 띄운다. 최신 · 실패면 조용히 둔다. */
  recheck(): Promise<void>;
}

const SHA256 = /^[0-9a-f]{64}$/;

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0;

const isMobileRelease = (body: unknown): body is MobileRelease => {
  if (typeof body !== 'object' || body === null) return false;

  const candidate = body as Record<string, unknown>;

  return (
    isCount(candidate.versionCode) &&
    isCount(candidate.minRequiredVersionCode) &&
    isCount(candidate.sizeBytes) &&
    candidate.sizeBytes > 0 &&
    typeof candidate.required === 'boolean' &&
    typeof candidate.versionName === 'string' &&
    typeof candidate.publishedAt === 'string' &&
    typeof candidate.sha256 === 'string' &&
    SHA256.test(candidate.sha256)
  );
};

const usePlantToday = (): string => {
  const [today, setToday] = useState(plantToday);

  useEffect(() => {
    const timer = setInterval(() => {
      setToday(plantToday());
    }, DATE_CHECK_MS);

    return () => {
      clearInterval(timer);
    };
  }, []);

  return today;
};

const lookupRelease = async (client: ApiClient['client']): Promise<ReleaseLookup> => {
  try {
    const { data, response } = await client.GET('/app/mobile-releases/latest');

    if (response.status === NOT_FOUND) return { status: 'none' };
    if (!response.ok || !isMobileRelease(data)) return { status: 'failed' };

    return { status: 'found', release: data };
  } catch {
    return { status: 'failed' };
  }
};

export const refreshRelease = (
  queryClient: QueryClient,
  client: ApiClient['client'],
): Promise<ReleaseLookup> =>
  queryClient.fetchQuery({
    queryKey: mobileReleaseKey,
    queryFn: () => lookupRelease(client),
    staleTime: 0,
  });

export const useAppUpdate = (): AppUpdate => {
  const { client } = useApiClient();
  const updater = useAppUpdater();
  const { status } = useDeviceRegistration();
  const expired = useDeviceExpired();
  const { pathname } = useLocation();
  const queryClient = useQueryClient();
  const today = usePlantToday();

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
    const snoozedDay = plantToday();
    queryClient.setQueryData(snoozedOnKey, snoozedDay);
    await writeLocal(APP_UPDATE_SNOOZED_KEY, snoozedDay);
  }, [queryClient]);

  const recheck = useCallback(async () => {
    if (!enabled || currentVersionCode === null) return;
    const { data } = await refetch({ cancelRefetch: false });
    if (data?.status !== 'found' || data.release.versionCode <= currentVersionCode) return;
    queryClient.setQueryData(snoozedOnKey, null);
    await removeLocal(APP_UPDATE_SNOOZED_KEY);
  }, [enabled, currentVersionCode, refetch, queryClient]);

  const decision =
    !enabled || release.data === undefined || snoozedOn.data === undefined
      ? NO_DECISION
      : decideUpdate({
          currentVersionCode,
          lookup: release.data,
          snoozedOn: snoozedOn.data,
          today,
        });

  return { decision, snooze, recheck };
};

export const AppUpdateContext = createContext<AppUpdate | null>(null);

export const useProvidedAppUpdate = (): AppUpdate | null => use(AppUpdateContext);
