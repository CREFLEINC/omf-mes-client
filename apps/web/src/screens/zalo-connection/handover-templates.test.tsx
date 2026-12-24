import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { HANDOVER_ALERT_ORDER } from '../../patterns/handover-alert-types';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { ZaloConnectionScreen } from './screen';
import type { Connection } from './types';

type HandoverTemplate = components['schemas']['ZaloConnection']['handoverTemplates'][number];

const t = messages.zaloConnection;

const CODES = [
  'WORK_SESSION_STARTED',
  'WORK_SESSION_STOPPED',
  'WORK_SESSION_ENDED',
  'WORK_ORDER_CLOSED',
  'EQUIPMENT_BREAKDOWN_OCCURRED',
  'APPROVAL_ACTION_REQUIRED',
];
const NAMES = ['생산 실행', '생산 중단', '작업 종료', '생산 마감', '설비 고장 발생', '승인 요청'];
const HANDOVER_NAMES: Record<string, string> = {
  IQC_INSPECTION_REQUESTED: 'IQC 수입검사',
  IQC_INSPECTION_REJECTED: '검사 불합격(IQC)',
  PUTAWAY_REQUESTED: '적치',
  MATERIAL_PICKING_REQUESTED: '자재 출고 피킹',
  STOCK_TRANSFER_ARRIVAL_PENDING: '창고 이동 도착',
  WORK_ORDER_RELEASED: '작업 시작',
  EMERGENCY_WORK_ORDER_RELEASED: '긴급 W/O',
  REWORK_WORK_ORDER_CREATED: '재작업 실적',
  OQC_INSPECTION_REQUESTED: 'OQC 출하검사',
  SHIPMENT_PICKING_REQUESTED: '제품 출하 피킹',
};

const connection = (handoverTemplates?: HandoverTemplate[]): Connection =>
  ({
    appId: '1234567890',
    secretKeySet: true,
    refreshTokenSet: true,
    status: 'ACTIVE',
    accessTokenExpiresAt: null,
    lastRefreshedAt: null,
    lastErrorCode: null,
    lastErrorMessage: null,
    paramMaxLength: 100,
    templates: CODES.map((eventCode, index) => ({
      eventCode,
      templateId: index === 0 ? 'TPL01' : null,
    })),
    deliveryEnabled: true,
    ...(handoverTemplates === undefined ? {} : { handoverTemplates }),
  }) as Connection;

const setup = (data: Connection) => {
  const writes: Request[] = [];
  renderWithProviders(<ZaloConnectionScreen />, {
    fetch: createStubFetch([
      {
        match: (request) => new URL(request.url).pathname === '/app/notification-events',
        respond: () =>
          jsonResponse({
            items: CODES.map((eventCode, index) => ({ eventCode, eventName: NAMES[index] })),
          }),
      },
      {
        match: (request) => new URL(request.url).pathname === '/app/handover-alert-types',
        respond: () =>
          jsonResponse({
            items: [...HANDOVER_ALERT_ORDER].reverse().map((alertTypeCode) => ({
              alertTypeCode,
              name: HANDOVER_NAMES[alertTypeCode],
              nameVi: alertTypeCode,
              targetTypeCode: 'WORK_ORDER',
            })),
          }),
      },
      {
        match: (request) =>
          request.method === 'GET' && new URL(request.url).pathname === '/app/zalo-connection',
        respond: () => jsonResponse(data, { headers: { ETag: '"5"' } }),
      },
      {
        match: (request) =>
          request.method === 'PUT' && new URL(request.url).pathname === '/app/zalo-connection',
        respond: (request) => {
          writes.push(request.clone());
          return jsonResponse(data, { headers: { ETag: '"6"' } });
        },
      },
    ]),
    route: '/notification/zalo-connection',
    dataRouter: true,
  });
  return { writes };
};

const openTemplate = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
  const search = await screen.findByRole('searchbox', { name: t.workspace.search });
  await user.clear(search);
  await user.type(search, name);
  await user.click(screen.getByRole('button', { name: t.workspace.apply }));
  await user.click(await screen.findByRole('button', { name: `${name} ${t.actions.change}` }));
  return screen.findByRole('textbox', { name: t.fields.templateIdFor(name) });
};

describe('ZaloConnectionScreen — 인계 작업 템플릿(피처 002)', () => {
  it('FR-022 저장하면 기존 templates 6종과 handoverTemplates 10종을 함께 싣는다', async () => {
    const user = userEvent.setup();
    const { writes } = setup(connection([]));

    const putaway = await openTemplate(user, '적치');
    await user.type(putaway, 'H0001');
    await user.click(screen.getByRole('button', { name: `적치 ${t.actions.save}` }));

    await waitFor(() => expect(writes).toHaveLength(1));
    const body = (await (writes[0] as Request).json()) as {
      templates: { eventCode: string; templateId: string | null }[];
      handoverTemplates: HandoverTemplate[];
    };
    expect(body.templates).toHaveLength(6);
    expect(body.templates[0]).toEqual({ eventCode: 'WORK_SESSION_STARTED', templateId: 'TPL01' });
    expect(body.handoverTemplates).toHaveLength(10);
    expect(body.handoverTemplates).toContainEqual({
      alertTypeCode: 'PUTAWAY_REQUESTED',
      templateId: 'H0001',
    });
    expect(body.handoverTemplates).toContainEqual({
      alertTypeCode: 'IQC_INSPECTION_REQUESTED',
      templateId: null,
    });
  });

  it('인계 템플릿 ID 형식이 틀리면 그 칸에 오류를 보이고 보내지 않는다', async () => {
    const user = userEvent.setup();
    const { writes } = setup(connection([]));

    await user.type(await openTemplate(user, '적치'), 'H-1');
    await user.click(screen.getByRole('button', { name: `적치 ${t.actions.save}` }));

    expect(await screen.findByText(t.errors.templateId)).toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });
});
