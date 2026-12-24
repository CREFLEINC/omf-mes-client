import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { SessionProvider } from '../../patterns/session';
import type { StockScope } from '../../patterns/stock-scope';
import { renderWithProviders } from '../../test/api-harness';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import {
  PLANT_ID,
  bodiesSent,
  directRegistrationStub,
  linkRows,
  registrationRows,
  requestsSent,
} from './fixtures';
import { StockDirectRegistrationScreen } from './screen';

const t = messages.stockDirectRegistration;

type User = ReturnType<typeof userEvent.setup>;

const renderScreen = (
  options: Parameters<typeof directRegistrationStub>[0] = {},
  scope: StockScope = 'material',
): User => {
  renderWithProviders(
    <SessionProvider>
      <StockDirectRegistrationScreen scope={scope} />
    </SessionProvider>,
    {
      session: SYNTHETIC_SESSION,
      fetch: directRegistrationStub(options),
      route: '/logistics/stock-direct-registration',
    },
  );
  return userEvent.setup();
};

const rowOf = async (registrationNo: string): Promise<HTMLElement> => {
  const cell = await screen.findByText(registrationNo);
  const row = cell.closest('tr');
  if (row === null) throw new Error('줄을 찾지 못했다');
  return row;
};

const pick = async (user: User, label: string, option: RegExp | string): Promise<void> => {
  const dialog = screen.getByRole('dialog', { name: /재고 직접 등록|재상신/ });
  await user.click(within(dialog).getByLabelText(label));
  await user.click(await screen.findByRole('option', { name: option }));
};

const openCreate = async (user: User): Promise<HTMLElement> => {
  await user.click(await screen.findByRole('button', { name: t.batch.wipSingle }));
  return screen.findByRole('dialog', { name: t.dialog.createTitle });
};

describe('StockDirectRegistrationScreen', () => {
  afterEach(() => globalThis.localStorage.clear());

  it('처리 이력 — 공장으로 조회하고 상태를 반영 · 결재 대기 · 반려로 보인다', async () => {
    renderScreen();

    expect(within(await rowOf('SDR-SYN-0001')).getByText(t.status.POSTED)).toBeInTheDocument();
    expect(within(await rowOf('SDR-SYN-0001')).getByText('LOT-SYN-0001')).toBeInTheDocument();
    expect(within(await rowOf('SDR-SYN-0002')).getByText(t.status.PENDING)).toBeInTheDocument();
    expect(within(await rowOf('SDR-SYN-0003')).getByText(t.status.POSTED)).toBeInTheDocument();
    expect(within(await rowOf('SDR-SYN-0004')).getByText(t.status.REJECTED)).toBeInTheDocument();
    expect(within(await rowOf('SDR-SYN-0003')).getByText('합성 조립')).toBeInTheDocument();
    expect(
      within(await rowOf('SDR-SYN-0002')).getByText('합성 자재창고 / RM-A-01'),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: t.actions.decide })).toHaveLength(1);
    expect(
      within(await rowOf('SDR-SYN-0002')).getByRole('button', { name: t.actions.decide }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: t.actions.view })).toHaveLength(3);
    expect(screen.getAllByRole('button', { name: t.actions.resubmit })).toHaveLength(1);
    expect(
      within(await rowOf('SDR-SYN-0004')).getByRole('button', { name: t.actions.resubmit }),
    ).toBeInTheDocument();

    const list = requestsSent().find(
      (request) => new URL(request.url).pathname === '/inventory/stock-direct-registrations',
    );
    expect(new URL(list?.url ?? 'http://api.test').searchParams.get('plantId')).toBe(
      String(PLANT_ID),
    );
  });

  it('LOT 종류에 따라 칸이 바뀐다 — 자재는 창고 · 위치 · 포장, 반제품은 공장 · 투입할 공정', async () => {
    const user = renderScreen({}, 'product');
    const dialog = await openCreate(user);
    expect(within(dialog).getByRole('button', { name: t.notes.quality })).toBeInTheDocument();

    await pick(user, t.fields.lotType, t.lotTypes.MATERIAL);
    expect(within(dialog).getByLabelText(t.fields.warehouse)).toBeInTheDocument();
    expect(within(dialog).getByLabelText(t.fields.location)).toBeInTheDocument();
    expect(within(dialog).getByLabelText(t.fields.packageUom)).toBeInTheDocument();
    expect(within(dialog).getByLabelText(t.fields.manufacturedOn)).toBeInTheDocument();
    expect(within(dialog).queryByLabelText(t.fields.targetOperation)).toBeNull();

    await pick(user, t.fields.lotType, t.lotTypes.WIP);
    expect(within(dialog).queryByLabelText(t.fields.warehouse)).toBeNull();
    expect(within(dialog).queryByLabelText(t.fields.packageUom)).toBeNull();
    expect(within(dialog).getByLabelText(t.fields.plant)).toHaveValue('합성 공장');
    expect(within(dialog).getByLabelText(t.fields.producedOn)).toBeInTheDocument();

    await pick(user, t.fields.item, /FG-SYN-01/);
    await waitFor(() => {
      expect(within(dialog).getByLabelText(t.fields.targetOperation)).toHaveTextContent(
        '합성 조립',
      );
    });
    await user.click(within(dialog).getByLabelText(t.fields.targetOperation));
    expect(screen.queryByRole('option', { name: '합성 마킹' })).toBeNull();
    expect(screen.queryByRole('option', { name: '합성 세척' })).toBeNull();
    await user.keyboard('{Escape}');
    const itemQuery = requestsSent().find(
      (request) =>
        new URL(request.url).pathname === '/mdm/items' &&
        new URL(request.url).searchParams.has('itemTypeCode'),
    );
    expect(
      new URL(itemQuery?.url ?? 'http://api.test').searchParams.getAll('itemTypeCode'),
    ).toEqual(expect.arrayContaining([expect.stringContaining('FINISHED')]));
  });

  it.each([
    ['material', 'RAW_MATERIAL,SUBSIDIARY_MATERIAL,SEMI_FINISHED'],
    ['product', 'FINISHED,MERCHANDISE'],
  ] as const)('%s 탭 — 처리 이력은 그 메뉴 품목 유형만 조회한다', async (scope, types) => {
    renderScreen({}, scope);
    await rowOf('SDR-SYN-0001');
    const listRequest = requestsSent().find(
      (request) => new URL(request.url).pathname === '/inventory/stock-direct-registrations',
    );
    expect(new URL(listRequest?.url ?? 'http://api.test').searchParams.get('itemTypeCode')).toBe(
      types,
    );
  });

  it('필수 칸이 비어 있으면 [등록 · 결재 상신]이 꺼져 있고 요청을 보내지 않는다', async () => {
    const user = renderScreen();
    const dialog = await openCreate(user);

    expect(within(dialog).getByRole('button', { name: t.actions.submit })).toBeDisabled();
    await pick(user, t.fields.lotType, t.lotTypes.MATERIAL);
    expect(within(dialog).getByRole('button', { name: t.actions.submit })).toBeDisabled();
    expect(requestsSent().some((request) => request.method === 'POST')).toBe(false);
  });

  it('자재 등록 — 품목 기본값 · 창고 기본 위치를 채우고 멱등 키와 함께 한 번 POST 한다', async () => {
    const user = renderScreen();
    const dialog = await openCreate(user);

    await pick(user, t.fields.lotType, t.lotTypes.MATERIAL);
    await pick(user, t.fields.item, /RM-SYN-01/);
    await waitFor(() => {
      expect(within(dialog).getByLabelText(t.fields.quantity)).toHaveValue('1000');
    });
    expect(within(dialog).getByLabelText(t.fields.packageCount)).toHaveValue('10');
    expect(within(dialog).getByLabelText(t.fields.qtyPerPackage)).toHaveValue('100');
    await pick(user, t.fields.warehouse, /WH-RM/);
    await waitFor(() => {
      expect(within(dialog).getByLabelText(t.fields.location)).toHaveTextContent(/적치 대기/);
    });
    await user.clear(within(dialog).getByLabelText(t.fields.quantity));
    await user.type(within(dialog).getByLabelText(t.fields.quantity), '500');
    expect(within(dialog).getByLabelText(t.fields.qtyPerPackage)).toHaveValue('50');
    await pick(user, t.fields.reason, '기초재고 이관');

    await user.click(within(dialog).getByRole('button', { name: t.actions.submit }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: t.dialog.createTitle })).toBeNull();
    });
    const posts = requestsSent().filter((request) => request.method === 'POST');
    expect(posts).toHaveLength(1);
    expect(posts[0]?.headers.get('Idempotency-Key')).toMatch(/[0-9a-f-]{36}/);
    expect(posts[0]?.headers.has('If-Match')).toBe(false);
    const [body] = await bodiesSent('POST', '/inventory/stock-direct-registrations');
    expect(body).toMatchObject({
      lotTypeCode: 'MATERIAL',
      itemId: 9101,
      quantity: 500,
      warehouseId: 501,
      locationId: 601,
      packageUomId: 7102,
      packageCount: 10,
      qtyPerPackage: 50,
      reasonCode: 'OPENING_STOCK',
    });
    expect(body).toHaveProperty('manufacturedOn');
    expect(body).not.toHaveProperty('targetRoutingOperationId');
  });

  it('반려 줄 — 저장된 값으로 열고, 상세의 ETag 를 If-Match 에 실어 PUT 한다', async () => {
    const user = renderScreen();
    await user.click(
      within(await rowOf('SDR-SYN-0004')).getByRole('button', { name: t.actions.resubmit }),
    );
    const dialog = await screen.findByRole('dialog', { name: t.dialog.editTitle });
    await waitFor(() => {
      expect(within(dialog).getByLabelText(t.fields.location)).toHaveTextContent(/RM-A-01/);
    });
    expect(within(dialog).getByLabelText(t.fields.quantity)).toHaveValue('40');

    await user.clear(within(dialog).getByLabelText(t.fields.quantity));
    await user.type(within(dialog).getByLabelText(t.fields.quantity), '45');
    await user.click(within(dialog).getByRole('button', { name: t.actions.submit }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: t.dialog.editTitle })).toBeNull();
    });
    const puts = requestsSent().filter((request) => request.method === 'PUT');
    expect(puts).toHaveLength(1);
    expect(new URL(puts[0]?.url ?? 'http://api.test').pathname).toBe(
      '/inventory/stock-direct-registrations/4',
    );
    expect(puts[0]?.headers.get('If-Match')).toBe('"7"');
    expect(puts[0]?.headers.get('Idempotency-Key')).toMatch(/[0-9a-f-]{36}/);
    const [body] = await bodiesSent('PUT', '/inventory/stock-direct-registrations/4');
    expect(body).toMatchObject({
      lotTypeCode: 'MATERIAL',
      itemId: 9101,
      quantity: 45,
      warehouseId: 501,
      locationId: 602,
      manufacturedOn: '2026-11-30',
      reasonCode: 'MISSING_ENTRY',
      remarks: '반려 사유 반영 전',
    });
  });

  it('결재 — 지금 차례 결재자가 팝업에서 승인하면 결재 요청의 ETag 로 승인한다(반영은 서버가 같이)', async () => {
    const user = renderScreen();
    await user.click(
      within(await rowOf('SDR-SYN-0002')).getByRole('button', { name: t.actions.decide }),
    );
    const popup = await screen.findByRole('dialog', { name: t.detail.decideTitle });
    expect(within(popup).getByText('SDR-SYN-0002')).toBeInTheDocument();
    expect(within(popup).getByText(t.decision.approveNote)).toBeInTheDocument();

    await user.click(within(popup).getByRole('button', { name: t.decision.approve }));

    expect(await screen.findByText(t.toast.approved)).toBeInTheDocument();
    const posts = requestsSent().filter((request) => request.method === 'POST');
    expect(posts).toHaveLength(1);
    expect(new URL(posts[0]?.url ?? 'http://api.test').pathname).toBe(
      '/app/approval-requests/802:approve',
    );
    expect(posts[0]?.headers.get('If-Match')).toBe('"3"');
    expect(posts[0]?.headers.get('Idempotency-Key')).toMatch(/[0-9a-f-]{36}/);
  });

  it('결재 — [반려]는 의견을 적어야 켜지고, 의견을 실어 반려한다', async () => {
    const user = renderScreen();
    await user.click(
      within(await rowOf('SDR-SYN-0002')).getByRole('button', { name: t.actions.decide }),
    );
    const popup = await screen.findByRole('dialog', { name: t.detail.decideTitle });
    expect(within(popup).getByRole('button', { name: t.decision.reject })).toBeDisabled();
    await user.type(within(popup).getByLabelText(t.decision.commentLabel), '   ');
    expect(within(popup).getByRole('button', { name: t.decision.reject })).toBeDisabled();
    await user.clear(within(popup).getByLabelText(t.decision.commentLabel));
    expect(requestsSent().filter((request) => request.method === 'POST')).toHaveLength(0);

    await user.type(within(popup).getByLabelText(t.decision.commentLabel), '수량 근거 없음');
    await user.click(within(popup).getByRole('button', { name: t.decision.reject }));

    expect(await screen.findByText(t.toast.rejected)).toBeInTheDocument();
    expect(await bodiesSent('POST', '/app/approval-requests/802:reject')).toEqual([
      { comment: '수량 근거 없음' },
    ]);
  });

  describe('반영 뒤 연결(omf-all-around#383)', () => {
    const rows = [...registrationRows, ...linkRows];

    it('[발주 연결] — ERP 발주 라인만 고르게 하고, 상세의 ETag 를 If-Match 에 실어 고른 라인을 보낸다', async () => {
      const user = renderScreen({ rows });
      await user.click(
        within(await rowOf('SDR-SYN-0001')).getByRole('button', {
          name: t.actions.linkPurchaseOrder,
        }),
      );
      const dialog = await screen.findByRole('dialog', { name: t.link.purchaseOrderTitle });
      expect(within(dialog).getByText('SDR-SYN-0001')).toBeInTheDocument();
      expect(within(dialog).getByText(t.link.purchaseOrderNote)).toBeInTheDocument();
      expect(within(dialog).getByRole('button', { name: t.actions.link })).toBeDisabled();

      const field = within(dialog).getByLabelText(t.link.purchaseOrderField);
      await waitFor(() => expect(field).toBeEnabled());
      await user.click(field);
      const options = await screen.findAllByRole('option');
      expect(options).toHaveLength(2);
      expect(
        screen.getByRole('option', {
          name: t.link.purchaseOrderOption('EPO-SYN-0001', '6', '50', 'EA'),
        }),
      ).toBeInTheDocument();
      await user.click(
        screen.getByRole('option', {
          name: t.link.purchaseOrderOption('EPO-SYN-0001', '1', '300', 'EA'),
        }),
      );
      await user.click(within(dialog).getByRole('button', { name: t.actions.link }));

      expect(await screen.findByText(t.toast.linkedPurchaseOrder)).toBeInTheDocument();
      expect(screen.queryByRole('dialog', { name: t.link.purchaseOrderTitle })).toBeNull();
      const path = '/inventory/stock-direct-registrations/1:link-purchase-order';
      const posts = requestsSent().filter((request) => new URL(request.url).pathname === path);
      expect(posts).toHaveLength(1);
      expect(posts[0]?.headers.get('If-Match')).toBe('"7"');
      expect(posts[0]?.headers.get('Idempotency-Key')).toMatch(/[0-9a-f-]{36}/);
      expect(await bodiesSent('POST', path)).toEqual([{ purchaseOrderLineId: 9301 }]);
      const lineQuery = requestsSent().find(
        (request) => new URL(request.url).pathname === '/logistics/purchase-order-lines',
      );
      const params = new URL(lineQuery?.url ?? 'http://api.test').searchParams;
      expect(params.get('itemId')).toBe('9101');
      expect(params.get('plantId')).toBe(String(PLANT_ID));
      expect(params.get('openOnly')).toBe('true');
    });

    it('[작업지시 연결] — 정보 창에서 열고, 공정번호가 있고 취소되지 않은 ERP W/O 만 골라 보낸다', async () => {
      const user = renderScreen({ rows });
      await user.click(
        within(await rowOf('SDR-SYN-0005')).getByRole('button', { name: t.actions.view }),
      );
      const detail = await screen.findByRole('dialog', { name: t.detail.title });
      await user.click(within(detail).getByRole('button', { name: t.actions.linkProductionOrder }));
      const dialog = await screen.findByRole('dialog', { name: t.link.productionOrderTitle });
      expect(within(dialog).getByText(t.link.productionOrderNote)).toBeInTheDocument();

      const field = within(dialog).getByLabelText(t.link.productionOrderField);
      await waitFor(() => expect(field).toBeEnabled());
      await user.click(field);
      const options = await screen.findAllByRole('option');
      expect(options).toHaveLength(1);
      await user.click(
        screen.getByRole('option', {
          name: t.link.productionOrderOption('EWO-SYN-9401', '120 EA', '2026-12-03'),
        }),
      );
      await user.click(within(dialog).getByRole('button', { name: t.actions.link }));

      expect(await screen.findByText(t.toast.linkedProductionOrder)).toBeInTheDocument();
      const path = '/inventory/stock-direct-registrations/5:link-production-order';
      expect(await bodiesSent('POST', path)).toEqual([{ productionOrderId: 9401 }]);
      const post = requestsSent().find((request) => new URL(request.url).pathname === path);
      expect(post?.headers.get('If-Match')).toBe('"7"');
    });
  });
});
