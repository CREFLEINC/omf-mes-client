import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { renderWithProviders } from '../../test/api-harness';
import { expeditedStub, requestsSent, type ExpeditedStubOptions } from './fixtures';
import { ExpeditedShipmentScreen } from './screen';
import { SessionProvider } from '../../patterns/session';

const t = messages.expeditedShipment;
const TODAY = new Date(2026, 8, 1);

const renderScreen = (options: ExpeditedStubOptions = {}) => {
  renderWithProviders(
    <SessionProvider>
      <ExpeditedShipmentScreen today={TODAY} />
    </SessionProvider>,
    {
      session: null,
      fetch: expeditedStub(options),
      route: '/shipment/expedited-shipment',
    },
  );

  return { user: userEvent.setup() };
};

const pickOption = async (
  user: ReturnType<typeof userEvent.setup>,
  label: string,
  name: RegExp,
) => {
  await user.click(await screen.findByLabelText(label));
  await user.click(await screen.findByRole('option', { name }));
};

const fillAll = async (user: ReturnType<typeof userEvent.setup>) => {
  await pickOption(user, t.lot.label, /SYNTH-LOT-0311/);
  await pickOption(user, t.target.label, /SYNTH-SR-0470/);
  await user.type(await screen.findByLabelText(t.target.fields.qty), '300');
  await user.type(screen.getByLabelText(t.reason.label), '고객 라인 정지');
};

const confirmInDialog = async (user: ReturnType<typeof userEvent.setup>) => {
  const dialog = await screen.findByRole('dialog');
  await user.click(within(dialog).getByRole('button', { name: t.confirm.confirm }));
};

const postedBody = async (): Promise<Record<string, unknown> | null> => {
  const post = requestsSent().find(
    (request) => request.method === 'POST' && request.url.includes('/logistics/shipments'),
  );
  return post === undefined ? null : ((await post.json()) as Record<string, unknown>);
};

describe('ExpeditedShipmentScreen', () => {
  it('⭐ 다 채우면 `expedited`와 사유를 실어 보낸다 — 이 화면의 전부다', async () => {
    const { user } = renderScreen();
    await fillAll(user);

    await user.click(screen.getByRole('button', { name: t.submit }));
    await confirmInDialog(user);

    await waitFor(async () => {
      const body = await postedBody();
      expect(body).not.toBeNull();
      expect(body?.expedited).toBe(true);
      expect(body?.expediteReason).toBe('고객 라인 정지');
    });
  });

  it('LOT 배분을 라인 하나에 실어 보낸다', async () => {
    const { user } = renderScreen();
    await fillAll(user);

    await user.click(screen.getByRole('button', { name: t.submit }));
    await confirmInDialog(user);

    await waitFor(async () => {
      const body = await postedBody();
      expect(body?.lines).toEqual([
        {
          shipmentRequestLineId: 4001,
          shippedQty: 300,
          uomId: 7001,
          allocations: [{ lotId: 9001, allocatedQty: 300, uomId: 7001 }],
        },
      ]);
    });
  });

  it('⭐ 같은 확정을 다시 보내면 멱등 키가 같다 — 전표가 두 벌 생기지 않는다', async () => {
    const { user } = renderScreen({ createResponse: () => new Response('', { status: 500 }) });
    await fillAll(user);

    await user.click(screen.getByRole('button', { name: t.submit }));
    const dialog = await screen.findByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: t.confirm.confirm });
    await user.click(confirm);
    await waitFor(() => {
      expect(requestsSent().filter((request) => request.method === 'POST').length).toBeGreaterThan(
        0,
      );
    });
    await user.click(confirm);

    await waitFor(() => {
      const posts = requestsSent().filter((request) => request.method === 'POST');
      expect(posts.length).toBe(2);
      expect(posts[0]?.headers.get('Idempotency-Key')).toBe(
        posts[1]?.headers.get('Idempotency-Key'),
      );
    });
  });
});
