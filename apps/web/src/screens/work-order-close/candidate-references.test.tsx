import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import { useWorkOrderCloseUomLookup } from './candidate-references';
const recordingFetch = (routes: StubRoute[]): { fetch: StubFetch; urls: URL[] } => {
  const urls: URL[] = [];
  const stub = createStubFetch(routes);
  const fetch: StubFetch = async (request) => {
    urls.push(new URL(request.url));
    return stub(request);
  };
  return { fetch, urls };
};
const pathRoute = (path: string, respond: () => Response): StubRoute => ({
  match: (request) => new URL(request.url).pathname === path,
  respond,
});

describe('work-order close candidate references', () => {
  it('loads active and inactive UOM names with includeInactive and preserves truncation', async () => {
    const { fetch, urls } = recordingFetch([
      pathRoute('/mdm/uoms', () =>
        jsonResponse({
          items: [
            {
              uomId: 920001,
              uomCode: 'SYN-EA',
              uomName: 'Synthetic Each',
              decimalScale: 0,
              isActive: true,
            },
            {
              uomId: 920002,
              uomCode: 'SYN-KG',
              uomName: 'Synthetic Kilogram',
              decimalScale: 3,
              isActive: false,
            },
          ],
          page: { page: 1, size: 25, total: 3 },
        }),
      ),
    ]);
    const { result } = renderHookWithProviders(() => useWorkOrderCloseUomLookup(), { fetch });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current).toMatchObject({
      entries: [
        { uomId: 920001, label: 'SYN-EA · Synthetic Each' },
        { uomId: 920002, label: 'SYN-KG · Synthetic Kilogram' },
      ],
      isError: false,
      truncated: true,
    });
    expect(urls.map((url) => url.searchParams.get('page'))).toEqual(['1', '2']);
    expect(urls[0]?.searchParams.get('includeInactive')).toBe('true');
    expect(typeof result.current.refetch).toBe('function');
  });
});
