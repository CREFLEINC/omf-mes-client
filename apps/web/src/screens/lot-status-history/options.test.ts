// @vitest-environment jsdom

import type { components } from '@omf-mes/api-client';
import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { LOT_STATUS_GROUP_CODE, LOT_TYPE_GROUP_CODE, useLotCodeOptions } from './options';

const PATH = '/mdm/code-values';

const value = (code: string, displayOrder: number): components['schemas']['CodeValue'] => ({
  codeValueId: 1000 + displayOrder,
  codeGroupId: 2001,
  code,
  codeName: `${code} 이름`,
  displayOrder,
  isActive: displayOrder !== 2,
});

const route = (body: unknown, status = 200): StubRoute => ({
  match: (request) => request.method === 'GET' && new URL(request.url).pathname === PATH,
  respond: () => jsonResponse(body, { status }),
});

const listBody = (items: components['schemas']['CodeValue'][], total = items.length) => ({
  items,
  page: { page: 1, size: 50, total },
});

describe('LOT 코드 선택지', () => {
  it.each([LOT_TYPE_GROUP_CODE, LOT_STATUS_GROUP_CODE] as const)(
    '%s를 codeGroupCode로 직접 조회하고 codeGroupId는 보내지 않는다',
    async (codeGroupCode) => {
      const urls: URL[] = [];
      const stub = createStubFetch([route(listBody([value('SAMPLE_A', 1)]))]);
      const fetch = async (request: Request): Promise<Response> => {
        urls.push(new URL(request.url));
        return stub(request);
      };
      const { result } = renderHookWithProviders(() => useLotCodeOptions(codeGroupCode), {
        fetch,
      });

      await waitFor(() => expect(result.current.isSuccess).toBe(true));
      expect(urls[0]?.searchParams.get('codeGroupCode')).toBe(codeGroupCode);
      expect(urls[0]?.searchParams.has('codeGroupId')).toBe(false);
    },
  );
});
