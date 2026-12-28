import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import {
  RETURN_REISSUE_REASON,
  useReturnLabelPrint,
  type ReturnLabelLot,
  type ReturnLabelResult,
} from './return-label-print';

const pathOf = (request: Request): string => new URL(request.url).pathname;

interface Sent {
  path: string;
  body: unknown;
}

const routes = (sent: Sent[], failPrintFor: number | null = null): StubRoute[] => [
  {
    match: (request) => pathOf(request) === '/mdm/uoms',
    respond: () => jsonResponse({ items: [{ uomId: 5, uomCode: 'KG', uomName: '킬로그램' }] }),
  },
  {
    match: (request) => pathOf(request) === '/app/printers',
    respond: () =>
      jsonResponse({
        items: [
          {
            printerName: 'syn-label-printer',
            displayName: '합성 라벨 프린터',
            status: 'READY',
            statusMessage: '대기 중',
            isDefault: true,
            supportedDocumentTypeCodes: ['MATERIAL_LOT_LABEL'],
          },
        ],
      }),
  },
  {
    match: (request) => /^\/trace\/lots\/\d+$/u.test(pathOf(request)),
    respond: (request) => {
      const lotId = Number(pathOf(request).split('/').at(-1));
      return jsonResponse({
        lot: {
          lotId,
          lotNo: `SYN-LOT-${String(lotId)}`,
          lotTypeCode: 'MATERIAL',
          itemId: 701,
          initialQty: 5000,
          uomId: 5,
        },
        externalIdentifiers: [],
      });
    },
  },
  {
    match: (request) => pathOf(request) === '/logistics/material-lots/lookup',
    respond: () => jsonResponse({ message: '없는 LOT' }, { status: 404 }),
  },
  {
    match: (request) => pathOf(request) === '/app/document-issues' && request.method === 'POST',
    respond: async (request) => {
      const body = (await request.json()) as {
        documentTypeCode: string;
        targets: { targetId: number }[];
      };
      const targetId = body.targets[0]?.targetId ?? 0;
      sent.push({ path: '/app/document-issues', body });
      if (targetId === failPrintFor) return jsonResponse({ message: '발행 거부' }, { status: 409 });
      return jsonResponse(
        {
          items: [
            {
              documentIssueLogId: 7000 + targetId,
              documentTypeCode: body.documentTypeCode,
              issueSeq: 2,
              target: { targetTypeCode: 'LOT', targetId, displayName: 'SYN' },
              printOutcome: 'PENDING',
            },
          ],
        },
        { status: 201 },
      );
    },
  },
  {
    match: (request) => /:report-print$/u.test(pathOf(request)),
    respond: () => jsonResponse({}),
  },
];

const shellPrints = (): string[] => {
  const printed: string[] = [];

  window.pop = {
    rendition: {
      save: (bytes: Uint8Array) => {
        printed.push(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));

        return Promise.resolve('/tmp/x.tspl');
      },
    },
  } as unknown as typeof window.pop;

  return printed;
};

const LOT_A: ReturnLabelLot = {
  lotId: 11,
  lotNo: 'SYN-LOT-11',
  itemCode: 'SYN-ITEM-A',
  itemName: '합성 자재 A',
  qty: 345,
};
const LOT_B: ReturnLabelLot = { ...LOT_A, lotId: 12, lotNo: 'SYN-LOT-12', qty: 678 };

const Probe = ({ workerNo, lots }: { workerNo: string | null; lots: ReturnLabelLot[] }) => {
  const printing = useReturnLabelPrint(workerNo, 1);
  const [results, setResults] = useState<ReturnLabelResult[] | null>(null);

  return (
    <>
      <button
        type="button"
        onClick={() => {
          void printing.print(lots).then(setResults);
        }}
      >
        print
      </button>
      {results === null ? null : (
        <output>{results.map((each) => `${String(each.lotId)}:${each.outcome}`).join(',')}</output>
      )}
    </>
  );
};

afterEach(() => {
  delete (window as { pop?: unknown }).pop;
});

describe('useReturnLabelPrint', () => {
  it('같은 LOT 라벨을 반납 수량으로, 사유 RETURN 으로 인쇄한다', async () => {
    const user = userEvent.setup();
    const printed = shellPrints();
    const sent: Sent[] = [];
    renderWithProviders(<Probe workerNo="3391" lots={[LOT_A]} />, {
      fetch: createStubFetch(routes(sent)),
    });

    await user.click(screen.getByRole('button', { name: 'print' }));

    expect(await screen.findByText('11:printed')).toBeInTheDocument();
    expect(RETURN_REISSUE_REASON).toBe('RETURN');
    expect(sent.map((each) => each.body)).toEqual([
      expect.objectContaining({
        documentTypeCode: 'MATERIAL_LOT_LABEL',
        reissueReasonCode: 'RETURN',
        targets: [expect.objectContaining({ targetId: 11 })],
      }),
    ]);
    expect(printed).toHaveLength(1);
    expect(printed[0]).toContain('345');
    expect(printed[0]).not.toContain('5,000');
  });

  it('앞 LOT 발행이 실패하면 뒤 LOT 은 보내지 않는다', async () => {
    const user = userEvent.setup();
    shellPrints();
    const sent: Sent[] = [];
    renderWithProviders(<Probe workerNo="3391" lots={[LOT_A, LOT_B]} />, {
      fetch: createStubFetch(routes(sent, 11)),
    });

    await user.click(screen.getByRole('button', { name: 'print' }));

    expect(await screen.findByText('11:issueFailed,12:notSent')).toBeInTheDocument();
    expect(sent).toHaveLength(1);
  });

  it('작업자가 없으면 아무것도 보내지 않는다', async () => {
    const user = userEvent.setup();
    const sent: Sent[] = [];
    renderWithProviders(<Probe workerNo={null} lots={[LOT_A]} />, {
      fetch: createStubFetch(routes(sent)),
    });

    await user.click(screen.getByRole('button', { name: 'print' }));

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('');
    });
    expect(sent).toHaveLength(0);
  });
});
