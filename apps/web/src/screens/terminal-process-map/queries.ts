import type {
  TerminalCreateWithWarehouses,
  TerminalUpdateWithWarehouses,
  components,
} from '@omf-mes/api-client';
import { EVERY_PAGE_LIMIT } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { plantIdQuery, useMasterDataPlant } from '../../patterns/master-data-plant';
import { useApiClient } from '../../patterns/api-context';
import { requireIfMatch, useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest } from '../../patterns/request';
import type { TerminalFilters } from './filters';
import {
  nameWarehouseError,
  nextTerminalCode,
  warehouseFieldsOf,
  type TerminalDraft,
} from './terminal-draft';
import {
  toProcessRowView,
  toTerminalView,
  toTokenView,
  type ProcessRowView,
  type TerminalListResult,
  type TerminalView,
  type TokenView,
} from './types';

type TerminalProcessReplaceForward = components['schemas']['TerminalProcessReplace'];

type Terminal = components['schemas']['Terminal'];
type TerminalCreate = TerminalCreateWithWarehouses;
type TerminalUpdate = TerminalUpdateWithWarehouses;
type TerminalProcessReplace = TerminalProcessReplaceForward;
type TerminalRegistrationToken = components['schemas']['TerminalRegistrationToken'];

export const terminalKeys = {
  all: ['terminal-process-map'] as const,
  list: (filters: TerminalFilters, plantId: string) =>
    [
      'terminal-process-map',
      'list',
      plantId,
      filters.q,
      filters.includeInactive,
      filters.registration,
      filters.type,
      filters.equipment,
      filters.warehouse,
      filters.page,
      filters.size,
    ] as const,
  terminal: (terminalId: number | null) =>
    ['terminal-process-map', 'terminal', terminalId ?? 0] as const,
  processes: (terminalId: number | null) =>
    ['terminal-process-map', 'processes', terminalId ?? 0] as const,
};

export const terminalDetailPath = (terminalId: number): string =>
  `/mdm/terminals/${String(terminalId)}`;

export const processesPath = (terminalId: number): string =>
  `/mdm/terminals/${String(terminalId)}/processes`;

const toListQuery = (filters: TerminalFilters, plantId: string) => ({
  ...plantIdQuery(plantId),
  ...(filters.q === '' ? {} : { q: filters.q }),
  ...(filters.includeInactive ? { includeInactive: true } : {}),
  ...(filters.registration === ''
    ? {}
    : {
        registrationStatusCode:
          filters.registration === 'registered'
            ? ('REGISTERED' as const)
            : ('UNREGISTERED' as const),
      }),
  ...(filters.type === '' ? {} : { terminalTypeCode: filters.type }),
  ...(filters.equipment === '' ? {} : { equipmentId: Number(filters.equipment) }),
  ...(filters.warehouse === '' ? {} : { warehouseId: Number(filters.warehouse) }),
  page: filters.page,
  size: filters.size,
});

const COUNT_PAGE_SIZE = 1;

export const useTerminals = (
  filters: TerminalFilters,
  plantId: string,
  enabled = true,
): UseQueryResult<TerminalListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: terminalKeys.list(filters, plantId),
    enabled,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/terminals', { params: { query: toListQuery(filters, plantId) }, signal }),
      ).then((data) => ({
        items: data.items.map(toTerminalView),
        page: data.page,
      })),
  });
};

const LOCATE_PAGE_SIZE = 200;

export const useLocateTerminal = (): ((
  filters: TerminalFilters,
  plantId: string,
  terminalId: number,
) => Promise<number | null>) => {
  const { client } = useApiClient();

  return async (filters, plantId, terminalId) => {
    for (let page = 1; page <= EVERY_PAGE_LIMIT; page += 1) {
      const data = await runRequest(() =>
        client.GET('/mdm/terminals', {
          params: { query: { ...toListQuery(filters, plantId), page, size: LOCATE_PAGE_SIZE } },
        }),
      );
      const index = data.items.findIndex((item) => item.terminalId === terminalId);

      if (index !== -1) {
        return Math.floor(((page - 1) * LOCATE_PAGE_SIZE + index) / filters.size) + 1;
      }
      if (page * LOCATE_PAGE_SIZE >= data.page.total || data.items.length === 0) return null;
    }

    return null;
  };
};

const CODE_SCAN_SIZE = 200;

export const useNextTerminalCode = (typeCode: string, digits = 3): string | null => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: [...terminalKeys.all, 'next-code', typeCode] as const,
    enabled: typeCode !== '',
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/terminals', {
          params: {
            query: { q: `${typeCode}-`, includeInactive: true, page: 1, size: CODE_SCAN_SIZE },
          },
          signal,
        }),
      ),
  });
  const data = query.data;

  if (typeCode === '' || data === undefined || data.page.total > data.items.length) return null;

  return nextTerminalCode(
    typeCode,
    data.items.map((item) => item.terminalCode),
    digits,
  );
};

export const useTerminalDetail = (terminalId: number | null): UseQueryResult<TerminalView> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: terminalKeys.terminal(terminalId),
    enabled: terminalId !== null,
    queryFn: ({ signal }) => {
      if (terminalId === null) throw new Error('단말을 고르기 전에는 상세를 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/mdm/terminals/{terminalId}', { params: { path: { terminalId } }, signal }),
      ).then(toTerminalView);
    },
  });
};

export const useTerminalProcesses = (
  terminalId: number | null,
): UseQueryResult<ProcessRowView[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: terminalKeys.processes(terminalId),
    enabled: terminalId !== null,
    queryFn: ({ signal }) => {
      if (terminalId === null) throw new Error('단말을 고르기 전에는 구성을 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/mdm/terminals/{terminalId}/processes', {
          params: { path: { terminalId } },
          signal,
        }),
      ).then((data) => data.items.map(toProcessRowView));
    },
  });
};

const TERMINAL_FIELDS = [
  'terminalCode',
  'plantId',
  'terminalTypeCode',
  'statusCode',
  'equipmentId',
  'warehouseId',
] as const;

export const useTerminalCreate = (
  draft: TerminalDraft,
  onSuccess: (created: TerminalView) => void,
): MasterWriteResult<TerminalCreate> => {
  const { client } = useApiClient();

  return useMasterWrite<TerminalCreate, Terminal>({
    request: (body, headers) =>
      client.POST('/mdm/terminals', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body,
      }),
    etagPath: null,
    invalidateKeys: [terminalKeys.all],
    knownFields: [...TERMINAL_FIELDS, ...warehouseFieldsOf(draft)],
    restateFieldError: (item) => nameWarehouseError(draft, item),
    keyLifetime: 'per-attempt',
    onSuccess: (data) => {
      onSuccess(toTerminalView(data));
    },
  });
};

export const useTerminalUpdate = (
  terminalId: number | null,
  draft: TerminalDraft,
  onSuccess: () => void,
): MasterWriteResult<TerminalUpdate> => {
  const { client } = useApiClient();

  return useMasterWrite<TerminalUpdate, Terminal>({
    request: (body, headers) =>
      client.PUT('/mdm/terminals/{terminalId}', {
        params: {
          path: { terminalId: terminalId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': requireIfMatch(headers),
          },
        },
        body,
      }),
    etagPath: terminalId === null ? null : terminalDetailPath(terminalId),
    invalidateKeys: [terminalKeys.all],
    knownFields: [...TERMINAL_FIELDS, ...warehouseFieldsOf(draft)],
    restateFieldError: (item) => nameWarehouseError(draft, item),
    keyLifetime: 'per-attempt',
    onSuccess,
  });
};

export const useTerminalActivate = (
  terminalId: number | null,
  onSuccess: () => void,
): MasterWriteResult<Record<string, never>> => {
  const { client } = useApiClient();

  return useMasterWrite<Record<string, never>, Terminal>({
    request: (_body, headers) =>
      client.POST('/mdm/terminals/{terminalId}:activate', {
        params: {
          path: { terminalId: terminalId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': requireIfMatch(headers),
          },
        },
      }),
    etagPath: terminalId === null ? null : terminalDetailPath(terminalId),
    invalidateKeys: [terminalKeys.all],
    knownFields: [],
    keyLifetime: 'per-attempt',
    onSuccess,
  });
};

const EQUIPMENT_PAGE_SIZE = 50;

export const useEquipmentPages = (plantId?: number) => {
  const { client } = useApiClient();

  return async (q: string, page: number) => {
    const data = await runRequest(() =>
      client.GET('/mdm/equipments', {
        params: {
          query: {
            ...(plantId === undefined ? {} : { plantId }),
            ...(q === '' ? {} : { q }),
            page,
            size: EQUIPMENT_PAGE_SIZE,
          },
        },
      }),
    );
    return {
      options: data.items
        .filter((item) => item.isActive && (plantId === undefined || item.plantId === plantId))
        .map((item) => ({
          value: String(item.equipmentId),
          label: `${item.equipmentCode} · ${item.equipmentName}`,
        })),
      total: data.page.total,
    };
  };
};

export const useWarehousePages = () => {
  const { client } = useApiClient();
  const { plantIds, plantId } = useMasterDataPlant();
  const plant = plantIds === null ? {} : plantIdQuery(plantId);

  return async (q: string, page: number) => {
    const data = await runRequest(() =>
      client.GET('/mdm/warehouses', {
        params: {
          query: { ...plant, ...(q === '' ? {} : { q }), page, size: EQUIPMENT_PAGE_SIZE },
        },
      }),
    );
    return {
      options: data.items
        .filter((item) => item.isActive)
        .map((item) => ({
          value: String(item.warehouseId),
          label: `${item.warehouseCode} ${item.warehouseName}`,
        })),
      total: data.page.total,
    };
  };
};

const useWarehouseOne = (warehouseId: string) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: ['terminal-process-map', 'warehouse-one', warehouseId],
    enabled: warehouseId !== '',
    staleTime: 300_000,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/warehouses/{warehouseId}', {
          params: { path: { warehouseId: Number(warehouseId) } },
          signal,
        }),
      ).then(({ warehouse }) => warehouse),
  });
};

export const useWarehouseLabel = (warehouseId: string): string => {
  const warehouse = useWarehouseOne(warehouseId).data;

  return warehouse === undefined ? '' : `${warehouse.warehouseCode} ${warehouse.warehouseName}`;
};

export const useWarehouseCode = (warehouseId: string): string =>
  useWarehouseOne(warehouseId).data?.warehouseCode ?? '';

export const useEquipmentLabel = (equipmentId: string): string => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: ['terminal-process-map', 'equipment-label', equipmentId],
    enabled: equipmentId !== '',
    staleTime: 300_000,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/equipments/{equipmentId}', {
          params: { path: { equipmentId: Number(equipmentId) } },
          signal,
        }),
      ).then(({ equipment }) => `${equipment.equipmentCode} · ${equipment.equipmentName}`),
  });

  return query.data ?? '';
};

export const useTerminalDeactivate = (
  terminalId: number | null,
  onSuccess: () => void,
): MasterWriteResult<Record<string, never>> => {
  const { client } = useApiClient();

  return useMasterWrite<Record<string, never>, Terminal>({
    request: (_body, headers) =>
      client.POST('/mdm/terminals/{terminalId}:deactivate', {
        params: {
          path: { terminalId: terminalId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': requireIfMatch(headers),
          },
        },
      }),
    etagPath: terminalId === null ? null : terminalDetailPath(terminalId),
    invalidateKeys: [terminalKeys.all],
    knownFields: [],
    keyLifetime: 'per-attempt',
    onSuccess,
  });
};

export const useProcessesReplace = (
  terminalId: number | null,
  onSuccess: () => void,
): MasterWriteResult<TerminalProcessReplace> => {
  const { client } = useApiClient();

  return useMasterWrite<
    TerminalProcessReplace,
    { items: components['schemas']['TerminalProcess'][] }
  >({
    request: (body, headers) =>
      client.PUT('/mdm/terminals/{terminalId}/processes', {
        params: {
          path: { terminalId: terminalId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': requireIfMatch(headers),
          },
        },
        body,
      }),
    etagPath: terminalId === null ? null : processesPath(terminalId),
    invalidateKeys: [terminalKeys.all],
    knownFields: ['items'],
    keyLifetime: 'until-applied',
    onSuccess,
  });
};

export const useTokenIssue = (
  terminalId: number | null,
  onSuccess: (token: TokenView) => void,
): MasterWriteResult<Record<string, never>> => {
  const { client } = useApiClient();

  return useMasterWrite<Record<string, never>, TerminalRegistrationToken>({
    request: (_body, headers) =>
      client.POST('/mdm/terminals/{terminalId}:issue-token', {
        params: {
          path: { terminalId: terminalId ?? 0 },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
      }),
    etagPath: null,
    invalidateKeys: [terminalKeys.all],
    knownFields: [],
    keyLifetime: 'per-attempt',
    onSuccess: (data) => {
      onSuccess(toTokenView(data));
    },
  });
};
