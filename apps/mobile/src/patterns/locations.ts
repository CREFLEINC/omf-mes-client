import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from './api-context';
import { runRequest } from './request';

export type Location = components['schemas']['Location'];

/*
 * `systemRoleCode`: 서버가 창고마다 두는 자리(적치 대기 PUTAWAY_STAGING · 창고 전체 WAREHOUSE_WHOLE). 사람이 만든 위치는 null.
 * `isLeaf`: 켜진 하위가 없는 맨 아래 위치 — 재고는 여기에만 들어간다(서버 #894).
 */

export const PUTAWAY_STAGING = 'PUTAWAY_STAGING';
export const WAREHOUSE_WHOLE = 'WAREHOUSE_WHOLE';

/** 사람이 만든 켜진 위치. 이것이 하나라도 있으면 창고를 위치로 나눈 것이다(서버 장부 P-149). */
export const isDividingLocation = (location: Location): boolean =>
  location.isActive && location.systemRoleCode === null;

/** 「창고 전체」 — 사람이 위치를 나누지 않은 창고에 서버가 두는 자리. 붙일 라벨이 없다. */
export const isWarehouseWhole = (location: Location): boolean =>
  location.systemRoleCode === WAREHOUSE_WHOLE;

/** 재고를 둘 수 있는 자리 — 맨 아래 위치이고 적치 대기가 아니다. */
export const isStockableLocation = (location: Location): boolean =>
  location.isLeaf && location.systemRoleCode !== PUTAWAY_STAGING;

export const locationKeys = {
  inWarehouse: (warehouseId: number | null) => ['locations', warehouseId] as const,
  zones: (warehouseId: number | null) => ['locations', warehouseId, 'ZONE'] as const,
  byId: (locationId: number | null) => ['location', locationId] as const,
  byCode: (warehouseId: number | null, code: string | null) =>
    ['location-by-code', warehouseId, code] as const,
};

/** 이 창고의 위치. 창고는 지시가 준다 - 지시가 시작되는 위치와 다른 창고일 수 있다. */
export const useLocations = (warehouseId: number | null): UseQueryResult<Location[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: locationKeys.inWarehouse(warehouseId),
    enabled: warehouseId !== null,
    queryFn: async () => {
      if (warehouseId === null) {
        throw new Error('지시를 고르기 전에는 위치를 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/mdm/locations', { params: { query: { warehouseId, size: 200 } } }),
      );

      return data.items;
    },
  });
};

/**
 * 이 창고의 구역(맨 위 단계) — 서버가 창고마다 두는 「창고 전체」 · 「적치 대기」와 사람이 만든 구역이 다 여기 있다.
 * 사람이 만든 위치는 늘 구역부터 시작하므로, 켜진 사람 구역이 있으면 위치를 나눈 창고다. 구역은 창고마다 스무 개 안팎이라
 * 한 번에 받는다 — 셀까지 받으면 큰 자재창고는 천 개가 넘는다.
 */
export const useZones = (warehouseId: number | null): UseQueryResult<Location[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: locationKeys.zones(warehouseId),
    enabled: warehouseId !== null,
    queryFn: async () => {
      if (warehouseId === null) {
        throw new Error('창고를 고르기 전에는 구역을 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/mdm/locations', {
          params: { query: { warehouseId, locationLevelCode: 'ZONE', size: 200 } },
        }),
      );

      return data.items;
    },
  });
};

/** 구역 목록에서 「창고 전체」 자리. 창고를 만들면 서버가 함께 만든다. */
export const wholeOf = (zones: Location[]): Location | null => zones.find(isWarehouseWhole) ?? null;

/**
 * 스캔한 위치 코드가 가리키는 한 건.
 *
 * 정확 일치로 묻는다. 부분 일치는 여러 건을 내고, 찾는 줄이 첫 쪽 밖으로 밀리면 없는 것과
 * 구별되지 않는다.
 */
export const useLocationByCode = (
  warehouseId: number | null,
  code: string | null,
): UseQueryResult<Location | null> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: locationKeys.byCode(warehouseId, code),
    enabled: warehouseId !== null && code !== null,
    queryFn: async () => {
      if (warehouseId === null || code === null) {
        throw new Error('지시를 고르고 스캔하기 전에는 위치를 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/mdm/locations', {
          params: { query: { warehouseId, locationCode: code } },
        }),
      );

      return data.items.find((location) => location.locationCode === code) ?? null;
    },
  });
};

/**
 * 스캔한 위치 코드 — 창고를 가리지 않고 찾는다. 위치 코드는 창고 위치 코드로 시작하고 모든 창고를 통틀어 유일하다
 * (서버 #292 · `GET /mdm/locations` 계약). 창고를 먼저 고르게 하면 이름이 같은 창고(예 「제품 창고 (영업)」 둘)를 잘못
 * 골랐을 때 있는 위치도 「찾지 못했습니다」가 된다(사용자 지적 2026-12-02 · 재고 이동). 찾은 위치가 창고를 알려 준다.
 */
export const useLocationByCodeAnywhere = (code: string | null): UseQueryResult<Location | null> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: locationKeys.byCode(null, code),
    enabled: code !== null,
    queryFn: async () => {
      if (code === null) {
        throw new Error('스캔하기 전에는 위치를 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/mdm/locations', { params: { query: { locationCode: code } } }),
      );

      return data.items.find((location) => location.locationCode === code) ?? null;
    },
  });
};

/**
 * 위치 한 건.
 *
 * 창고를 모르는 자리를 가리킬 때 쓴다 - 출발 창고 목록으로는 다른 창고의 자리를 찾을 수 없다.
 */
export const useLocation = (locationId: number | null): UseQueryResult<Location> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: locationKeys.byId(locationId),
    enabled: locationId !== null,
    queryFn: async () => {
      if (locationId === null) {
        throw new Error('위치를 가리키기 전에는 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/mdm/locations/{locationId}', { params: { path: { locationId } } }),
      );

      return data.location;
    },
  });
};
