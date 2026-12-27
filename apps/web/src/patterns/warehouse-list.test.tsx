import { fireEvent, screen, waitFor } from '@testing-library/react';
import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderWithProviders, type StubFetch } from '../test/api-harness';
import { useApiClient } from './api-context';
import { WAREHOUSE_LIST_KEY, fetchWarehouseList, type WarehouseListFilter } from './warehouse-list';

const warehouseServer = (): {
  fetch: StubFetch;
  seen: string[];
  serve: (codes: string[]) => void;
} => {
  const seen: string[] = [];
  let codes = ['WH10'];

  return {
    seen,
    serve: (next) => {
      codes = next;
    },
    fetch: (request) => {
      seen.push(new URL(request.url).search);

      return Promise.resolve(
        jsonResponse({
          items: codes.map((warehouseCode, index) => ({ warehouseId: index + 1, warehouseCode })),
          page: { page: 1, size: 200, total: codes.length },
        }),
      );
    },
  };
};

const WarehouseCodes = ({
  name,
  filter,
}: {
  name: string;
  filter: WarehouseListFilter;
}): ReactNode => {
  const { client } = useApiClient();
  const warehouses = useQuery({
    queryKey: [name, 'warehouses'] as const,
    queryFn: async (context) =>
      (await fetchWarehouseList(context, client, filter)).items.map(
        (warehouse) => warehouse.warehouseCode,
      ),
  });

  return <output aria-label={name}>{warehouses.data?.join(',') ?? 'none'}</output>;
};

const OpenedLater = ({ children }: { children: ReactNode }): ReactNode => {
  const [isOpen, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
        }}
      >
        open next screen
      </button>
      {isOpen ? children : null}
    </>
  );
};

describe('fetchWarehouseList — 화면마다 따로 묻던 창고 목록을 조건마다 한 번만 받는다', () => {
  it('서버에 보내는 조건이 같은 조회끼리만 함께 쓰고, 조건이 다르면 따로 묻는다', async () => {
    const server = warehouseServer();
    renderWithProviders(
      <>
        <WarehouseCodes name="picker" filter={{ includeInactive: false }} />
        <WarehouseCodes name="picker-default" filter={{}} />
        <WarehouseCodes name="plant-history" filter={{ plantId: 11, includeInactive: true }} />
        <WarehouseCodes
          name="plant-history-filter"
          filter={{ includeInactive: true, plantId: 11 }}
        />
        <WarehouseCodes name="defect" filter={{ isDefect: true }} />
      </>,
      { fetch: server.fetch },
    );

    await waitFor(() => {
      expect(screen.getByLabelText('picker-default')).toHaveTextContent('WH10');
      expect(screen.getByLabelText('plant-history-filter')).toHaveTextContent('WH10');
      expect(screen.getByLabelText('defect')).toHaveTextContent('WH10');
    });
    expect([...server.seen].sort()).toEqual([
      '?isDefect=true&page=1&size=200',
      '?page=1&size=200',
      '?plantId=11&includeInactive=true&page=1&size=200',
    ]);
  });

  it('창고를 고친 뒤에는 처음 여는 조회도 받아 둔 목록을 쓰지 않고 서버에 다시 묻는다', async () => {
    const server = warehouseServer();
    const { queryClient } = renderWithProviders(
      <>
        <WarehouseCodes name="first-screen" filter={{}} />
        <OpenedLater>
          <WarehouseCodes name="next-screen" filter={{}} />
        </OpenedLater>
      </>,
      { fetch: server.fetch },
    );
    await waitFor(() => {
      expect(screen.getByLabelText('first-screen')).toHaveTextContent('WH10');
    });

    server.serve(['WH10', 'WH99']);
    await queryClient.invalidateQueries({ queryKey: WAREHOUSE_LIST_KEY });
    fireEvent.click(screen.getByRole('button', { name: 'open next screen' }));

    await waitFor(() => {
      expect(screen.getByLabelText('next-screen')).toHaveTextContent('WH10,WH99');
    });
    expect(server.seen).toHaveLength(2);
  });
});
