import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
} from '../../test/api-harness';
import { PlantSettingsDialog } from './plant-settings';

const PATH = '/integration/erp-plant-settings';

const PARTS = {
  plantId: 3,
  plantCode: 'PL11',
  plantName: 'Parts Plant',
  receiveEnabled: true,
  sendEnabled: true,
  heldMessageCount: 0,
};
const OA = {
  plantId: 4,
  plantCode: 'PL13',
  plantName: 'OA Plant',
  receiveEnabled: true,
  sendEnabled: false,
  heldMessageCount: 3,
};
const SETTINGS = { serverReceiveEnabled: true, serverSendEnabled: true, items: [PARTS, OA] };

interface Sent {
  body: unknown;
  key: string | null;
}

const renderDialog = (settings: unknown = SETTINGS) => {
  const sent: Sent[] = [];
  let current = settings;
  const stub = createStubFetch([
    {
      match: (request) => new URL(request.url).pathname === PATH,
      respond: async (request) => {
        if (request.method === 'PUT') {
          const body = (await request.json()) as { items: (typeof OA)[] };
          sent.push({ body, key: request.headers.get('Idempotency-Key') });
          const saved = body.items[0];
          current = {
            ...SETTINGS,
            items: [PARTS, { ...OA, ...saved, heldMessageCount: saved?.sendEnabled ? 0 : 3 }],
          };
        }
        return jsonResponse(current);
      },
    },
  ]);
  const fetch: StubFetch = (request) => stub(request);
  renderWithProviders(<PlantSettingsDialog onClose={() => undefined} />, { fetch });
  return { sent, user: userEvent.setup() };
};

const plantRow = async (code: string): Promise<HTMLElement> => {
  const table = await screen.findByRole('table', { name: '공장별 ERP 송수신 설정' });
  const row = within(table)
    .getByText(new RegExp(`^${code}`))
    .closest('tr');
  if (row === null) throw new Error(`${code} 줄이 없습니다`);
  return row;
};

describe('PlantSettingsDialog', () => {
  it('송신을 다시 켜면 기다리던 건이 바로 나간다고 확인한 뒤 그 공장만 저장한다', async () => {
    const { sent, user } = renderDialog();

    await user.click(within(await plantRow('PL13')).getByRole('switch', { name: 'PL13 송신' }));

    const confirm = await screen.findByRole('dialog', { name: 'PL13 송신 켜기' });
    expect(
      within(confirm).getByText(
        '켜면 기다리던 송신 3건이 바로 ERP 로 나갑니다. 나간 송신은 되돌릴 수 없습니다.',
      ),
    ).toBeInTheDocument();
    expect(sent).toHaveLength(0);

    await user.click(within(confirm).getByRole('button', { name: '켜기' }));

    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    expect(sent[0]?.body).toEqual({
      items: [{ plantId: 4, receiveEnabled: true, sendEnabled: true }],
    });
    expect(sent[0]?.key).not.toBeNull();
    expect(await screen.findByText('PL13 송신을 켰습니다')).toBeInTheDocument();
    expect(within(await plantRow('PL13')).getByRole('switch', { name: 'PL13 송신' })).toBeChecked();
  });

  it('확인 창에서 취소하면 저장하지 않고 설정 표로 돌아간다', async () => {
    const { sent, user } = renderDialog();

    await user.click(within(await plantRow('PL11')).getByRole('switch', { name: 'PL11 수신' }));
    const confirm = await screen.findByRole('dialog', { name: 'PL11 수신 끄기' });
    expect(within(confirm).getByText(/공통코드, 거래처, 사원은 계속 받습니다/)).toBeInTheDocument();
    await user.click(within(confirm).getByRole('button', { name: '취소' }));

    expect(within(await plantRow('PL11')).getByRole('switch', { name: 'PL11 수신' })).toBeChecked();
    expect(sent).toHaveLength(0);
  });
});
