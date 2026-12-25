import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { messageRow } from './fixtures';
import { MessageDetailPane } from './message-detail-pane';
import type { MessageDetailView } from './types';

const NOW = new Date('2026-08-06T12:00:00+09:00');

const renderPane = (props: Partial<Parameters<typeof MessageDetailPane>[0]> = {}) => {
  render(
    <MessageDetailPane
      view={messageRow()}
      isLoading={false}
      loadError={null}
      now={NOW}
      {...props}
    />,
  );
};

describe('MessageDetailPane — 전송 내용 구획', () => {
  it('화면 타입에 전문이 없어 그릴 값 자체가 없다', () => {
    const view: MessageDetailView = messageRow();

    expect(Object.keys(view)).not.toContain('payload');
  });

  it('전문이 실린 객체가 들어와도 그 값을 그리지 않는다', () => {
    const marker = 'SAMPLE-PAYLOAD-MARKER';
    const leaked = { ...messageRow(), payload: { sampleField: marker } } as MessageDetailView;

    renderPane({ view: leaked });

    expect(screen.queryByText(marker)).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain(marker);
    expect(document.body.textContent).not.toContain('sampleField');
  });
});

describe('MessageDetailPane — 하루 묶음', () => {
  it('낱개 건에서 합쳐져 나가는 묶음 건을 연다', async () => {
    const onOpenMessage = vi.fn();
    renderPane({
      view: messageRow({ sendDate: '2026-12-25', dayMessageIds: [9500, 9501] }),
      onOpenMessage,
    });

    await userEvent.setup().click(screen.getByRole('button', { name: '묶음 건 2 열기' }));

    expect(onOpenMessage).toHaveBeenCalledWith(9501);
  });

  it('창고 이동 묶음 건은 수령 전표 대신 묶음에 든 전표를 조회한다', async () => {
    const paths: string[] = [];
    const stub = createStubFetch([
      {
        match: (request) => new URL(request.url).pathname.endsWith('/send-content'),
        respond: () =>
          jsonResponse({
            stateCode: 'READY',
            blockedReason: null,
            isCancellation: false,
            erpOrderNo: null,
            itemCode: null,
            itemName: null,
            goodQty: null,
            defectQty: null,
            movementTypeCode: 'T01',
            storageLocationCodes: ['SAMPLE-WH-A'],
            reportDate: '2026-12-25',
            lineCount: 0,
            lines: [],
          }),
      },
      {
        match: (request) => new URL(request.url).pathname.endsWith('/day-sources'),
        respond: () =>
          jsonResponse({
            items: [
              {
                sourceMessageId: 9601,
                documentNo: 'SAMPLE-DOC-01',
                itemCode: 'SAMPLE-ITEM-01',
                itemName: '견본 자재',
                qty: 5,
                uomCode: 'EA',
                isCancellation: true,
                occurredAt: '2026-12-25T10:00:00+09:00',
              },
            ],
          }),
      },
    ]);

    renderWithProviders(
      <MessageDetailPane
        view={messageRow({
          integrationMessageId: 9500,
          interfaceCode: 'IF-MAT-MOVE-SEND',
          targetTypeCode: 'ERP_DAY_DOCUMENT',
          sendDate: '2026-12-25',
          dayMessageIds: [],
        })}
        isLoading={false}
        loadError={null}
        now={NOW}
      />,
      {
        fetch: async (request) => {
          paths.push(new URL(request.url).pathname);
          return stub(request);
        },
      },
    );

    expect(await screen.findByText('SAMPLE-DOC-01')).toBeInTheDocument();
    await waitFor(() => {
      expect(paths).toContain('/integration/messages/9500/day-sources');
    });
    expect(paths.some((path) => path.endsWith('/move-receipts'))).toBe(false);
  });
});
