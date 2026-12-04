import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { ErpSendState } from './send-chips';

const item = (pendingMessageCount: number, failedMessageCount: number) => ({
  outboundItemCode: 'GOODS_RECEIPT',
  outboundItemName: '입고 (G/R)',
  enabled: true,
  locked: false,
  interfaceCode: 'IF-GR-SEND',
  pendingMessageCount,
  failedMessageCount,
});

const renderState = (settings: { sendEnabled?: boolean; items: ReturnType<typeof item>[] }) =>
  renderWithProviders(
    <>
      <div id="hub-actions" data-testid="hub-actions" />
      <ErpSendState />
    </>,
    {
      fetch: createStubFetch([
        {
          match: (request) =>
            new URL(request.url).pathname === '/integration/outbound-item-settings',
          respond: () => jsonResponse(settings),
        },
      ]),
      session: { ...SYNTHETIC_SESSION, permissions: ['W-06-10', 'W-06-12'] },
    },
  );

describe('ErpSendState — 탭 줄 오른쪽 송신 켜짐 · 꺼짐', () => {
  it('켜짐 · 꺼짐만 세우고 대기 · 실패 건수 칩은 세우지 않는다(사용자 지시 2026-12-04)', async () => {
    renderState({ sendEnabled: true, items: [item(2, 1)] });

    const hub = screen.getByTestId('hub-actions');
    expect(await within(hub).findByText('송신 ON')).toBeInTheDocument();
    expect(within(hub).queryByRole('group')).toBeNull();
    expect(within(hub).queryByRole('link')).toBeNull();
    expect(hub).not.toHaveTextContent(/대기|실패/);
  });

  it('켜짐을 모르면(옛 서버) 빈 자리도 두지 않는다', async () => {
    renderState({ items: [item(2, 1)] });

    const hub = screen.getByTestId('hub-actions');
    /* 설정 응답이 올 때까지 기다린 뒤에도 비어 있다. */
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(hub).toBeEmptyDOMElement();
  });
});
