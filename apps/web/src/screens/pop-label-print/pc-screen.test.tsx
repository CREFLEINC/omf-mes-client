import { messages } from '@omf-mes/i18n';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { PopIdentityProvider } from '../../patterns/pop-identity';
import { PuToastHost } from '../../patterns/pop-uniform';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { splitLot } from '../goods-issue-qr/split-fixtures';
import { directLot } from '../pop-direct-lot-label/direct-fixtures';
import { PcLabelPrint } from './pc-screen';

const t = messages.popLabelPrint;
const issue = messages.goodsIssueQr;

const SPLIT = splitLot({ lotId: 3, splitAt: '2026-12-24T03:05:00Z' });
const DIRECT = directLot({ lotId: 8, lotNo: 'SYN-DR-M-0008' });

afterEach(() => {
  delete window.pop;
});

const setup = ({ isPrintBroken = false } = {}) => {
  const issued: unknown[] = [];
  const lists: URL[] = [];
  const listOf = (path: string, items: unknown[]) => ({
    match: (request: Request) => new URL(request.url).pathname === path,
    respond: (request: Request) => {
      const url = new URL(request.url);
      const shown = url.searchParams.get('labelState') === 'UNPRINTED' ? items : [];

      lists.push(url);

      return jsonResponse({
        items: shown,
        page: { page: 1, size: 200, total: shown.length },
        unprintedCount: items.length,
      });
    },
  });

  window.pop = {
    rendition: {
      save: () =>
        isPrintBroken ? Promise.reject(new Error('용지 없음')) : Promise.resolve('/tmp/x.tspl'),
    },
  } as unknown as typeof window.pop;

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
      <PcLabelPrint />
      <PuToastHost />
    </PopIdentityProvider>,
    {
      fetch: createStubFetch([
        {
          match: (request) => new URL(request.url).pathname.endsWith('/accessible-screens'),
          respond: () => jsonResponse({ screenCodes: ['P-01-02', 'P-06-03'], items: [] }),
        },
        listOf('/logistics/split-material-lots', [SPLIT]),
        listOf('/logistics/goods-issue-bundles', []),
        listOf('/inventory/stock-direct-registration-lots', [DIRECT]),
        {
          match: (request) => new URL(request.url).pathname === '/app/printers',
          respond: () => jsonResponse({ items: [] }),
        },
        {
          match: (request) =>
            new URL(request.url).pathname === '/app/document-issues' && request.method === 'POST',
          respond: async (request) => {
            issued.push(await request.json());

            return jsonResponse(
              {
                items: [
                  {
                    documentIssueLogId: 9000 + issued.length,
                    issueSeq: 1,
                    lotNo: null,
                    printOutcome: 'PENDING',
                  },
                ],
              },
              { status: 201 },
            );
          },
        },
        {
          match: (request) => /:report-print$/u.test(new URL(request.url).pathname),
          respond: () => jsonResponse({}),
        },
      ]),
    },
  );

  return { issued, lists };
};

const pickAll = async () => {
  const user = userEvent.setup();

  await screen.findByRole('checkbox', { name: issue.table.choose(SPLIT.lotNo) });
  await screen.findByRole('checkbox', { name: issue.table.choose(DIRECT.lotNo) });
  await user.click(screen.getByRole('checkbox', { name: issue.pc.pickAll }));

  return user;
};

describe('PC 모드 라벨 출력', () => {
  it('종류가 다른 라벨을 한 목록에서 골라 한 번에 발행한다', async () => {
    const { issued, lists } = setup();
    const user = await pickAll();

    await user.keyboard('{F9}');
    await screen.findByText(t.printed(2));

    expect(issued).toEqual([
      expect.objectContaining({ targets: [expect.objectContaining({ targetId: 3 })] }),
      expect.objectContaining({ targets: [expect.objectContaining({ targetId: 8 })] }),
    ]);
    expect(
      lists
        .find((url) => url.pathname === '/inventory/stock-direct-registration-lots')
        ?.searchParams.get('warehouseId'),
    ).toBe('51');
  });

  it('인쇄가 실패하면 다음 종류의 라벨도 발행하지 않는다', async () => {
    const { issued } = setup({ isPrintBroken: true });
    const user = await pickAll();

    await user.keyboard('{F9}');
    await screen.findByText(new RegExp(issue.result.notSent(1).trim(), 'u'));
    await waitFor(() => {
      expect(issued).toHaveLength(1);
    });
  });
});
