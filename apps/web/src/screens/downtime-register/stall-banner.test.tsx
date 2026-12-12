import { messages } from '@omf-mes/i18n';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { PopIdentityProvider, type PopIdentity } from '../../patterns/pop-identity';
import { createStubFetch, renderWithProviders } from '../../test/api-harness';
import { EQUIPMENT_ID, PROCESS_ID, TERMINAL_ID, WORKER_NO } from './fixtures';

const retryNow = vi.fn();

vi.mock('./outbox', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./outbox')>()),
  useOutbox: () => ({
    pendingCount: 1,
    pendingCreates: [],
    isOnline: true,
    enqueueCreate: vi.fn(),
    enqueueClose: vi.fn(),
    accepted: [],
    rejections: [],
    clearRejections: vi.fn(),
    isStalled: true,
    retryNow,
  }),
}));

const IDENTIFIED: PopIdentity = {
  terminalId: TERMINAL_ID,
  processes: [{ processId: PROCESS_ID }],
  equipment: null,
  workerNo: WORKER_NO,
};

describe('DowntimeRegisterScreen — 멈춤 배선', () => {
  it('큐가 멈추면 그 사실을 화면이 말하고, 눌러 깨울 수 있다', async () => {
    const user = userEvent.setup();
    const { DowntimeRegisterScreen } = await import('./screen');

    renderWithProviders(
      <PopIdentityProvider value={IDENTIFIED}>
        <DowntimeRegisterScreen />
      </PopIdentityProvider>,
      { fetch: createStubFetch([]), route: `/pop/downtime?equipmentId=${String(EQUIPMENT_ID)}` },
    );

    expect(await screen.findByText(messages.common.connection.stalledTitle)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.connection.stalledRetry }));

    expect(retryNow).toHaveBeenCalledTimes(1);
  });
});
