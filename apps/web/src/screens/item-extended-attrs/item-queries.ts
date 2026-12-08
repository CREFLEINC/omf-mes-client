import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { plantIdQuery } from '../../patterns/master-data-plant';
import { runRequest } from '../../patterns/request';
import { CODE_GROUPS, useCodeValueOptions } from './code-values';
import { toItemListQuery } from './filters';
import type { CodeValueOption } from './options';
import type { Item, ItemFilters, PageMeta } from './types';

type ItemDetailResponse = components['schemas']['ItemDetailResponse'];

/**
 * 품목의 조회와 캐시 키. 무효화 범위를 한 곳에서 읽을 수 있게 모아 둔다.
 * 이 화면이 소유한다 — 다른 화면 슬라이스의 키 모듈을 참조하지 않는다.
 *
 * ## 낙관적 잠금 — 이 화면의 쓰기 여섯 중 이 자원만 상세 경로를 쓴다
 *
 * | 쓰기 | `If-Match` | `etagPath` |
 * | --- | :-: | --- |
 * | `PUT /mdm/items/{itemId}` | **필수** | `` `/mdm/items/${itemId}` `` ← 이 파일의 `itemDetailPath` |
 * | `PUT …/uom-conversions` | **필수** | `uomConversionsPath(itemId)`(목록 조회의 `ETag`) |
 * | `POST /planning/boms/{bomId}:set-default` | 없음 | **`null`** |
 * | `PUT …/components/{bomComponentId}` | **필수** | **행 단위 상세 경로**(목록 조회에는 `ETag`가 없다) |
 *
 * `null`이어야 하는 자리에 상세 경로를 주면 토큰을 찾지 못해 `useMasterWrite`가
 * **요청을 보내지 않고 멈춘다** — 「저장을 눌러도 아무 일이 없다」가 된다.
 */

export interface ItemListResponse {
  items: Item[];
  page: PageMeta;
}

/**
 * 품목의 캐시 키.
 *
 * `all`을 무효화하면 목록·상세가 함께 다시 조회된다 — 저장 응답에도 `ETag`가 오지만
 * 다른 필드가 서버에서 바뀌었을 수 있어 상세를 다시 받는다.
 */
export const itemKeys = {
  all: ['item-extended-attrs-items'] as const,
  list: (filters: ItemFilters, page: number, plantId: string, size: number = ITEM_LIST_PAGE_SIZE) =>
    ['item-extended-attrs-items', 'list', filters, page, plantId, size] as const,
  /**
   * 상세의 키. **행 단위 이름 조회가 이 키를 함께 쓴다**(결정 12) —
   * 같은 품목이 여러 행·여러 표에 나와도 한 번만 받게 하려는 것이다.
   */
  detail: (itemId: number) => ['item-extended-attrs-items', 'detail', itemId] as const,
  /** 품목 고르기의 검색. 좌 목록과 조건 축이 달라 키를 나눈다 */
};

export type ItemTypeOption = CodeValueOption;

/**
 * 품목 유형 선택지(코드 그룹 `ITEM_TYPE`). 좌 목록의 선택칸과 조건 칩이 같은 목록을 쓴다.
 *
 * **값 목록을 화면이 적지 않는다** — 계약이 `itemTypeCode`를 「고객이 늘릴 수 있는 초기값」이라
 * 적었다. 화면에 넷을 박아 두면 고객이 늘린 유형이 조용히 사라진다.
 * 고르는 자리라 미사용 유형은 받지 않는다 — 주소에 실린 미사용 코드는 코드 그대로 보인다.
 */
export const useItemTypeOptions = (): UseQueryResult<ItemTypeOption[]> =>
  useCodeValueOptions(CODE_GROUPS.itemType);

/**
 * 품목 목록. 조건은 서버로 보낸다 — 클라이언트에서 거르면 서버가 자른 뒤의 결과만 걸러진다.
 *
 * 계약에 필수 쿼리가 없어 화면에 들어오는 즉시 조회한다(선택을 기다리지 않는다).
 * 쿼리 구성 규칙(빈 값·꺼진 확인칸·첫 쪽을 싣지 않는다)은 `filters.ts`가 갖는다.
 *
 * **`POST /mdm/items`를 부르는 자리가 이 화면 어디에도 없다** — 계약에 그 오퍼레이션이 없고,
 * 품목은 외부 정본이라 여기서 만드는 자료가 아니다.
 */
/** 품목 목록 쪽 크기 기본 — 계약 `size` 기본 50(종전에는 싣지 않아 이 값이었다 · #360). */
export const ITEM_LIST_PAGE_SIZE = 50;

export const useItemList = (
  filters: ItemFilters,
  page: number,
  /** 위 줄 사업부의 공장(`useMasterDataPlant`) — 비면 공장으로 거르지 않는다. */
  plantId = '',
  enabled = true,
  /** 고른 쪽 크기(10 · 20 · 50) — 기본이면 싣지 않는다. */
  size: number = ITEM_LIST_PAGE_SIZE,
): UseQueryResult<ItemListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: itemKeys.list(filters, page, plantId, size),
    enabled,
    queryFn: () =>
      runRequest(() =>
        client.GET('/mdm/items', {
          params: {
            query: {
              ...toItemListQuery(filters, page),
              ...plantIdQuery(plantId),
              ...(size === ITEM_LIST_PAGE_SIZE ? {} : { size }),
            },
          },
        }),
      ),
  });
};

/**
 * ETag가 보관된 경로. 확장 속성 저장의 `If-Match`는 **언제나 이 경로**에서 꺼낸다.
 * 보관 키가 요청 경로라 다른 경로로 꺼내면 항상 비어 있다.
 */
export const itemDetailPath = (itemId: number): string => `/mdm/items/${String(itemId)}`;

/**
 * 품목 상세. 낙관적 잠금 토큰(`ETag`)과 확장 속성의 현재 값이 이 응답으로 온다 —
 * 목록 행만으로는 저장을 시작할 수 없다.
 *
 * **`editability`를 읽지 않는다.** 계약은 「항상 `RECEIVED_FROM_ERP`」라 적었으나 목 서버는
 * `reason:'EDITABLE'`을 준다. 원본 구획에 **쓰기 경로를 아예 두지 않는다**는 사실이
 * 응답 필드보다 강한 근거다(결정 1).
 */
export const useItemDetail = (itemId: number | null): UseQueryResult<ItemDetailResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: itemKeys.detail(itemId ?? 0),
    enabled: itemId !== null,
    queryFn: () => {
      if (itemId === null) {
        throw new Error('품목을 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return runRequest(() => client.GET('/mdm/items/{itemId}', { params: { path: { itemId } } }));
    },
  });
};

/** 검사 기준 화면 — 「검사 기준 등록」(#475)이 옮기는 곳. */
export const INSPECTION_STANDARD_PATH = '/master-data/inspection-standard';

/**
 * 품목의 IQC 검사 기준으로 갈 주소(#475) — 전용 IQC 기준이 있으면 그 기준을, 없으면 그 품목으로 「기준 추가」 창을 연다
 * (라우팅 화면 PQC · 부품 IQC 검사의 「검사기준 설정」과 같은 주소 칸). 조회가 실패하면 그 품목의 IQC 기준 목록으로 간다.
 */
export const useIqcPlanPath = (): ((itemId: number) => Promise<string>) => {
  const { client } = useApiClient();
  return async (itemId) => {
    try {
      const { items } = await runRequest(() =>
        client.GET('/quality/inspection-plans', {
          params: { query: { inspectionTypeCode: 'IQC', itemId } },
        }),
      );
      const [plan] = items;
      return plan === undefined
        ? `${INSPECTION_STANDARD_PATH}?new=IQC&newItem=${String(itemId)}`
        : `${INSPECTION_STANDARD_PATH}?plan=${String(plan.inspectionPlanId)}&newVersion=1`;
    } catch {
      return `${INSPECTION_STANDARD_PATH}?type=IQC&item=${String(itemId)}`;
    }
  };
};
