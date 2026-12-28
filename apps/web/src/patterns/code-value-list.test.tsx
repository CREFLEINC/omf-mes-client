import { screen, waitFor } from '@testing-library/react';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderWithProviders, type StubFetch } from '../test/api-harness';
import { useApiClient } from './api-context';
import { fetchCodeValueList, type CodeValueListFilter } from './code-value-list';

const CODES: Record<string, { code: string; isActive: boolean }[]> = {
  LOT_STATUS: [
    { code: 'AVAILABLE', isActive: true },
    { code: 'LEGACY_HOLD', isActive: false },
  ],
  ITEM_TYPE: [{ code: 'RAW', isActive: true }],
};

const codeServer = (): { fetch: StubFetch; seen: string[] } => {
  const seen: string[] = [];

  return {
    seen,
    fetch: (request) => {
      const url = new URL(request.url);
      const withInactive = url.searchParams.get('includeInactive') === 'true';
      const items = (CODES[url.searchParams.get('codeGroupCode') ?? ''] ?? []).filter(
        (value) => withInactive || value.isActive,
      );
      seen.push(url.search);

      return Promise.resolve(
        jsonResponse({ items, page: { page: 1, size: 200, total: items.length } }),
      );
    },
  };
};

const CodeNames = ({ name, filter }: { name: string; filter: CodeValueListFilter }): ReactNode => {
  const { client } = useApiClient();
  const codes = useQuery({
    queryKey: [name, 'codes'] as const,
    queryFn: async (context) =>
      (await fetchCodeValueList(context, client, filter)).items.map((value) => value.code),
  });

  return <output aria-label={name}>{codes.data?.join(',') ?? 'none'}</output>;
};

describe('fetchCodeValueList — 화면마다 따로 묻던 공통코드를 그룹과 조건마다 한 번만 받는다', () => {
  it('같은 그룹을 같은 조건으로 읽는 조회끼리만 함께 쓰고, 그룹이나 비활성 포함 여부가 다르면 따로 묻는다', async () => {
    const server = codeServer();
    renderWithProviders(
      <>
        <CodeNames
          name="stock-list"
          filter={{ codeGroupCode: 'LOT_STATUS', includeInactive: true }}
        />
        <CodeNames
          name="trace-tree"
          filter={{ includeInactive: true, codeGroupCode: 'LOT_STATUS' }}
        />
        <CodeNames name="hold-form" filter={{ codeGroupCode: 'LOT_STATUS' }} />
        <CodeNames
          name="hold-dialog"
          filter={{ codeGroupCode: 'LOT_STATUS', includeInactive: false }}
        />
        <CodeNames name="item-picker" filter={{ codeGroupCode: 'ITEM_TYPE' }} />
      </>,
      { fetch: server.fetch },
    );

    await waitFor(() => {
      expect(screen.getByLabelText('trace-tree')).toHaveTextContent('AVAILABLE,LEGACY_HOLD');
      expect(screen.getByLabelText('hold-dialog')).toHaveTextContent('AVAILABLE');
      expect(screen.getByLabelText('item-picker')).toHaveTextContent('RAW');
    });
    expect(screen.getByLabelText('stock-list')).toHaveTextContent('AVAILABLE,LEGACY_HOLD');
    expect(screen.getByLabelText('hold-form')).not.toHaveTextContent('LEGACY_HOLD');
    expect([...server.seen].sort()).toEqual([
      '?codeGroupCode=ITEM_TYPE&page=1&size=200',
      '?codeGroupCode=LOT_STATUS&includeInactive=true&page=1&size=200',
      '?codeGroupCode=LOT_STATUS&page=1&size=200',
    ]);
  });
});
