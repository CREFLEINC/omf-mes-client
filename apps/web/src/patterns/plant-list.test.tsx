import { screen, waitFor } from '@testing-library/react';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderWithProviders, type StubFetch } from '../test/api-harness';
import { useApiClient } from './api-context';
import { fetchBusinessUnitList } from './business-unit-list';
import { fetchPlantList } from './plant-list';

const PLANTS = [
  { plantId: 11, plantCode: 'PA', plantName: '가 공장', businessUnitId: 1, isActive: true },
  { plantId: 12, plantCode: 'PB', plantName: '나 공장', businessUnitId: 1, isActive: false },
];

const BUSINESS_UNITS = [
  { businessUnitId: 1, businessUnitCode: 'BA', businessUnitName: '가 사업부', isActive: true },
  { businessUnitId: 2, businessUnitCode: 'BB', businessUnitName: '나 사업부', isActive: false },
];

const masterServer = (): { fetch: StubFetch; seen: string[] } => {
  const seen: string[] = [];

  return {
    seen,
    fetch: (request) => {
      const url = new URL(request.url);
      const master = url.pathname.endsWith('/mdm/plants') ? 'plants' : 'business-units';
      const withInactive = url.searchParams.get('includeInactive') === 'true';
      const rows: { isActive: boolean }[] = master === 'plants' ? PLANTS : BUSINESS_UNITS;
      const items = rows.filter((row) => withInactive || row.isActive);
      seen.push(`${master}${url.search}`);

      return Promise.resolve(
        jsonResponse({ items, page: { page: 1, size: 200, total: items.length } }),
      );
    },
  };
};

const PlantCodes = ({
  name,
  includeInactive,
}: {
  name: string;
  includeInactive: boolean;
}): ReactNode => {
  const { client } = useApiClient();
  const plants = useQuery({
    queryKey: [name, 'plants'] as const,
    queryFn: async (context) =>
      (await fetchPlantList(context, client, { includeInactive })).items.map(
        (plant) => plant.plantCode,
      ),
  });

  return <output aria-label={name}>{plants.data?.join(',') ?? 'none'}</output>;
};

const BusinessUnitCodes = ({
  name,
  includeInactive,
}: {
  name: string;
  includeInactive: boolean;
}): ReactNode => {
  const { client } = useApiClient();
  const units = useQuery({
    queryKey: [name, 'business-units'] as const,
    queryFn: async (context) =>
      (await fetchBusinessUnitList(context, client, { includeInactive })).items.map(
        (unit) => unit.businessUnitCode,
      ),
  });

  return <output aria-label={name}>{units.data?.join(',') ?? 'none'}</output>;
};

describe('fetchPlantList · fetchBusinessUnitList — 화면마다 따로 묻던 공장과 사업부를 조건마다 한 번만 받는다', () => {
  it('공장은 비활성 포함과 유효한 것만을 따로 한 번씩 묻고, 같은 조건끼리는 함께 쓴다', async () => {
    const server = masterServer();
    renderWithProviders(
      <>
        <PlantCodes name="history" includeInactive />
        <PlantCodes name="history-filter" includeInactive />
        <PlantCodes name="picker" includeInactive={false} />
        <PlantCodes name="picker-dialog" includeInactive={false} />
      </>,
      { fetch: server.fetch },
    );

    await waitFor(() => {
      expect(screen.getByLabelText('history-filter')).toHaveTextContent('PA,PB');
      expect(screen.getByLabelText('picker-dialog')).toHaveTextContent('PA');
    });
    expect(screen.getByLabelText('history')).toHaveTextContent('PA,PB');
    expect(screen.getByLabelText('picker')).not.toHaveTextContent('PB');
    expect([...server.seen].sort()).toEqual([
      'plants?includeInactive=true&page=1&size=200',
      'plants?page=1&size=200',
    ]);
  });

  it('사업부도 조건마다 한 번씩만 묻는다', async () => {
    const server = masterServer();
    renderWithProviders(
      <>
        <BusinessUnitCodes name="history" includeInactive />
        <BusinessUnitCodes name="history-filter" includeInactive />
        <BusinessUnitCodes name="picker" includeInactive={false} />
        <BusinessUnitCodes name="picker-dialog" includeInactive={false} />
      </>,
      { fetch: server.fetch },
    );

    await waitFor(() => {
      expect(screen.getByLabelText('history-filter')).toHaveTextContent('BA,BB');
      expect(screen.getByLabelText('picker-dialog')).toHaveTextContent('BA');
    });
    expect(screen.getByLabelText('picker')).not.toHaveTextContent('BB');
    expect([...server.seen].sort()).toEqual([
      'business-units?includeInactive=true&page=1&size=200',
      'business-units?page=1&size=200',
    ]);
  });
});
