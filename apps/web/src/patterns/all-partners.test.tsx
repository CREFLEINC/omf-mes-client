import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderHookWithProviders } from '../test/api-harness';
import { useAllPartners } from './all-partners';

const partner = (id: number) => ({
  partnerId: id,
  partnerCode: `SYN-P${String(id)}`,
  partnerName: `합성 거래처 ${String(id)}`,
  isActive: true,
});

const names = (data: { items: ReturnType<typeof partner>[] }) =>
  data.items.map((item) => item.partnerName);

describe('useAllPartners — 거래처 전체 한 캐시(성능 점검 하-6)', () => {
  it('두 화면이 각자 불러도 거래처 목록은 한 번만 받고, select 로 저마다 모양을 바꾼다', async () => {
    const asked: string[] = [];
    const { result } = renderHookWithProviders(
      () => ({ raw: useAllPartners(), named: useAllPartners({ select: names }) }),
      {
        fetch: async (request) => {
          const url = new URL(request.url);
          asked.push(`${url.pathname}?${url.searchParams.get('includeInactive') ?? ''}`);
          return jsonResponse({
            items: [partner(1), partner(2)],
            page: { page: 1, size: 200, total: 2 },
          });
        },
      },
    );

    await waitFor(() =>
      expect(result.current.named.data).toEqual(['합성 거래처 1', '합성 거래처 2']),
    );
    expect(result.current.raw.data?.items).toHaveLength(2);
    expect(asked).toEqual(['/mdm/partners?true']);
  });
});
