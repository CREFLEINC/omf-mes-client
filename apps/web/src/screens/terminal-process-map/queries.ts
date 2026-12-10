import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { plantIdQuery, useMasterDataPlant } from '../../patterns/master-data-plant';
import { useApiClient } from '../../patterns/api-context';
import { requireIfMatch, useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest } from '../../patterns/request';
import type { TerminalFilters } from './filters';
import { nextTerminalCode } from './terminal-draft';
import {
  toProcessRowView,
  toTerminalView,
  toTokenView,
  type ProcessRowView,
  type TerminalListResult,
  type TerminalView,
  type TokenView,
} from './types';

type TerminalCreateForward = components['schemas']['TerminalCreate'];
type TerminalProcessReplaceForward = components['schemas']['TerminalProcessReplace'];
type TerminalUpdateForward = components['schemas']['TerminalUpdate'];

/**
 * 이 화면의 오퍼레이션.
 *
 * ⭐ **잠금 토큰이 두 축으로 갈린다.**
 * - 단말 자체를 고치거나 중지할 때는 **단말 상세**가 준 토큰을 싣는다.
 * - 기능 구성을 통째로 바꿀 때는 **기능 구성 조회**가 준 토큰을 싣는다.
 *
 * 착수 이슈는 「기능 구성 표에 버전 칸이 없으니 단말 쪽 버전을 실어라」고 적었지만, 그 뒤
 * 계약이 기능 구성 조회 200 에 `ETag` 를 신설했다. **바꾸는 자원이 스스로 판 번호를 가지면
 * 그것을 쓴다** — 단말 쪽 버전은 다른 사람이 구성 표만 고쳤을 때 움직이지 않아, 정작 막아야
 * 할 충돌을 못 막는다. 이 차이는 완료 보고에 어긋남으로 남긴다.
 *
 * 경로 리터럴은 이 파일에만 둔다 — `openapi-fetch`가 경로를 리터럴 타입으로 요구해 문자열
 * 변수로 넘기면 타입 검사가 풀린다.
 */

type Terminal = components['schemas']['Terminal'];
/* 피처 002 — 본문에 `warehouseId?` 를 더한 덧댐(서버 P-126). */
type TerminalCreate = TerminalCreateForward;
type TerminalUpdate = TerminalUpdateForward;
type TerminalProcessReplace = TerminalProcessReplaceForward;
type TerminalRegistrationToken = components['schemas']['TerminalRegistrationToken'];

export const terminalKeys = {
  all: ['terminal-process-map'] as const,
  list: (filters: TerminalFilters) =>
    [
      'terminal-process-map',
      'list',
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

/** 단말 상세 경로 — **단말을 고치는 쓰기의 잠금 토큰이 여기 보관된다.** */
export const terminalDetailPath = (terminalId: number): string =>
  `/mdm/terminals/${String(terminalId)}`;

/** 기능 구성 조회 경로 — **구성을 통째로 바꾸는 쓰기의 잠금 토큰이 여기 보관된다.** */
export const processesPath = (terminalId: number): string =>
  `/mdm/terminals/${String(terminalId)}/processes`;

/** 목록 조회 조건 — 화면 조건을 계약 쿼리로 옮긴다. 기본값은 보내지 않는다. */
const toListQuery = (filters: TerminalFilters) => ({
  ...(filters.q === '' ? {} : { q: filters.q }),
  /* 끄면 보내지 않는다 — 기본이 「사용 중만」이다. */
  ...(filters.includeInactive ? { includeInactive: true } : {}),
  /* 등록 · 미등록 라벨, 단말 유형 · 설치 설비 조건(사용자 지시 2026-11-20 · #333). */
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

/** 건수만 세는 조회의 쪽 크기 — 목록은 받지 않고 `page.total` 만 쓴다. */
const COUNT_PAGE_SIZE = 1;

export const useTerminals = (filters: TerminalFilters): UseQueryResult<TerminalListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: terminalKeys.list(filters),
    queryFn: () =>
      runRequest(() =>
        client.GET('/mdm/terminals', { params: { query: toListQuery(filters) } }),
      ).then((data) => ({
        items: data.items.map(toTerminalView),
        page: data.page,
      })),
  });
};

/** 단말이 놓인 쪽을 찾을 때 한 번에 받는 수 — 서버 상한(200). */
const LOCATE_PAGE_SIZE = 200;

/**
 * 지금 조건 · 쪽 크기에서 단말이 몇 쪽에 있는지(omf-all-around#438). 조건에 들지 않으면 `null`.
 *
 * 목록은 단말 코드 순이라 새로 만든 단말이 지금 쪽에 있다는 보장이 없다 — 같은 조건으로 200건씩 받아
 * 몇 번째인지 세고 지금 쪽 크기로 나눈다. 단말은 공장마다 수십 대라 한두 번이면 끝난다.
 */
export const useLocateTerminal = (): ((
  filters: TerminalFilters,
  terminalId: number,
) => Promise<number | null>) => {
  const { client } = useApiClient();

  return async (filters, terminalId) => {
    for (let page = 1; ; page += 1) {
      const data = await runRequest(() =>
        client.GET('/mdm/terminals', {
          params: { query: { ...toListQuery(filters), page, size: LOCATE_PAGE_SIZE } },
        }),
      );
      const index = data.items.findIndex((item) => item.terminalId === terminalId);

      if (index !== -1) {
        return Math.floor(((page - 1) * LOCATE_PAGE_SIZE + index) / filters.size) + 1;
      }
      if (page * LOCATE_PAGE_SIZE >= data.page.total || data.items.length === 0) return null;
    }
  };
};

/** 다음 단말 코드를 셀 때 받는 쪽 크기 — 서버 상한(200). 넘치면 이미 있는 번호를 낼 수 있어 채우지 않는다. */
const CODE_SCAN_SIZE = 200;

/**
 * 단말 추가 팝업이 채울 다음 단말 코드(`접두어-일련번호` · 사용자 지시 2026-11-20 · #333).
 * 미사용까지 모든 단말 중 접두어가 든 코드를 받아 센다. 팝업이 닫혀 있거나, 못 받았거나, 잘려 왔으면 `null`.
 */
export const useNextTerminalCode = (typeCode: string, digits = 3): string | null => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: [...terminalKeys.all, 'next-code', typeCode] as const,
    enabled: typeCode !== '',
    queryFn: () =>
      runRequest(() =>
        client.GET('/mdm/terminals', {
          params: {
            query: { q: `${typeCode}-`, includeInactive: true, page: 1, size: CODE_SCAN_SIZE },
          },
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

/** 고른 단말의 상세. 단말을 고치는 쓰기가 실을 잠금 토큰이 여기서 온다. */
export const useTerminalDetail = (terminalId: number | null): UseQueryResult<TerminalView> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: terminalKeys.terminal(terminalId),
    enabled: terminalId !== null,
    queryFn: () => {
      if (terminalId === null) throw new Error('단말을 고르기 전에는 상세를 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/mdm/terminals/{terminalId}', { params: { path: { terminalId } } }),
      ).then(toTerminalView);
    },
  });
};

/**
 * 고른 단말의 기능 구성.
 *
 * ⭐ **0건이 정상인 단말이 있다** — 창고 전용 단말은 공정 행이 없다. 빈 결과를 오류로 그리지
 * 않고, 「전부 금지」로도 「전부 허용」으로도 읽지 않는다.
 */
export const useTerminalProcesses = (
  terminalId: number | null,
): UseQueryResult<ProcessRowView[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: terminalKeys.processes(terminalId),
    enabled: terminalId !== null,
    queryFn: () => {
      if (terminalId === null) throw new Error('단말을 고르기 전에는 구성을 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/mdm/terminals/{terminalId}/processes', { params: { path: { terminalId } } }),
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
  onSuccess: (created: TerminalView) => void,
): MasterWriteResult<TerminalCreate> => {
  const { client } = useApiClient();

  return useMasterWrite<TerminalCreate, Terminal>({
    request: (body, headers) =>
      client.POST('/mdm/terminals', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body,
      }),
    /* 새 단말에는 잠글 앞선 값이 없다. */
    etagPath: null,
    invalidateKeys: [terminalKeys.all],
    knownFields: TERMINAL_FIELDS,
    /* 되돌릴 수 있는 쓰기다 — 잘못 만든 단말은 중지할 수 있다. */
    keyLifetime: 'per-attempt',
    onSuccess: (data) => {
      onSuccess(toTerminalView(data));
    },
  });
};

export const useTerminalUpdate = (
  terminalId: number | null,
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
    knownFields: TERMINAL_FIELDS,
    keyLifetime: 'per-attempt',
    onSuccess,
  });
};

/** 사용 재개 — 사용 중지한 단말을 다시 켠다(#333). 본문이 없는 액션이라 중지와 같은 방식. */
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

/** 설치 설비 선택칸이 한 번에 받는 건수. */
const EQUIPMENT_PAGE_SIZE = 50;

/**
 * 설비 선택칸의 쪽 받기 — 한 공장의 사용 중인 설비만, 검색은 서버(코드 · 이름).
 * 폼은 단말의 공장을, 조회 줄은 위 줄 사업부의 공장을 넘긴다. `undefined` 면 공장을 거르지 않는다.
 * ⛔ 다른 공장 설비를 단말에 붙이면 POP 의 W/O 조회가 401 로 막힌다(.72 POP-INJ-001 · 2026-12-11).
 */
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
        /* 공장 질의를 모르는 서버도 있어 다시 거른다. */
        .filter((item) => item.isActive && (plantId === undefined || item.plantId === plantId))
        .map((item) => ({
          value: String(item.equipmentId),
          label: `${item.equipmentCode} · ${item.equipmentName}`,
        })),
      total: data.page.total,
    };
  };
};

/**
 * 조회 줄 창고 선택칸의 쪽 받기 — 위 줄 사업부의 공장 창고 중 사용 중인 것(사용자 지시 2026-12-10), 검색은 서버(코드 · 이름).
 * 쪽으로 받으므로 공장 조건은 서버로 보낸다. 공장을 정하지 못하면 싣지 않는다.
 */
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

/** 주소에 실린 창고 조건의 이름 — 새로고침해도 칸에 이름이 보이게. */
const useWarehouseOne = (warehouseId: string) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: ['terminal-process-map', 'warehouse-one', warehouseId],
    enabled: warehouseId !== '',
    staleTime: 300_000,
    queryFn: () =>
      runRequest(() =>
        client.GET('/mdm/warehouses/{warehouseId}', {
          params: { path: { warehouseId: Number(warehouseId) } },
        }),
      ).then(({ warehouse }) => warehouse),
  });
};

export const useWarehouseLabel = (warehouseId: string): string => {
  const warehouse = useWarehouseOne(warehouseId).data;

  return warehouse === undefined ? '' : `${warehouse.warehouseCode} ${warehouse.warehouseName}`;
};

/** 고른 창고의 코드 — POP 단말 코드(`POP-창고코드-01`)를 채운다(사용자 지시 2026-12-09). 받기 전에는 빈 값. */
export const useWarehouseCode = (warehouseId: string): string =>
  useWarehouseOne(warehouseId).data?.warehouseCode ?? '';

/** 주소에 실린 설치 설비 조건의 이름 — 새로고침해도 칸에 이름이 보이게. */
export const useEquipmentLabel = (equipmentId: string): string => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: ['terminal-process-map', 'equipment-label', equipmentId],
    enabled: equipmentId !== '',
    staleTime: 300_000,
    queryFn: () =>
      runRequest(() =>
        client.GET('/mdm/equipments/{equipmentId}', {
          params: { path: { equipmentId: Number(equipmentId) } },
        }),
      ).then(({ equipment }) => `${equipment.equipmentCode} · ${equipment.equipmentName}`),
  });

  return query.data ?? '';
};

/**
 * 사용 중지. 지우지 않고 끈다 — 그 단말이 남긴 기록이 참조로 남아 있다.
 *
 * ⛔ 본문이 없는 액션이라 멱등 키 수명을 `until-applied` 로 두지 않는다 — 그러면 고쳐서 다시
 * 보낼 것이 없는데도 같은 키가 남아 뒤엣것이 통하지 않는다.
 */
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

/**
 * 기능 구성 저장 — **단말 하나의 구성을 통째로 바꾼다.**
 *
 * ⭐ 잠금 토큰은 **기능 구성 조회**가 준 것이다. 바꾸는 자원이 스스로 판 번호를 갖기 때문이고,
 * 빠진 행이 지워지는 저장이라 「내가 본 표 위에 적는다」가 반드시 참이어야 한다.
 */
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
    /*
     * ⭐ 되돌릴 수 없는 쓰기다 — 빠진 행이 지워지고 그 행을 화면이 되살릴 수 없다. 통신이
     * 끊긴 뒤 다시 눌렀을 때 같은 저장이 두 번 적용되지 않도록 키를 붙들어 둔다.
     */
    keyLifetime: 'until-applied',
    onSuccess,
  });
};

/**
 * 등록 토큰 발급.
 *
 * ⭐ **재발급하면 이전에 등록한 기기가 모두 끊긴다** — 계약이 세대 번호를 올리고 이전 토큰을
 * 거부한다. 화면은 그 사실을 누르기 전에 말한다.
 *
 * ⛔ 잠금 토큰을 싣지 않는다 — 계약이 요구하지 않는다. 발급은 앞선 값을 고치는 일이 아니다.
 */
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
