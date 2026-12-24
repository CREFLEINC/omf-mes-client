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
  useChannelDetail,
  useChannelList,
  useInspectionItemSpecs,
  useInspectionPlanVersions,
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
