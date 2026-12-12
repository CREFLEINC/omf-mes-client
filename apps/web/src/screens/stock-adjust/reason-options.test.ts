import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { act, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { reasonCodeValueFixtures, reasonGroupFixtures } from './fixtures';
import { lookupNote, toSelectOptions } from './lookups';
import {
  ADJUST_REASON_GROUP_CODE,
  findAdjustReasonGroup,
  reasonLookupKeys,
  useAdjustReasonLookup,
} from './reason-options';

const t = messages.stockAdjust;

const CODE_GROUPS_PATH = '/mdm/code-groups';
const CODE_VALUES_PATH = '/mdm/code-values';

const listBody = (items: unknown[], total = items.length) => ({
  items,
  page: { page: 1, size: 50, total },
});

const route = (pathname: string, items: unknown[], total?: number): StubRoute => ({
  match: (request) => request.method === 'GET' && new URL(request.url).pathname === pathname,
  respond: () => jsonResponse(listBody(items, total)),
});

const failingRoute = (pathname: string, status: number): StubRoute => ({
  match: (request) => request.method === 'GET' && new URL(request.url).pathname === pathname,
  respond: () => jsonResponse({ message: '' }, { status }),
});

const recordingFetch = (
  routes: StubRoute[],
): { fetch: (request: Request) => Promise<Response>; urls: URL[] } => {
  const urls: URL[] = [];
  const stub = createStubFetch(routes);

  return {
    fetch: async (request) => {
      urls.push(new URL(request.url));

      return stub(request);
    },
    urls,
  };
};

const defaultRoutes = (values = reasonCodeValueFixtures): StubRoute[] => [
  route(CODE_GROUPS_PATH, reasonGroupFixtures),
  route(CODE_VALUES_PATH, values),
];

const flakyGroupRoute = (): StubRoute => {
  let served = 0;

  return {
    match: (request) =>
      request.method === 'GET' && new URL(request.url).pathname === CODE_GROUPS_PATH,
    respond: () => {
      served += 1;

      return served === 1
        ? jsonResponse(listBody(reasonGroupFixtures))
        : jsonResponse({ message: '' }, { status: 500 });
    },
  };
};

const swappingGroupRoute = (): StubRoute => {
  let served = 0;

  return {
    match: (request) =>
      request.method === 'GET' && new URL(request.url).pathname === CODE_GROUPS_PATH,
    respond: () => {
      served += 1;

      return jsonResponse(
        listBody([
          {
            codeGroupId: served === 1 ? 9901 : 9902,
            groupCode: ADJUST_REASON_GROUP_CODE,
            groupName: '합성 조정 사유',
            isActive: true,
          },
        ]),
      );
    },
  };
};

const perGroupValueRoute = (): StubRoute => ({
  match: (request) =>
    request.method === 'GET' && new URL(request.url).pathname === CODE_VALUES_PATH,
  respond: (request) => {
    const codeGroupId = new URL(request.url).searchParams.get('codeGroupId');

    return jsonResponse(
      listBody([codeValue(codeGroupId === '9901' ? 'SYN-RSN-ALPHA' : 'SYN-RSN-OMEGA')]),
    );
  },
});

const codeValue = (code: string, codeName = '합성 사유'): components['schemas']['CodeValue'] => ({
  codeValueId: 9911,
  codeGroupId: 9901,
  code,
  codeName,
  displayOrder: 0,
  isActive: true,
});

describe('ADJUST_REASON_GROUP_CODE', () => {
  it('그룹코드 하나로 고정된다 — 번호가 아니다', () => {
    expect(ADJUST_REASON_GROUP_CODE).toBe('INVENTORY_ADJUSTMENT_REASON');
    expect(Number.isNaN(Number(ADJUST_REASON_GROUP_CODE))).toBe(true);
  });
});

describe('findAdjustReasonGroup', () => {
  const group = (groupCode: string, codeGroupId = 9901): components['schemas']['CodeGroup'] => ({
    codeGroupId,
    groupCode,
    groupName: '합성 그룹',
    isActive: true,
  });

  it('그룹코드가 정확히 같은 그룹을 고른다', () => {
    expect(findAdjustReasonGroup([group(ADJUST_REASON_GROUP_CODE)])?.codeGroupId).toBe(9901);
  });

  it('부분 일치를 고르지 않는다 — 검색이 부분 일치라 이름이 겹치는 그룹이 함께 온다', () => {
    expect(findAdjustReasonGroup([group(`${ADJUST_REASON_GROUP_CODE}_EXTRA`)])).toBeNull();
  });

  it('대소문자를 접지 않는다', () => {
    expect(findAdjustReasonGroup([group(ADJUST_REASON_GROUP_CODE.toLowerCase())])).toBeNull();
  });

  it('못 찾으면 첫 항목으로 대신하지 않는다', () => {
    expect(findAdjustReasonGroup([group('SYN_OTHER_A'), group('SYN_OTHER_B')])).toBeNull();
  });

  it('사용 중지된 그룹도 찾는다', () => {
    expect(
      findAdjustReasonGroup([{ ...group(ADJUST_REASON_GROUP_CODE), isActive: false }])?.codeGroupId,
    ).toBe(9901);
  });
});

describe('reasonLookupKeys', () => {
  it('그룹과 코드값의 캐시가 갈린다', () => {
    expect(reasonLookupKeys.group).toEqual(['stock-adjust-reasons', 'group']);
    expect(reasonLookupKeys.values(9901)).toEqual(['stock-adjust-reasons', 'values', 9901]);
  });

  it('그룹마다 값 캐시가 갈린다', () => {
    expect(reasonLookupKeys.values(9902)).not.toEqual(reasonLookupKeys.values(9901));
  });
});

describe('useAdjustReasonLookup — 조회', () => {
  it('그룹코드로 좁혀 그룹을 찾고 그 번호로 코드값을 부른다', async () => {
    const { fetch, urls } = recordingFetch(defaultRoutes());
    const { result } = renderHookWithProviders(() => useAdjustReasonLookup(), { fetch });

    await waitFor(() => {
      expect(result.current.entries).toHaveLength(2);
    });

    const groupUrl = urls.find((url) => url.pathname === CODE_GROUPS_PATH);
    const valueUrl = urls.find((url) => url.pathname === CODE_VALUES_PATH);

    expect(groupUrl?.searchParams.get('q')).toBe(ADJUST_REASON_GROUP_CODE);
    expect(groupUrl?.searchParams.get('includeInactive')).toBe('true');
    expect(valueUrl?.searchParams.get('codeGroupId')).toBe('9901');
  });

  it('코드값은 미사용 포함을 켜지 않는다 — 이름을 푸는 자리가 아니다', async () => {
    const { fetch, urls } = recordingFetch(defaultRoutes());
    const { result } = renderHookWithProviders(() => useAdjustReasonLookup(), { fetch });

    await waitFor(() => {
      expect(result.current.entries).toHaveLength(2);
    });

    expect(
      urls.find((url) => url.pathname === CODE_VALUES_PATH)?.searchParams.get('includeInactive'),
    ).toBeNull();
  });

  it('그룹을 못 찾으면 코드값을 부르지 않는다', async () => {
    const { fetch, urls } = recordingFetch([
      route(CODE_GROUPS_PATH, []),
      route(CODE_VALUES_PATH, reasonCodeValueFixtures),
    ]);
    const { result } = renderHookWithProviders(() => useAdjustReasonLookup(), { fetch });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(urls.filter((url) => url.pathname === CODE_VALUES_PATH)).toEqual([]);
    expect(result.current.entries).toEqual([]);
    expect(result.current.isError).toBe(false);
  });

  it('그룹이 없는 것은 실패가 아니다', async () => {
    const { fetch } = recordingFetch([route(CODE_GROUPS_PATH, [])]);
    const { result } = renderHookWithProviders(() => useAdjustReasonLookup(), { fetch });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.isError).toBe(false);
    expect(lookupNote(result.current)).toBeUndefined();
  });
});

describe('useAdjustReasonLookup — 값 무분기', () => {
  const arbitraryCodes = ['SYN-RSN-ALPHA', 'SYN-RSN-OMEGA', 'COUNT_VARIANCE', '0', 'false', '합성'];

  it.each(arbitraryCodes)('임의 코드 %s가 그대로 선택지가 된다', async (code) => {
    const { fetch } = recordingFetch(defaultRoutes([codeValue(code)]));
    const { result } = renderHookWithProviders(() => useAdjustReasonLookup(), { fetch });

    await waitFor(() => {
      expect(result.current.entries).toHaveLength(1);
    });

    expect(result.current.entries[0]).toEqual({
      value: code,
      label: `${code} · 합성 사유`,
      isActive: true,
    });
    expect(toSelectOptions(result.current)).toEqual([
      { value: code, label: `${code} · 합성 사유` },
    ]);
  });

  it('받은 차례를 바꾸지 않는다', async () => {
    const { fetch } = recordingFetch(
      defaultRoutes([codeValue('SYN-RSN-OMEGA'), codeValue('SYN-RSN-ALPHA')]),
    );
    const { result } = renderHookWithProviders(() => useAdjustReasonLookup(), { fetch });

    await waitFor(() => {
      expect(result.current.entries).toHaveLength(2);
    });

    expect(result.current.entries.map((entry) => entry.value)).toEqual([
      'SYN-RSN-OMEGA',
      'SYN-RSN-ALPHA',
    ]);
  });

  it('받은 값을 하나도 거르지 않는다', async () => {
    const codes = arbitraryCodes.map((code) => codeValue(code));
    const { fetch } = recordingFetch(defaultRoutes(codes));
    const { result } = renderHookWithProviders(() => useAdjustReasonLookup(), { fetch });

    await waitFor(() => {
      expect(result.current.entries).toHaveLength(codes.length);
    });

    expect(result.current.entries.map((entry) => entry.value)).toEqual(arbitraryCodes);
  });
});

describe('useAdjustReasonLookup — 실패와 잘림', () => {
  it('그룹 조회가 실패하면 실패로 말한다', async () => {
    const { fetch } = recordingFetch([failingRoute(CODE_GROUPS_PATH, 500)]);
    const { result } = renderHookWithProviders(() => useAdjustReasonLookup(), { fetch });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });

    expect(lookupNote(result.current)).toBe(t.lookups.failed);
    expect(result.current.entries).toEqual([]);
  });

  it('코드값 조회가 실패하면 실패로 말한다', async () => {
    const { fetch } = recordingFetch([
      route(CODE_GROUPS_PATH, reasonGroupFixtures),
      failingRoute(CODE_VALUES_PATH, 500),
    ]);
    const { result } = renderHookWithProviders(() => useAdjustReasonLookup(), { fetch });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });

    expect(lookupNote(result.current)).toBe(t.lookups.failed);
  });

  it('목록이 잘리면 그 사실을 밝힌다', async () => {
    const { fetch } = recordingFetch([
      route(CODE_GROUPS_PATH, reasonGroupFixtures),
      route(CODE_VALUES_PATH, reasonCodeValueFixtures, 120),
    ]);
    const { result } = renderHookWithProviders(() => useAdjustReasonLookup(), { fetch });

    await waitFor(() => {
      expect(result.current.truncated).toBe(true);
    });

    expect(lookupNote(result.current)).toBe(t.lookups.truncated);
  });

  it('그룹 재조회가 실패하면 지난 선택지도 함께 사라진다', async () => {
    const { fetch } = recordingFetch([
      flakyGroupRoute(),
      route(CODE_VALUES_PATH, reasonCodeValueFixtures),
    ]);
    const { result, queryClient } = renderHookWithProviders(() => useAdjustReasonLookup(), {
      fetch,
    });

    await waitFor(() => {
      expect(result.current.entries).toHaveLength(2);
    });

    expect(result.current.isError).toBe(false);

    await act(async () => {
      await queryClient.refetchQueries({ queryKey: reasonLookupKeys.group });
    });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });

    expect(result.current.entries).toEqual([]);
    expect(lookupNote(result.current)).toBe(t.lookups.failed);
  });

  it('그룹 번호가 바뀌면 값 목록도 갈린다', async () => {
    const { fetch } = recordingFetch([swappingGroupRoute(), perGroupValueRoute()]);
    const { result, queryClient } = renderHookWithProviders(() => useAdjustReasonLookup(), {
      fetch,
    });

    await waitFor(() => {
      expect(result.current.entries.map((entry) => entry.value)).toEqual(['SYN-RSN-ALPHA']);
    });

    await act(async () => {
      await queryClient.refetchQueries({ queryKey: reasonLookupKeys.group });
    });

    await waitFor(() => {
      expect(result.current.entries.map((entry) => entry.value)).toEqual(['SYN-RSN-OMEGA']);
    });
  });

  it('다시 시도하면 두 조회가 함께 다시 나간다', async () => {
    const { fetch, urls } = recordingFetch(defaultRoutes());
    const { result } = renderHookWithProviders(() => useAdjustReasonLookup(), { fetch });

    await waitFor(() => {
      expect(result.current.entries).toHaveLength(2);
    });

    result.current.refetch();

    await waitFor(() => {
      expect(urls.filter((url) => url.pathname === CODE_GROUPS_PATH)).toHaveLength(2);
    });

    await waitFor(() => {
      expect(urls.filter((url) => url.pathname === CODE_VALUES_PATH)).toHaveLength(2);
    });
  });
});
