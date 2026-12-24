import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { renderWithProviders } from '../../test/api-harness';
import { requestedPaths, requestsSent, returnStub, type ReturnStubOptions } from './fixtures';
import { ReturnReceiptScreen } from './screen';

const t = messages.returnReceipt;

type User = ReturnType<typeof userEvent.setup>;

const renderScreen = (options: ReturnStubOptions & { route?: string } = {}): { user: User } => {
  renderWithProviders(<ReturnReceiptScreen />, {
    fetch: returnStub(options),
    route: options.route ?? '/shipment/return-receipts',
  });

  return { user: userEvent.setup() };
};

const receiptPane = () => within(screen.getByRole('region', { name: t.panes.receipt }));
const linesTable = () => within(screen.getByRole('table', { name: t.panes.lines }));
const qtyOf = (lineNo: number): HTMLElement => screen.getByLabelText(t.lines.qtyLabel(lineNo));
const checkLine = () => within(receiptPane().getByRole('status', { name: t.check.label }));
const submitButton = (): HTMLElement =>
  receiptPane().getByRole('button', { name: t.actions.submit });

const selectShipment = async (user: User, shipmentNo = 'SH-TEST-0455'): Promise<void> => {
  await user.click(await screen.findByRole('button', { name: t.actions.selectRow(shipmentNo) }));
  await screen.findByRole('table', { name: t.panes.lines });
};

const choose = async (user: User, label: string, option: RegExp | string): Promise<void> => {
  await user.click(receiptPane().getByLabelText(new RegExp(`^${label}`)));
  await user.click(await screen.findByRole('option', { name: option }));
};

const chooseLocation = (user: User): Promise<void> => choose(user, t.fields.location, /R-01-02/);
const chooseReason = (user: User): Promise<void> => choose(user, t.fields.reason, '고객반품');

const postedReceipt = (): Request | undefined =>
  requestsSent().find(
    (request) =>
      request.method === 'POST' && new URL(request.url).pathname === '/logistics/goods-receipts',
  );

describe('ReturnReceiptScreen — 원 출하 찾기', () => {
  it('검색어를 넣고 조회하면 q 로 실린다', async () => {
    const { user } = renderScreen();
    await screen.findByRole('button', { name: t.actions.selectRow('SH-TEST-0455') });

    await user.type(screen.getByLabelText(t.fields.keyword), 'SH-TEST-0448');
    await user.click(screen.getByRole('button', { name: t.actions.search }));

    await waitFor(() => {
      expect(requestedPaths().some((path) => path.includes('q=SH-TEST-0448'))).toBe(true);
    });
    expect(
      await screen.findByRole('button', { name: t.actions.selectRow('SH-TEST-0448') }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: t.actions.selectRow('SH-TEST-0455') }),
    ).not.toBeInTheDocument();
  });
});

describe('ReturnReceiptScreen — 원 출하가 있는 반품', () => {
  it('입력이 있으면 확인 팝업을 거친다 — [취소]는 그대로, [해제]는 푼다', async () => {
    const { user } = renderScreen();
    await selectShipment(user);
    await user.type(qtyOf(1), '5');

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('SH-TEST-0455') }));
    const dialog = await screen.findByRole('dialog', {
      name: messages.common.deselectConfirm.title,
    });
    expect(within(dialog).getByText(messages.common.deselectConfirm.body)).toBeInTheDocument();

    await user.click(
      within(dialog).getByRole('button', { name: messages.common.deselectConfirm.cancel }),
    );
    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: messages.common.deselectConfirm.title }),
      ).toBeNull();
    });
    expect(qtyOf(1)).toHaveValue('5');

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('SH-TEST-0455') }));
    const again = await screen.findByRole('dialog', {
      name: messages.common.deselectConfirm.title,
    });
    await user.click(
      within(again).getByRole('button', { name: messages.common.deselectConfirm.confirm }),
    );

    expect(await receiptPane().findByText(t.target.noneTitle)).toBeInTheDocument();
  });

  it('⭐ 등록은 확인 창을 거쳐 원천 문서·배분 번호·보류를 싣고 멱등 키와 함께 나간다', async () => {
    const { user } = renderScreen();
    await selectShipment(user);

    await user.type(qtyOf(1), '120');
    await chooseLocation(user);
    await chooseReason(user);
    await user.type(receiptPane().getByLabelText(t.fields.remarks), '상단 긁힘');

    expect(checkLine().getByText(t.check.ready(1))).toBeInTheDocument();
    expect(checkLine().getByText('120 EA')).toBeInTheDocument();
    expect(checkLine().getByText('SYN-WH-3 › R-01-02')).toBeInTheDocument();
    expect(checkLine().getByText(t.check.hold)).toBeInTheDocument();

    await user.click(submitButton());
    const dialog = within(await screen.findByRole('dialog', { name: t.confirm.title }));
    expect(postedReceipt()).toBeUndefined();
    expect(dialog.getByText('SH-TEST-0455')).toBeInTheDocument();
    expect(dialog.getByText(t.outcome.lines(1))).toBeInTheDocument();
    expect(dialog.getByText('120 EA')).toBeInTheDocument();
    expect(dialog.getByText('SYN-WH-3 › R-01-02')).toBeInTheDocument();
    expect(dialog.getByText('고객반품')).toBeInTheDocument();
    expect(dialog.getByText(t.confirm.holdNote)).toBeInTheDocument();
    expect(dialog.getByText(t.confirm.irreversible)).toBeInTheDocument();

    await user.click(dialog.getByRole('button', { name: t.confirm.submit }));

    const done = within(await screen.findByRole('status', { name: t.check.done }));
    expect(done.getByText(/RT-TEST-0099/)).toBeInTheDocument();
    expect(done.getByRole('link', { name: new RegExp(t.actions.openDisposition) })).toHaveAttribute(
      'href',
      '/shipment/disposition-requests?lot=8301',
    );
    const registered = within(screen.getByRole('table', { name: t.panes.registered }));
    expect(registered.getByText('LOT-TEST-0311')).toBeInTheDocument();
    expect(registered.queryByText('LOT-TEST-0305')).toBeNull();

    const post = postedReceipt();
    expect(post?.headers.get('Idempotency-Key')).toMatch(/[0-9a-f-]{36}/);
    const body = (await post?.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      receiptTypeCode: 'RETURN',
      plantId: 11,
      warehouseId: 1003,
      sourceDocumentTypeCode: 'SHIPMENT',
      sourceDocumentId: 9901,
      reasonCode: 'CUSTOMER_RETURN',
      remarks: '상단 긁힘',
      lines: [
        {
          itemId: 2003,
          lotId: 8301,
          receiptQty: 120,
          uomId: 7001,
          qualityStatusCode: 'INSPECTION_PENDING',
          inventoryStatusCode: 'ON_HOLD',
          destinationLocationId: 3102,
          originalShipmentLotAllocationId: 9921,
        },
      ],
    });
    expect(body.businessDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(body.receiptDatetime).toMatch(/[+-]\d{2}:\d{2}$/);
  });
});

describe('ReturnReceiptScreen — 원 출하 없이 등록', () => {
  it('LOT 번호로 줄을 더하고 원천 문서 없이 등록한다', async () => {
    const { user } = renderScreen();
    await screen.findByRole('button', { name: t.actions.selectRow('SH-TEST-0455') });

    await user.click(screen.getByRole('button', { name: t.actions.withoutShipment }));
    expect(await receiptPane().findByText(t.target.direct)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.actions.withoutShipment })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(receiptPane().getByRole('button', { name: t.lot.help })).toBeInTheDocument();
    expect(receiptPane().queryByText(t.lot.help)).toBeNull();
    expect(checkLine().getByText(t.check.noLotYet)).toBeInTheDocument();

    const lotInput = receiptPane().getByLabelText(t.lot.label);
    await user.type(lotInput, 'LOT-TEST-0000');
    await user.click(receiptPane().getByRole('button', { name: t.actions.addLot }));
    expect(await screen.findByText(t.lot.notFound('LOT-TEST-0000'))).toBeInTheDocument();
    expect(lotInput).toHaveValue('LOT-TEST-0000');

    await user.clear(lotInput);
    await user.type(lotInput, 'LOT-TEST-0199');
    await user.click(receiptPane().getByRole('button', { name: t.actions.addLot }));

    await screen.findByRole('table', { name: t.panes.lines });
    expect(lotInput).toHaveValue('');
    expect(linesTable().getByText('LOT-TEST-0199')).toBeInTheDocument();
    expect((await linesTable().findAllByText(t.values.notAvailable)).length).toBeGreaterThan(0);
    await user.type(qtyOf(1), '40');
    await waitFor(() => {
      expect(receiptPane().getByLabelText(new RegExp(`^${t.fields.warehouse}`))).toHaveTextContent(
        'SYN-WH-3',
      );
    });
    await chooseLocation(user);
    await chooseReason(user);

    await user.click(submitButton());
    const dialog = within(await screen.findByRole('dialog', { name: t.confirm.title }));
    expect(dialog.getByText(t.confirm.noShipment)).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: t.confirm.submit }));

    await screen.findByRole('status', { name: t.check.done });
    const body = (await postedReceipt()?.json()) as Record<string, unknown>;
    expect(body).not.toHaveProperty('sourceDocumentTypeCode');
    expect(body).not.toHaveProperty('sourceDocumentId');
    expect(body.lines).toEqual([
      expect.not.objectContaining({ originalShipmentLotAllocationId: expect.anything() }),
    ]);
    expect((body.lines as Record<string, unknown>[])[0]).toMatchObject({
      lotId: 8309,
      receiptQty: 40,
    });
  });
});
