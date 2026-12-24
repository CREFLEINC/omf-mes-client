import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { ToolPmOrderScreen } from './screen';

const t = messages.toolPmOrder;
const more = messages.common.filterMore;

const EMPTY_PAGE = { items: [], page: { page: 1, size: 50, total: 0 } };

const setup = (route = '/equipment/tool-pm-order', moldPage: unknown = EMPTY_PAGE) => {
  const moldQueries: URL[] = [];

  renderWithProviders(<ToolPmOrderScreen />, {
    fetch: createStubFetch([
      {
        match: (request) => new URL(request.url).pathname === '/mdm/molds',
        respond: (request) => {
          moldQueries.push(new URL(request.url));
          return jsonResponse(moldPage);
        },
      },
      {
        match: (request) => ['/mdm/plants', '/app/users'].includes(new URL(request.url).pathname),
        respond: () => jsonResponse(EMPTY_PAGE),
      },
    ]),
    route,
  });

  return { moldQueries, user: userEvent.setup() };
};

const filterPane = () => within(screen.getByRole('region', { name: t.panes.filters }));

describe('ToolPmOrderScreen — 조회 조건(C-6)', () => {
  it('접힌 체크칸에 걸린 조건이 칩이 되고 × 가 그 조건만 풀어 다시 조회한다', async () => {
    const { moldQueries, user } = setup();

    await waitFor(() => {
      expect(moldQueries.length).toBeGreaterThan(0);
    });
    expect(filterPane().getAllByRole('button', { name: /조건 제거$/ })).toHaveLength(2);

    await user.click(filterPane().getByRole('button', { name: more.remove(t.filters.dueOnly) }));

    await waitFor(() => {
      expect(moldQueries.at(-1)?.searchParams.get('pmDueOnly')).toBeNull();
    });
    expect(moldQueries.at(-1)?.searchParams.get('withOpenMaintenanceOrder')).toBe('false');
  });
});
