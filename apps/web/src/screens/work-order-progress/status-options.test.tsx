import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderHookWithProviders, type StubFetch } from '../../test/api-harness';
import {
  STATUS_OPTION_SIZE,
  useWorkOrderStatusOptions,
  WORK_ORDER_STATUS_GROUP_CODE,
} from './status-options';

const codeValue = (
  code: string,
  codeName: string,
  displayOrder: number,
  nameKo?: string | null,
): Record<string, unknown> => ({
  codeValueId: 9000 + displayOrder,
  codeGroupId: 42,
  code,
  codeName,
  displayOrder,
  isActive: true,
  ...(nameKo === undefined ? {} : { nameKo }),
});

const stub = (
  options: { fail?: boolean; items?: Record<string, unknown>[] } = {},
): { urls: string[]; fetch: StubFetch } => {
  const urls: string[] = [];
  const fetch: StubFetch = async (request) => {
    const url = new URL(request.url);
    urls.push(`${url.pathname}${url.search}`);

    if (options.fail === true) return jsonResponse({ message: '실패' }, { status: 500 });

    const items = options.items ?? [
      codeValue('SYN_WAIT', '대기', 2),
      codeValue('SYN_RUN', '진행중', 1),
    ];
    return jsonResponse({ items, page: { page: 1, size: 100, total: items.length } });
  };

  return { urls, fetch };
};

const renderOptions = (options: Parameters<typeof stub>[0] = {}) => {
  const stubbed = stub(options);
  const rendered = renderHookWithProviders(() => useWorkOrderStatusOptions(), {
    fetch: stubbed.fetch,
  });

  return { ...rendered, urls: stubbed.urls };
};

describe('useWorkOrderStatusOptions', () => {
  it('마스터가 정한 순서를 그대로 따른다 — 화면이 다시 줄 세우면 마스터와 어긋난다', async () => {
    const { result } = renderOptions();

    await waitFor(() => {
      expect(result.current.isPending).toBe(false);
    });
    expect(result.current.options).toEqual([
      { value: 'SYN_RUN', label: '진행중' },
      { value: 'SYN_WAIT', label: '대기' },
    ]);
  });

  it('다국어 이름이 있으면 그것을 표시명으로 쓰고, 비면 기본 이름으로 물러난다', async () => {
    const { result } = renderOptions({
      items: [
        codeValue('SYN_RUN', '진행중', 1, '진행 중(현지)'),
        codeValue('SYN_WAIT', '대기', 2, '   '),
        codeValue('SYN_DONE', '완료', 3, null),
      ],
    });

    await waitFor(() => {
      expect(result.current.isPending).toBe(false);
    });
    expect(result.current.labelOf('SYN_RUN')).toBe('진행 중(현지)');
    expect(result.current.labelOf('SYN_WAIT')).toBe('대기');
    expect(result.current.labelOf('SYN_DONE')).toBe('완료');
  });

  it('코드를 표시명으로 바꾼다', async () => {
    const { result } = renderOptions();

    await waitFor(() => {
      expect(result.current.isPending).toBe(false);
    });
    expect(result.current.labelOf('SYN_RUN')).toBe('진행중');
  });

  it('표시명을 모르는 코드는 받은 값을 그대로 둔다', async () => {
    const { result } = renderOptions();

    await waitFor(() => {
      expect(result.current.isPending).toBe(false);
    });
    expect(result.current.labelOf('SYN_UNSEEN')).toBe('SYN_UNSEEN');
  });

  it('고른 상태가 없으면 빈 글자다 — 「전체」는 필터가 적는다', async () => {
    const { result } = renderOptions();

    await waitFor(() => {
      expect(result.current.isPending).toBe(false);
    });
    expect(result.current.labelOf(undefined)).toBe('');
  });

  describe('그룹을 가리키는 법', () => {
    it('그룹코드로 부른다 — 채번 번호는 환경마다 다르다', async () => {
      const { urls } = renderOptions();

      await waitFor(() => {
        expect(urls).toHaveLength(1);
      });
      expect(urls[0]).toContain(`codeGroupCode=${WORK_ORDER_STATUS_GROUP_CODE}`);
      expect(urls[0]).not.toContain('codeGroupId');
    });

    it('쓰지 않게 된 상태도 받는다 — 그 상태로 만들어 둔 W/O 가 남아 있다', async () => {
      const { urls } = renderOptions();

      await waitFor(() => {
        expect(urls).toHaveLength(1);
      });
      expect(urls[0]).toContain('includeInactive=true');
    });

    it(`한 번에 ${String(STATUS_OPTION_SIZE)}건을 받는다`, async () => {
      const { urls } = renderOptions();

      await waitFor(() => {
        expect(urls).toHaveLength(1);
      });
      expect(urls[0]).toContain(`size=${String(STATUS_OPTION_SIZE)}`);
    });
  });

  describe('선택지를 세울 수 없을 때', () => {
    it.each([
      ['조회가 실패하면', { fail: true }],
      ['값이 하나도 없으면', { items: [] }],
    ])('⛔ %s 그 사실을 알린다', async (_name, options) => {
      const { result } = renderOptions(options);

      await waitFor(() => {
        expect(result.current.isPending).toBe(false);
      });
      expect(result.current.isUnavailable).toBe(true);
      expect(result.current.options).toEqual([]);
    });

    it('받기 전에는 「못 세운다」고 하지 않는다 — 모르는 것을 안다고 하지 않는다', () => {
      const { result } = renderOptions();

      expect(result.current.isPending).toBe(true);
      expect(result.current.isUnavailable).toBe(false);
    });

    it('값이 있으면 「못 세운다」고 하지 않는다', async () => {
      const { result } = renderOptions();

      await waitFor(() => {
        expect(result.current.isPending).toBe(false);
      });
      expect(result.current.isUnavailable).toBe(false);
    });
  });
});
