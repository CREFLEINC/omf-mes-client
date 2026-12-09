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
const listPane = () => within(screen.getByRole('region', { name: t.panes.list }));
const linesTable = () => within(screen.getByRole('table', { name: t.panes.lines }));
/** 반품 수량 칸 — 줄 번호(1부터)로 찾는다. */
const qtyOf = (lineNo: number): HTMLElement => screen.getByLabelText(t.lines.qtyLabel(lineNo));
/** 바닥 점검 줄 */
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

/** [반품 입고 등록] → 확인 창의 [등록]. */
const submitAndConfirm = async (user: User): Promise<void> => {
  await user.click(submitButton());
  const dialog = await screen.findByRole('dialog', { name: t.confirm.title });
  await user.click(within(dialog).getByRole('button', { name: t.confirm.submit }));
};

const postedReceipt = (): Request | undefined =>
  requestsSent().find(
    (request) =>
      request.method === 'POST' && new URL(request.url).pathname === '/logistics/goods-receipts',
  );

describe('ReturnReceiptScreen — 원 출하 찾기', () => {
  it('조회 상자 · 원 출하 목록 · 반품 입고 구획이 나오고 기간을 실어 출하를 부른다', async () => {
    renderScreen();

    expect(await screen.findByRole('heading', { name: t.panes.receipt })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: t.panes.list })).toBeInTheDocument();
    /* 구획 제목에 번호(①②)를 붙이지 않는다. */
    expect(screen.queryByText(/[①②]/)).toBeNull();
    expect(
      await screen.findByRole('button', { name: t.actions.selectRow('SH-TEST-0455') }),
    ).toBeInTheDocument();
    /* [원 출하 없이 등록]은 조회 줄에 늘 있다. */
    expect(screen.getByRole('button', { name: t.actions.withoutShipment })).toHaveAttribute(
      'aria-pressed',
      'false',
    );

    const list = requestedPaths().find((path) => path.startsWith('/logistics/shipments?'));
    expect(list).toMatch(/shipDateFrom=\d{4}-\d{2}-\d{2}/);
    expect(list).toMatch(/shipDateTo=\d{4}-\d{2}-\d{2}/);
    /* 원 출하를 고르기 전에도 오른쪽 구획은 그대로 있고, 고르라고만 말한다. */
    expect(receiptPane().getByText(t.target.noneTitle)).toBeInTheDocument();
  });

  it('검색어 칸의 흐린 문구는 찾을 수 있는 것만 적는다 — LOT 번호는 없다', async () => {
    renderScreen();

    expect(await screen.findByLabelText(t.fields.keyword)).toHaveAttribute(
      'placeholder',
      t.keywordPlaceholder,
    );
    expect(t.keywordPlaceholder).not.toMatch(/LOT/);
  });

  it('목록 줄은 한 칸에 값 하나다 — 첫 품목코드 · LOT 수 · 출하 수량', async () => {
    renderScreen();
    const pick = await screen.findByRole('button', { name: t.actions.selectRow('SH-TEST-0455') });
    const row = within(pick.closest('tr')!);

    expect(row.getByText('2026-08-28')).toBeInTheDocument();
    expect(row.getByText('SYN-FG-1')).toBeInTheDocument();
    expect(row.getByText('2')).toBeInTheDocument();
    expect(row.getByText('300')).toBeInTheDocument();
    /* LOT 번호를 목록 칸에 쌓지 않는다 — 고르면 오른쪽 표에 나온다. */
    expect(listPane().queryByText(/LOT-TEST-0311/)).toBeNull();
  });

  it('라인이 안 오면 품목 · LOT 수 · 수량을 「—」로 적는다 — 0 으로 적지 않는다', async () => {
    renderScreen({ listWithoutLines: true });
    const pick = await screen.findByRole('button', { name: t.actions.selectRow('SH-TEST-0455') });
    const row = within(pick.closest('tr')!);

    expect(row.getAllByText(t.values.notAvailable).length).toBeGreaterThanOrEqual(3);
    expect(row.queryByText('0')).toBeNull();
  });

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

  it('「초기화」는 처음 값(최근 한 달)과 달라진 것이 있을 때만 보이고, 누르면 처음 값으로 돌아간다', async () => {
    const { user } = renderScreen();
    await screen.findByRole('button', { name: t.actions.selectRow('SH-TEST-0455') });

    expect(screen.queryByRole('button', { name: t.actions.reset })).toBeNull();

    await user.type(screen.getByLabelText(t.fields.keyword), 'SH-TEST');
    await user.click(screen.getByRole('button', { name: t.actions.reset }));

    expect(screen.getByLabelText(t.fields.keyword)).toHaveValue('');
    expect(screen.queryByRole('button', { name: t.actions.reset })).toBeNull();
  });

  it('목록 조회가 실패하면 다시 시도할 수 있다', async () => {
    renderScreen({ listStatus: 500 });

    expect(await screen.findByRole('button', { name: messages.common.retry })).toBeInTheDocument();
  });
});

describe('ReturnReceiptScreen — 원 출하가 있는 반품', () => {
  it('출하를 고르면 머리 표와 반품 LOT 줄이 나오고 수량은 비어 있다', async () => {
    const { user } = renderScreen();
    await selectShipment(user);

    const head = within(receiptPane().getByLabelText(t.panes.head));
    expect(head.getByText('SH-TEST-0455')).toBeInTheDocument();
    /* 응답에 출고 창고 이름이 없으면 창고 목록에서 찾아 적는다. */
    expect(head.getByLabelText('SYN-WH-2 · 합성 완제품창고')).toBeInTheDocument();
    expect(head.getByText('300 EA')).toBeInTheDocument();

    expect(qtyOf(1)).toHaveValue('');
    expect(qtyOf(2)).toHaveValue('');
    expect(linesTable().getByText('LOT-TEST-0311')).toBeInTheDocument();
    expect(linesTable().getByText('180')).toBeInTheDocument();
    /* 품질 상태 칩 · 「이 등록이 하는 일」 상자는 걷었다 — 확인 창과 점검 줄이 말한다. */
    expect(receiptPane().queryByRole('radio')).not.toBeInTheDocument();
    expect(receiptPane().queryByText(/이 등록이 하는 일/)).toBeNull();
    /* 칸의 규칙은 칸 아래가 아니라 이름 옆 ⓘ 로 읽힌다. */
    for (const text of [t.form.warehouseHelp, t.lines.partialNote]) {
      expect(receiptPane().getByRole('button', { name: text })).toBeInTheDocument();
      expect(receiptPane().queryByText(text)).toBeNull();
    }
    /* 수량 전에는 잠기고, 무엇이 남았는지는 점검 줄 한 곳이 말한다. */
    expect(submitButton()).toBeDisabled();
    expect(checkLine().getByText(t.check.noQty)).toBeInTheDocument();
  });

  it('⭐ 주소로 출하를 지목하면 그 출하가 자동으로 골라진다', async () => {
    renderScreen({ route: '/shipment/return-receipts?shipment=9902' });

    const table = within(await screen.findByRole('table', { name: t.panes.lines }));
    expect(table.getByText('LOT-TEST-0290')).toBeInTheDocument();
    expect(
      within(receiptPane().getByLabelText(t.panes.head)).getByText('SH-TEST-0448'),
    ).toBeInTheDocument();
  });

  it('출하 수량을 넘는 반품 수량은 그 칸을 틀린 값으로 표시하고, 까닭은 점검 줄이 말한다', async () => {
    const { user } = renderScreen();
    await selectShipment(user);

    await user.type(qtyOf(1), '181');

    expect(qtyOf(1)).toHaveAttribute('aria-invalid', 'true');
    expect(checkLine().getByText(t.check.lineErrors(1))).toBeInTheDocument();
    expect(
      checkLine().getByText(t.check.lineError(1, t.lines.qtyExceeds('180'))),
    ).toBeInTheDocument();
    /* 줄 아래에 글을 쌓지 않는다. */
    expect(linesTable().queryByText(t.lines.qtyExceeds('180'))).toBeNull();
    expect(submitButton()).toBeDisabled();
  });

  /* 고른 출하를 다시 누르면 풀린다 — 적은 값이 있으면 먼저 묻는다(사용자 지시 2026-11-27 · #360). */
  it('입력이 없으면 고른 출하를 다시 눌러 곧바로 푼다', async () => {
    const { user } = renderScreen();
    await selectShipment(user);

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('SH-TEST-0455') }));

    expect(await receiptPane().findByText(t.target.noneTitle)).toBeInTheDocument();
    expect(
      screen.queryByRole('dialog', { name: messages.common.deselectConfirm.title }),
    ).toBeNull();
  });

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

  it('입고 창고는 원 출하와 같은 공장의 창고만 나오고, 그 공장의 불량창고가 기본이다', async () => {
    const { user } = renderScreen();
    await selectShipment(user);

    const warehouse = receiptPane().getByLabelText(new RegExp(`^${t.fields.warehouse}`));
    await waitFor(() => {
      expect(warehouse).toHaveTextContent('SYN-WH-3');
    });
    await user.click(warehouse);

    expect(await screen.findByRole('option', { name: /SYN-WH-2/ })).toBeInTheDocument();
    /* 다른 공장의 불량창고는 고를 수 없다. */
    expect(screen.queryByRole('option', { name: /SYN-WH-4/ })).toBeNull();
  });

  it('반품 사유는 고객반품 · 클레임만 나오고, 고르기 전에는 등록이 잠긴다', async () => {
    const { user } = renderScreen();
    await selectShipment(user);
    await user.type(qtyOf(1), '10');
    await chooseLocation(user);

    expect(checkLine().getByText(t.check.noReason)).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();

    await user.click(receiptPane().getByLabelText(new RegExp(`^${t.fields.reason}`)));
    expect(await screen.findByRole('option', { name: '클레임' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: '공급사대체입고' })).toBeNull();
    await user.click(screen.getByRole('option', { name: '고객반품' }));

    expect(submitButton()).toBeEnabled();
  });

  it('⭐ 등록은 확인 창을 거쳐 원천 문서·배분 번호·보류를 싣고 멱등 키와 함께 나간다', async () => {
    const { user } = renderScreen();
    await selectShipment(user);

    await user.type(qtyOf(1), '120');
    /* 창고 기본값은 그 공장의 불량창고다 — 위치와 사유만 고르면 된다. */
    await chooseLocation(user);
    await chooseReason(user);
    await user.type(receiptPane().getByLabelText(t.fields.remarks), '상단 긁힘');

    /* 점검 줄 — 줄 수 · 수량 · 들어갈 곳 · 보류. */
    expect(checkLine().getByText(t.check.ready(1))).toBeInTheDocument();
    expect(checkLine().getByText('120 EA')).toBeInTheDocument();
    expect(checkLine().getByText('SYN-WH-3 › R-01-02')).toBeInTheDocument();
    expect(checkLine().getByText(t.check.hold)).toBeInTheDocument();

    /* 누르면 바로 나가지 않는다 — 확인 창이 무엇이 어디로 들어가는지 한 번 보인다. */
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

    /* 결과 — 초록 줄에 입고번호, 다음 화면(판정 의뢰)으로 가는 주소. LOT 하나라 그 LOT 을 겨눈다. */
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

  it('확인 창에서 [취소]하면 아무것도 나가지 않고 적은 값이 그대로다', async () => {
    const { user } = renderScreen();
    await selectShipment(user);
    await user.type(qtyOf(1), '120');
    await chooseLocation(user);
    await chooseReason(user);

    await user.click(submitButton());
    const dialog = await screen.findByRole('dialog', { name: t.confirm.title });
    await user.click(within(dialog).getByRole('button', { name: messages.common.cancel }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: t.confirm.title })).toBeNull();
    });
    expect(postedReceipt()).toBeUndefined();
    expect(qtyOf(1)).toHaveValue('120');
  });

  it('[이어서 등록]을 누르면 같은 출하의 LOT 줄이 빈 수량으로 다시 나온다', async () => {
    const { user } = renderScreen();
    await selectShipment(user);
    await user.type(qtyOf(1), '120');
    await chooseLocation(user);
    await chooseReason(user);
    await submitAndConfirm(user);
    await screen.findByRole('status', { name: t.check.done });

    await user.click(receiptPane().getByRole('button', { name: t.actions.registerAnother }));

    await screen.findByRole('table', { name: t.panes.lines });
    expect(qtyOf(1)).toHaveValue('');
    expect(qtyOf(2)).toHaveValue('');
  });

  it('불량창고가 아닌 창고를 고르면 점검 줄이 알리되 막지 않는다', async () => {
    const { user } = renderScreen();
    await selectShipment(user);

    await choose(user, t.fields.warehouse, /SYN-WH-2/);
    await user.type(qtyOf(1), '10');
    await choose(user, t.fields.location, /FG-A-01/);
    await chooseReason(user);

    expect(checkLine().getByText(t.check.notDefect)).toBeInTheDocument();
    expect(submitButton()).toBeEnabled();
  });

  it('취소된 출하는 고를 수 있지만 등록은 잠기고 까닭을 말한다', async () => {
    const { user } = renderScreen();
    await selectShipment(user, 'SH-TEST-0440');

    expect(checkLine().getByText(t.target.cancelled)).toBeInTheDocument();
    expect(qtyOf(1)).toBeDisabled();
    expect(submitButton()).toBeDisabled();
  });

  it('응답 없이 끝난 등록은 점검 줄이 알리고 [결과 확인]으로 빠져나간다', async () => {
    const { user } = renderScreen({ postThrows: true });
    await selectShipment(user);
    await user.type(qtyOf(1), '120');
    await chooseLocation(user);
    await chooseReason(user);
    await submitAndConfirm(user);

    expect(await checkLine().findByText(t.check.uncertain)).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
    expect(qtyOf(1)).toBeDisabled();

    await user.click(receiptPane().getByRole('button', { name: t.actions.checkOutcome }));

    await waitFor(() => {
      expect(checkLine().queryByText(t.check.uncertain)).toBeNull();
    });
  });

  /* 목록 제목 줄 「목록 접기」 — 접었다 펴도 고른 출하 · 적어 둔 값이 그대로다. */
  it('목록을 접었다 펴도 고른 출하 · 적어 둔 수량 · 검색어가 그대로다', async () => {
    window.localStorage.clear();
    const { user } = renderScreen();
    await selectShipment(user);
    await user.type(qtyOf(1), '40');
    await user.type(screen.getByLabelText(t.fields.keyword), 'SH-TEST');
    const split = (): Element | null => document.querySelector('.po-board-split');

    await user.click(screen.getAllByRole('button', { name: t.board.listCollapse })[0]!);
    expect(split()).toHaveAttribute('data-left-collapsed', 'true');

    await user.click(screen.getAllByRole('button', { name: t.board.listExpand })[0]!);
    expect(split()).not.toHaveAttribute('data-left-collapsed');
    expect(
      screen.getByRole('button', { name: t.actions.selectRow('SH-TEST-0455') }),
    ).toHaveAttribute('aria-current', 'true');
    expect(qtyOf(1)).toHaveValue('40');
    expect(screen.getByLabelText(t.fields.keyword)).toHaveValue('SH-TEST');
    window.localStorage.clear();
  });

  /* G-2 — 사유 코드값이 비면 지어내지 않고 칸을 잠근다. 고를 것이 없으니 등록은 막지 않는다. */
  it('반품 사유 코드값이 비면 사유 칸만 잠기고 등록은 막지 않는다', async () => {
    const { user } = renderScreen({ emptyReasons: true });
    await selectShipment(user);

    await waitFor(() => {
      expect(receiptPane().getByLabelText(new RegExp(`^${t.fields.reason}`))).toBeDisabled();
    });
    expect(receiptPane().getAllByText(t.codePending).length).toBeGreaterThan(0);

    await user.type(qtyOf(1), '10');
    await chooseLocation(user);
    expect(submitButton()).toBeEnabled();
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
    /* 반품 수량에 상한이 없다는 사실은 칸 이름 옆 ⓘ 로 읽힌다. */
    expect(receiptPane().getByRole('button', { name: t.lot.help })).toBeInTheDocument();
    expect(receiptPane().queryByText(t.lot.help)).toBeNull();
    expect(checkLine().getByText(t.check.noLotYet)).toBeInTheDocument();

    const lotInput = receiptPane().getByLabelText(t.lot.label);
    await user.type(lotInput, 'LOT-TEST-0000');
    await user.click(receiptPane().getByRole('button', { name: t.actions.addLot }));
    expect(await screen.findByText(t.lot.notFound('LOT-TEST-0000'))).toBeInTheDocument();
    /* 못 찾았으면 적은 번호를 남긴다 — 고쳐서 다시 찾게. */
    expect(lotInput).toHaveValue('LOT-TEST-0000');

    await user.clear(lotInput);
    await user.type(lotInput, 'LOT-TEST-0199');
    await user.click(receiptPane().getByRole('button', { name: t.actions.addLot }));

    await screen.findByRole('table', { name: t.panes.lines });
    /* 찾아서 더했으면 번호 칸이 비워진다 — 다음 LOT 을 바로 적는다. */
    expect(lotInput).toHaveValue('');
    expect(linesTable().getByText('LOT-TEST-0199')).toBeInTheDocument();
    /* 상한이 없다 — 출하 수량 칸이 「—」다. */
    expect(linesTable().getByText(t.values.notAvailable)).toBeInTheDocument();
    await user.type(qtyOf(1), '40');
    /* 입고 창고는 LOT 의 공장(11)에서 고른다 — 불량창고가 기본으로 들어온다. */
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

  it('같은 LOT 을 두 번 찾으면 더하지 않고 알려 준다', async () => {
    const { user } = renderScreen({ route: '/shipment/return-receipts?mode=direct' });
    await receiptPane().findByText(t.target.direct);

    const lotInput = receiptPane().getByLabelText(t.lot.label);
    await user.type(lotInput, 'LOT-TEST-0199');
    await user.click(receiptPane().getByRole('button', { name: t.actions.addLot }));
    await screen.findByRole('table', { name: t.panes.lines });
    await user.type(lotInput, 'LOT-TEST-0199');
    await user.click(receiptPane().getByRole('button', { name: t.actions.addLot }));

    expect(await screen.findByText(t.lot.alreadyAdded('LOT-TEST-0199'))).toBeInTheDocument();
    expect(linesTable().getAllByText('LOT-TEST-0199')).toHaveLength(1);
  });

  it('직접 찾은 LOT 줄은 지울 수 있다', async () => {
    const { user } = renderScreen({ route: '/shipment/return-receipts?mode=direct' });
    await receiptPane().findByText(t.target.direct);

    await user.type(receiptPane().getByLabelText(t.lot.label), 'LOT-TEST-0199');
    await user.click(receiptPane().getByRole('button', { name: t.actions.addLot }));
    await screen.findByRole('table', { name: t.panes.lines });

    await user.click(
      receiptPane().getByRole('button', { name: t.actions.removeLine('LOT-TEST-0199') }),
    );

    await waitFor(() => {
      expect(screen.queryByRole('table', { name: t.panes.lines })).toBeNull();
    });
  });
});
