import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { PAGE_SIZE } from '../../patterns/fetch-all-pages';
import { jsonResponse, renderHookWithProviders, type StubFetch } from '../../test/api-harness';
import { useWorkOrderStatusOptions, WORK_ORDER_STATUS_GROUP_CODE } from './status-options';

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

    it('서버 기본 쪽 크기에서 끊기지 않게 공용 목록의 쪽 크기를 싣는다', async () => {
      const { urls } = renderOptions();

      await waitFor(() => {
        expect(urls).toHaveLength(1);
      });
      expect(urls[0]).toContain(`size=${String(PAGE_SIZE)}`);
    });
  });
});
