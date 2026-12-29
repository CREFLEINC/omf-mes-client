import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { SessionProvider } from '../../patterns/session';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { todayIn } from '../plant-working-days/working-days';
import { AutoCloseSettingScreen } from './screen';

type OperationPolicy = components['schemas']['OperationPolicy'];

const t = messages.autoCloseSetting;
const PLANT = {
  plantId: 8401,
  plantCode: 'G1',
  plantName: '합성 1공장',
  businessUnitId: 8301,
  legalEntityId: 8201,
  timezoneCode: 'SYN-TZ',
  isActive: true,
};
const TODAY = todayIn('SYN-TZ');

const setup = (
  policies: OperationPolicy[] = [],
  manualClose: () => Response = () => page([], 3),
) => {
  const writes: { method: string; body: unknown }[] = [];
  const pathOf = (request: Request) => new URL(request.url).pathname;
  renderWithProviders(
    <SessionProvider>
      <AutoCloseSettingScreen />
    </SessionProvider>,
    {
      fetch: createStubFetch([
        { match: (request) => pathOf(request) === '/mdm/plants', respond: () => page([PLANT], 1) },
        {
          match: (request) => pathOf(request) === '/logistics/inbound-lots',
          respond: (request) => {
            expect(new URL(request.url).searchParams.get('autoFinalizeStateCode')).toBe('OFF');
            return manualClose();
          },
        },
        {
          match: (request) => request.method !== 'GET',
          respond: async (request) => {
            const body = JSON.parse(await request.clone().text()) as OperationPolicy;
            writes.push({ method: request.method, body });
            return jsonResponse({ ...body, operationPolicyId: 9001 }, { status: 201 });
          },
        },
        {
          match: (request) => pathOf(request) === '/app/operation-policies',
          respond: (request) => {
            const code = new URL(request.url).searchParams.get('policyCode');
            const items = policies.filter((policy) => policy.policyCode === code);
            return page(items, items.length);
          },
        },
        {
          match: (request) => pathOf(request).startsWith('/app/operation-policies/'),
          respond: () => jsonResponse(policies[0], { headers: { ETag: '"7"' } }),
        },
      ]),
      route: '/system/auto-close-setting',
      dataRouter: true,
      session: {
        ...SYNTHETIC_SESSION,
        scopes: [{ businessUnitId: 8301 }],
        permissions: ['W-CO-16'],
      },
    },
  );
  return { user: userEvent.setup(), writes };
};

const page = (items: unknown[], total: number) =>
  jsonResponse({ items, page: { page: 1, size: 200, total } });

const group = async (column: string) =>
  within(await screen.findByRole('radiogroup', { name: t.groupLabel(PLANT.plantName, column) }));

describe('자동 마감 설정', () => {
  it('저장된 설정이 없으면 입고는 사용 안 함, W/O 는 사용으로 보인다', async () => {
    setup();
    expect(
      (await group(t.columns.inbound)).getByRole('radio', { name: t.options.off }),
    ).toBeChecked();
    expect(
      (await group(t.columns.workOrder)).getByRole('radio', { name: t.options.on }),
    ).toBeChecked();
    expect(await screen.findByRole('link', { name: t.values.count(3) })).toHaveAttribute(
      'href',
      '/logistics/inbound-work-record?view=ready',
    );
  });

  it('바꾼 설정만 저장한다', async () => {
    const { user, writes } = setup();
    await user.click((await group(t.columns.inbound)).getByRole('radio', { name: t.options.on }));
    await user.click(screen.getByRole('button', { name: t.actions.save }));
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]).toEqual({
      method: 'POST',
      body: {
        policyCode: 'INBOUND_LOT_AUTO_FINALIZE_DAYS',
        plantId: 8401,
        valueNumeric: 1,
        effectiveFrom: TODAY,
      },
    });
    expect(await screen.findByText(t.state.saved)).toBeInTheDocument();
  });

  it('이미 적용 중인 입고 시작일은 고칠 수 없다', async () => {
    setup([
      {
        operationPolicyId: 5,
        updatedAt: '2026-01-01T09:00:00+07:00',
        policyCode: 'INBOUND_LOT_AUTO_FINALIZE_DAYS',
        plantId: 8401,
        valueNumeric: 1,
        effectiveFrom: '2026-01-05',
      },
    ]);
    expect((await screen.findAllByText('2026-01-05')).length).toBeGreaterThan(0);
    expect(
      screen.queryByLabelText(t.groupLabel(PLANT.plantName, t.columns.inboundStart)),
    ).not.toBeInTheDocument();
  });

  it('직접 마감할 건수를 읽지 못해도 설정은 쓸 수 있다', async () => {
    setup([], () => jsonResponse({ message: '권한 없음' }, { status: 403 }));
    expect(
      (await group(t.columns.inbound)).getByRole('radio', { name: t.options.on }),
    ).toBeEnabled();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});
