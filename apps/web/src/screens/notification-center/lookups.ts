import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';

export interface EventEntry {
  value: string;
  label: string;
}

export interface LookupResult {
  entries: EventEntry[];
  isError: boolean;
}

const EMPTY_ENTRIES: EventEntry[] = [];

export const lookupKeys = {
  events: ['notification-center-lookups', 'events'] as const,
};

export const useNotificationEventOptions = (): LookupResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: lookupKeys.events,
    queryFn: ({ signal }) => runRequest(() => client.GET('/app/notification-events', { signal })),
  });

  return {
    entries:
      query.data?.items.map((item) => ({ value: item.eventCode, label: item.eventName })) ??
      EMPTY_ENTRIES,
    isError: query.isError,
  };
};

export const describeEvent = (code: string, entries: readonly EventEntry[]): string => {
  const label = entries.find((entry) => entry.value === code)?.label;

  return label === undefined || label.trim() === '' ? code : label;
};

export const withCurrentEvent = (entries: readonly EventEntry[], current: string): EventEntry[] =>
  current === '' || entries.some((entry) => entry.value === current)
    ? [...entries]
    : [{ value: current, label: current }, ...entries];
