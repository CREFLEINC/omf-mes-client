import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { runRequest } from '../../patterns/request';
import type { CodeAdapter } from './adapters';
import type {
  CodeDetailResult,
  CodeFilters,
  CodeListResult,
  HierarchyCode,
  PageMeta,
} from './types';

/**
 * 이 화면이 쓰는 조회. 어댑터가 경로와 캐시 키를 들고 있으므로 훅은 리소스 이름을 알지 않는다.
 * 캐시 키 구성은 `adapters.ts`에 있고 `all`이 나머지의 접두라 한 번에 무효화된다.
 */

/**
 * 코드 목록. 조건은 서버로 보낸다 — 클라이언트에서 거르면 서버가 자른 뒤의 결과만 걸러진다.
 *
 * 계약에 필수 쿼리가 없어 화면에 들어오는 즉시 조회한다(선택을 기다리지 않는다).
 * `size`는 보내지 않고 서버 기본값을 따르며, 잘림은 `page.total`로 드러내 안내한다.
 */
/** 공정 연결 탭의 조회 키 — 불량코드 저장도 이 뿌리를 무효화한다(omf-all-around#388). */
export const mappingKeys = {
  all: ['defect-process-mappings'] as const,
  defects: ['defect-process-mappings', 'defects'] as const,
  processes: ['defect-process-mappings', 'processes'] as const,
  row: (defectCodeId: number) => ['defect-process-mappings', 'row', defectCodeId] as const,
};

export const useCodeList = (
  adapter: CodeAdapter,
  filters: CodeFilters,
): UseQueryResult<CodeListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: adapter.keys.list(filters),
    queryFn: () =>
      filters.inactiveOnly ||
      filters.dispositionTypeCode !== '' ||
      (!adapter.serverProcessFilter && filters.processId !== '')
        ? fetchFilteredOnScreen(adapter, client, filters)
        : adapter.fetchList(client, filters),
  });
};

/**
 * 서버에 없는 조건 — 「미사용」 칩 · 처분 유형 · (서버가 받지 않는 목록의) 공정(#209). 서버가 받는 조건(검색어 · 공정 · 미사용 포함)으로
 * 끝까지 받아 화면이 거르고, 쪽도 화면이 나눈다. 코드 마스터라 건수가 적어 끝까지 받아도 부담이 작다.
 */
const fetchFilteredOnScreen = async (
  adapter: CodeAdapter,
  client: Parameters<CodeAdapter['fetchList']>[0],
  filters: CodeFilters,
): Promise<CodeListResult> => {
  const all = await fetchAllPages((page, size) =>
    adapter.fetchList(client, {
      ...filters,
      includeInactive: filters.includeInactive || filters.inactiveOnly,
      page,
      size,
    }),
  );
  const matched = all.items.filter(
    (item) =>
      (!filters.inactiveOnly || !item.isActive) &&
      (filters.dispositionTypeCode === '' ||
        item.dispositionTypeCode === filters.dispositionTypeCode) &&
      // 서버가 공정 조건을 받지 않는 목록은 화면이 거른다.
      (adapter.serverProcessFilter ||
        filters.processId === '' ||
        String(item.processId ?? '') === filters.processId),
  );
  const start = (filters.page - 1) * filters.size;

  return {
    items: matched.slice(start, start + filters.size),
    page: { page: filters.page, size: filters.size, total: matched.length },
  };
};

/**
 * 코드 상세. 낙관적 잠금 토큰(ETag)과 코드 편집 가능 여부가 이 응답으로 온다 —
 * 목록 행만으로는 저장을 시작할 수 없다.
 */
export const useCodeDetail = (
  adapter: CodeAdapter,
  id: number | null,
): UseQueryResult<CodeDetailResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: adapter.keys.detail(id ?? 0),
    enabled: id !== null,
    queryFn: () => {
      if (id === null) {
        throw new Error('코드를 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return adapter.fetchDetail(client, id);
    },
  });
};

/**
 * 목록 「사용된 기록」 열(omf-all-around#360) — 목록 응답에는 참조 건수가 없어 보이는 줄의 상세를 같은 캐시 키로 읽는다.
 * 고른 줄의 상세와 키가 같아 요청이 겹치지 않는다. 아직 못 받았거나 서버가 셀 수 없으면 null.
 */
export const useCodeReferenceCounts = (
  adapter: CodeAdapter,
  ids: readonly number[],
): ReadonlyMap<number, number | null> => {
  const { client } = useApiClient();

  const results = useQueries({
    queries: ids.map((id) => ({
      queryKey: adapter.keys.detail(id),
      queryFn: () => adapter.fetchDetail(client, id),
    })),
  });

  return new Map(
    ids.map((id, index) => [id, results[index]?.data?.editability.referenceCount ?? null]),
  );
};

/**
 * 받은 건수가 전체보다 적으면 목록이 잘린 것이다.
 * 이 화면이 갖는다 — 짧아도 다른 화면 슬라이스에서 가져오지 않는다.
 */
export const isTruncated = (page: PageMeta, shown: number): boolean => page.total > shown;

export interface CodeOptionsResult {
  items: HierarchyCode[];
  /** 목록이 잘렸으면 참. 고를 수 없는 상위가 생겼다는 뜻이다. */
  truncated: boolean;
  /** 실패했으면 참. 실패를 삼키면 선택칸이 이유 없이 비어 보인다. */
  isError: boolean;
  isLoading: boolean;
}

const EMPTY_ITEMS: HierarchyCode[] = [];

/**
 * 상위 선택지와 계층 판정에 쓰는 전체 목록. `includeInactive=true`로 **따로** 조회한다.
 *
 * 화면의 조회 조건을 그대로 쓰면 「미사용 포함」이 꺼져 있을 때 미사용 대분류 밑의 상세 코드를
 * 고칠 수 없게 된다 — 계층 판정이 조회 조건에 끌려다니면 안 된다.
 *
 * 폼이 열려 있을 때만 조회한다. 목록과 같은 경로라, 화면에 들어오기만 해도 부르면
 * 쓰지 않는 요청이 한 번 더 나간다.
 */
export const useCodeOptions = (adapter: CodeAdapter, enabled: boolean): CodeOptionsResult => {
  const { client } = useApiClient();

  const options = useQuery({
    queryKey: adapter.keys.options,
    enabled,
    queryFn: () => adapter.fetchAllForOptions(client),
  });

  const data = options.data;

  return {
    items: data?.items ?? EMPTY_ITEMS,
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError: options.isError,
    // 꺼져 있는 동안에는 pending이지만 아무것도 기다리지 않는다.
    isLoading: enabled && options.isPending,
  };
};

/**
 * 공정 번호 → 「공정코드 · 공정명」(#209). 코드 목록 · 상세의 공정 칸을 사람이 읽는 이름으로 낸다.
 * 끝까지 받아 둔다 — 첫 쪽만 받으면 뒤쪽 공정이 번호로 남는다. 받지 못한 번호는 번호 그대로 낸다.
 */
export const useProcessLabels = (): ((processId: number | null | undefined) => string | null) => {
  const { client } = useApiClient();

  const processes = useQuery({
    queryKey: ['defect-cause-code', 'process-labels'],
    queryFn: () =>
      fetchAllPages((page, size) =>
        runRequest(() => client.GET('/mdm/processes', { params: { query: { page, size } } })),
      ),
  });

  const byId = useMemo(
    () =>
      new Map(
        (processes.data?.items ?? []).map((process) => [
          process.processId,
          `${process.processCode} · ${process.processName}`,
        ]),
      ),
    [processes.data],
  );

  return (processId) => {
    if (processId === null || processId === undefined) return null;
    return byId.get(processId) ?? String(processId);
  };
};

/**
 * 상세 코드마다 연결된 공정(2026-12-09 — 목록 「연결 공정」 열 · 상세 연결 공정 표). 공정 연결 탭과 같은 캐시 키라
 * 두 탭이 요청을 나눠 쓰고, 연결을 바꾸면 함께 새로 받는다. 아직 못 받았으면 null.
 */
export const useLinkedProcesses = (
  ids: readonly number[],
): ReadonlyMap<number, readonly { processId: number; processName?: string }[] | null> => {
  const { client } = useApiClient();

  const results = useQueries({
    queries: ids.map((id) => ({
      queryKey: mappingKeys.row(id),
      queryFn: () =>
        runRequest(() =>
          client.GET('/quality/defect-codes/{defectCodeId}/processes', {
            params: { path: { defectCodeId: id } },
          }),
        ),
    })),
  });

  return new Map(ids.map((id, index) => [id, results[index]?.data?.items ?? null]));
};

/** 공정 목록 전체 — 공정 연결 탭과 같은 캐시 키(끝까지 받는다). */
export const useAllProcesses = () => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: mappingKeys.processes,
    queryFn: () =>
      fetchAllPages((page, size) =>
        runRequest(() => client.GET('/mdm/processes', { params: { query: { page, size } } })),
      ),
  });
};
