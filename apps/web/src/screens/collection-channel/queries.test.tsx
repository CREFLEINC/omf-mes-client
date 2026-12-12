import { messages } from '@omf-mes/i18n';
import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderHookWithProviders } from '../../test/api-harness';
import {
  channelListResponse,
  makeChannel,
  specListResponse,
  versionListResponse,
} from './fixtures';
import {
  plantIdQuery,
  useChannelDetail,
  useChannelList,
  useInspectionItemSpecs,
  useInspectionPlanVersions,
  useUomLookup,
} from './queries';

describe('채널 조회의 착수 조건', () => {
  const fetch = createStubFetch([
    {
      match: (request) => new URL(request.url).pathname === '/maintenance/collection-channels',
      respond: () => jsonResponse(channelListResponse()),
    },
  ]);

  it('설비를 고르기 전에는 대기 상태로 남고 실패하지 않는다', async () => {
    const { result } = renderHookWithProviders(() => useChannelList(null, false), { fetch });

    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(result.current.isError).toBe(false);
    expect(result.current.fetchStatus).toBe('idle');
    expect(result.current.data).toBeUndefined();
  });

  it('설비를 고르면 그때 조회가 나간다', async () => {
    const { result } = renderHookWithProviders(() => useChannelList(3001, false), { fetch });

    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data?.items).toHaveLength(4);
  });
});

describe('문구 소유', () => {
  it('이 화면의 문구 묶음을 쓴다', () => {
    expect(messages.collectionChannel.title).toBe('수집 채널 매핑 관리');
  });
});

describe('공장 조건 읽기', () => {
  it('고른 공장은 숫자 조건이 된다', () => {
    expect(plantIdQuery('11')).toEqual({ plantId: 11 });
  });

  it('고르지 않았으면 조건 자체가 없다', () => {
    expect(plantIdQuery('')).toEqual({});
  });

  it('숫자로 읽을 수 없으면 조건 자체가 없다', () => {
    expect(plantIdQuery('전체')).toEqual({});
  });

  it('0 이하는 식별자가 될 수 없어 조건에서 뺀다', () => {
    expect(plantIdQuery('0')).toEqual({});
    expect(plantIdQuery('-3')).toEqual({});
  });

  it('정수가 아니면 조건에서 뺀다', () => {
    expect(plantIdQuery('1.5')).toEqual({});
  });
});

describe('채널 상세의 착수 조건', () => {
  const fetch = createStubFetch([
    {
      match: (request) => new URL(request.url).pathname === '/maintenance/collection-channels/7003',
      respond: () => jsonResponse(makeChannel(7003, 'BARREL_TEMP'), { headers: { ETag: 'W/"3"' } }),
    },
  ]);

  it('창을 열기 전에는 대기 상태로 남고 실패하지 않는다', async () => {
    const { result } = renderHookWithProviders(() => useChannelDetail(null), { fetch });

    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(result.current.isError).toBe(false);
    expect(result.current.fetchStatus).toBe('idle');
  });

  it('창을 열면 그때 조회가 나간다', async () => {
    const { result } = renderHookWithProviders(() => useChannelDetail(7003), { fetch });

    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data?.channelKey).toBe('BARREL_TEMP');
  });
});

describe('단위 선택 목록', () => {
  const uomsFetch = (body: unknown, status = 200) =>
    createStubFetch([
      {
        match: (request) => new URL(request.url).pathname === '/mdm/uoms',
        respond: () => jsonResponse(body, { status }),
      },
    ]);

  it('고르는 값이 단위 코드다', async () => {
    const { result } = renderHookWithProviders(() => useUomLookup(), {
      fetch: uomsFetch({
        items: [{ uomId: 7, uomCode: 'SEC', uomName: '초', decimalScale: 2, isActive: true }],
        page: { page: 1, size: 100, total: 1 },
      }),
    });

    await waitFor(() => expect(result.current.uoms).toHaveLength(1));
    expect(result.current.uoms[0]).toEqual({ value: 'SEC', label: 'SEC · 초' });
  });

  it('목록이 잘리면 그 사실을 알린다', async () => {
    const { result } = renderHookWithProviders(() => useUomLookup(), {
      fetch: uomsFetch({
        items: [{ uomId: 7, uomCode: 'SEC', uomName: '초', decimalScale: 2, isActive: true }],
        page: { page: 1, size: 100, total: 40 },
      }),
    });

    await waitFor(() => expect(result.current.truncated).toBe(true));
  });

  it('불러오지 못하면 그 사실을 알린다', async () => {
    const { result } = renderHookWithProviders(() => useUomLookup(), {
      fetch: uomsFetch({ errors: [] }, 500),
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});

describe('좁혀 가는 조회의 착수 조건', () => {
  const spy = (): { fetch: ReturnType<typeof createStubFetch>; sent: Request[] } => {
    const sent: Request[] = [];

    return {
      sent,
      fetch: createStubFetch([
        {
          match: (request) =>
            new URL(request.url).pathname === '/quality/inspection-plan-versions/4101/items',
          respond: (request) => {
            sent.push(request);

            return jsonResponse(specListResponse());
          },
        },
        {
          match: (request) => new URL(request.url).pathname === '/quality/inspection-plan-versions',
          respond: (request) => {
            sent.push(request);

            return jsonResponse(versionListResponse());
          },
        },
      ]),
    };
  };

  const settle = async (): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  };

  it('검사기준을 고르기 전에는 버전 조회가 나가지 않는다', async () => {
    const { fetch, sent } = spy();

    const { result } = renderHookWithProviders(() => useInspectionPlanVersions(null), { fetch });

    await settle();

    expect(sent).toHaveLength(0);
    expect(result.current.isError).toBe(false);
  });

  it('버전을 고르기 전에는 항목 조회가 나가지 않는다', async () => {
    const { fetch, sent } = spy();

    const { result } = renderHookWithProviders(() => useInspectionItemSpecs(null), { fetch });

    await settle();

    expect(sent).toHaveLength(0);
    expect(result.current.isError).toBe(false);
  });

  it('고르면 그때 조회가 나간다', async () => {
    const { fetch, sent } = spy();
    const versions = renderHookWithProviders(() => useInspectionPlanVersions(4001), { fetch });

    await waitFor(() => expect(versions.result.current.items.length).toBeGreaterThan(0));

    const specs = renderHookWithProviders(() => useInspectionItemSpecs(4101), { fetch });

    await waitFor(() => expect(specs.result.current.items.length).toBeGreaterThan(0));
    expect(sent).toHaveLength(2);
  });
});
