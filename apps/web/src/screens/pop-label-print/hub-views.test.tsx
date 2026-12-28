import { messages } from '@omf-mes/i18n';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { PopIdentityProvider } from '../../patterns/pop-identity';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { LabelHubViews } from './hub-views';

const { views } = messages.popLabelPrint;
const { count } = messages.popChrome.remaining;

const COUNTS: Record<string, object> = {
  '/logistics/material-lot-pairs': { summary: { unprintedCount: 26 } },
  '/logistics/split-material-lots': { unprintedCount: 3 },
  '/logistics/goods-issue-bundles': { unprintedCount: 2 },
  '/inventory/stock-direct-registration-lots': { unprintedCount: 4 },
};

const setup = (screenCodes: string[]) => {
  const pathOf = (request: Request) => new URL(request.url).pathname;

  renderWithProviders(
    <PopIdentityProvider
      value={{
        terminalId: 7,
        processes: null,
        equipment: null,
        workerNo: '900028',
        plantId: 7701,
        warehouseId: 51,
      }}
    >
      <LabelHubViews current="material" isLocked={false} />
    </PopIdentityProvider>,
    {
      fetch: createStubFetch([
        {
          match: (request) => pathOf(request).endsWith('/accessible-screens'),
          respond: () => jsonResponse({ screenCodes, items: [] }),
        },
        {
          match: (request) => pathOf(request) in COUNTS,
          respond: (request) => jsonResponse(COUNTS[pathOf(request)]),
        },
      ]),
    },
  );
};

describe('라벨 출력 보기의 남은 작업 수', () => {
  it('출고 LOT에는 소포장, 묶음, 직접 등록 라벨을 더해 붙이고 남은 작업이 없는 보기에는 붙이지 않는다', async () => {
    setup(['P-01-01', 'P-01-02', 'P-06-03', 'P-06-01']);

    expect(await screen.findByRole('button', { name: count(views.labels, 9) })).toBeEnabled();
    expect(screen.getByRole('button', { name: count(views.material, 26) })).toBeEnabled();
    expect(screen.getByRole('button', { name: views.location })).toBeEnabled();
  });

  it('쓸 수 없는 화면의 남은 작업은 더하지 않는다', async () => {
    setup(['P-01-01', 'P-01-02']);

    expect(await screen.findByRole('button', { name: count(views.labels, 5) })).toBeEnabled();
  });
});
