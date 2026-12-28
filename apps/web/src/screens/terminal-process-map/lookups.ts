import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchCodeValueList } from '../../patterns/code-value-list';
import { masterName } from '../../patterns/master-name';
import { fetchPlantList } from '../../patterns/plant-list';
import { runRequest } from '../../patterns/request';
import type { LookupEntry, PageMeta, SelectOption } from './types';
import { fetchAllPages } from '../../patterns/fetch-all-pages';

const t = messages.terminalProcessMap;

export interface LookupResult {
  entries: LookupEntry[];
  truncated: boolean;
  isError: boolean;
  error: unknown;
  isLoading: boolean;
  refetch: () => void;
}

const EMPTY_ENTRIES: LookupEntry[] = [];

const isTruncated = (page: PageMeta, shown: number): boolean => page.total > shown;

export const lookupNote = (lookup: LookupResult, failed: string): string | undefined => {
  if (lookup.isError) return failed;
  if (lookup.truncated) return t.terminal.lookupTruncated;

  return undefined;
};

export const lookupKeys = {
  plants: ['terminal-process-map-lookups', 'plants'] as const,
  processes: ['terminal-process-map-lookups', 'processes'] as const,
};

export const usePlantOptions = (): LookupResult => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: lookupKeys.plants,
    queryFn: (context) => fetchPlantList(context, client, { includeInactive: false }),
  });
  const data = query.data;

  return {
    entries:
      data?.items.map((item) => ({
        value: String(item.plantId),
        label: `${item.plantCode} · ${item.plantName}`,
        isActive: item.isActive,
      })) ?? EMPTY_ENTRIES,
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError: query.isError,
    error: query.error,
    isLoading: query.isPending,
    refetch: () => {
      void query.refetch();
    },
  };
};

export const processLabelOf = (
  entries: readonly LookupEntry[],
  row: { processId: number; processName: string },
): string =>
  entries.find((entry) => entry.value === String(row.processId))?.label ?? row.processName;

export interface ProcessEntry extends LookupEntry {
  code: string;
  name: string;
  plantId?: number;
}

export interface ProcessLookupResult extends LookupResult {
  entries: ProcessEntry[];
}

const EMPTY_PROCESS_ENTRIES: ProcessEntry[] = [];

export const useProcessOptions = (): ProcessLookupResult => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: lookupKeys.processes,
    queryFn: ({ signal }) =>
      fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/processes', { params: { query: { page, size } }, signal }),
        ),
      ),
  });
  const data = query.data;

  return {
    entries:
      data?.items.map((item) => ({
        value: String(item.processId),
        label: `${item.processCode} · ${item.processName}`,
        code: item.processCode,
        name: item.processName,
        isActive: item.isActive,
        plantId: item.plantId,
      })) ?? EMPTY_PROCESS_ENTRIES,
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError: query.isError,
    error: query.error,
    isLoading: query.isPending,
    refetch: () => {
      void query.refetch();
    },
  };
};

interface CodeEntry {
  value: string;
  label: string;
  isActive: boolean;
}

const EMPTY_CODES: CodeEntry[] = [];

export interface CodeLookup {
  nameOf: (code: string) => string;
  entries: readonly CodeEntry[];
}

const useCodeLookup = (
  groupCode: string,
  shortNames: Readonly<Record<string, string>> = {},
): CodeLookup => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: ['terminal-process-map', 'code-names', groupCode] as const,
    queryFn: async (context) => {
      const data = await fetchCodeValueList(context, client, {
        codeGroupCode: groupCode,
        includeInactive: true,
      });

      return [...data.items]
        .sort((left, right) => left.displayOrder - right.displayOrder)
        .map((value) => ({
          value: value.code,
          label: shortNames[value.code] ?? masterName(value, value.codeName),
          isActive: value.isActive,
        }));
    },
  });
  const entries = query.data ?? EMPTY_CODES;

  return {
    nameOf: (code) => entries.find((entry) => entry.value === code)?.label ?? code,
    entries,
  };
};

export const codeSelectOptions = (lookup: CodeLookup, selected: string): SelectOption[] => {
  const options = lookup.entries
    .filter((entry) => entry.isActive || entry.value === selected)
    .map((entry) => ({
      value: entry.value,
      label: entry.isActive
        ? entry.label
        : `${entry.label}${messages.common.reference.inactiveSuffix}`,
    }));

  return selected === '' || options.some((option) => option.value === selected)
    ? options
    : [...options, { value: selected, label: selected }];
};

export interface TerminalCodeNames {
  type: (code: string) => string;
  status: (code: string) => string;
  typeLookup: CodeLookup;
  statusLookup: CodeLookup;
}

const TYPE_SHORT_NAMES: Readonly<Record<string, string>> = {
  POP: 'POP',
  MOBILE: 'PDA',
  TRACKING_SYSTEM: 'SYS',
};

export const useTerminalCodeNames = (): TerminalCodeNames => {
  const typeLookup = useCodeLookup('TERMINAL_TYPE', TYPE_SHORT_NAMES);
  const statusLookup = useCodeLookup('TERMINAL_STATUS');

  return { type: typeLookup.nameOf, status: statusLookup.nameOf, typeLookup, statusLookup };
};
