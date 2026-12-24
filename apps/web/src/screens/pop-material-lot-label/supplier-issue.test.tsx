import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  HARNESS_NOW,
  PLANT_ID,
  WORKER_NO,
  group,
  renderLabelScreen,
  sentTo,
  type HarnessOptions,
} from './screen-harness';

const t = messages.popMaterialLotLabel;
const tb = t.batch;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(HARNESS_NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

const pickFirstPair = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  const suppliers = await screen.findByRole('list', { name: t.precreate.threeCols.suppliers });
  await user.click(within(suppliers).getAllByRole('button')[0] as HTMLElement);
  const items = await screen.findByRole('group', { name: t.precreate.threeCols.items });
  await user.click((await within(items).findAllByRole('button'))[0] as HTMLElement);
};

const openBatch = async (user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> => {
  await pickFirstPair(user);
  await user.click(await screen.findByRole('button', { name: t.work.create }));
  const dialog = await screen.findByRole('dialog', { name: tb.title });
  await within(dialog).findByText((text) => text === tb.lotQty || text === tb.lotQtyAmount, {
    selector: 'label',
  });

  return dialog;
};

const field = (dialog: HTMLElement, label: string | RegExp): HTMLInputElement =>
  within(dialog).getByRole('textbox', { name: label }) as HTMLInputElement;

const RESIN: HarnessOptions = {
  groups: [
    group([], {
      supplierId: 8202,
      supplierCode: 'SYN-P-02',
      supplierName: '합성 공급사 나',
      itemId: 8602,
      itemCode: 'SYN-ITEM-02',
      itemName: '합성 레진',
      uomId: 8404,
      uomCode: 'TON',
    }),
  ],
  items: [{ itemId: 8602, baseUomId: 8404, defaultLotStorageUomId: 8403 }],
};

describe('US1-3 품목 기본값이 없으면', () => {
  it('US1-3 품목 기본 보관 단위로 패키징 단위만 채우고 수량은 빈칸 — 패키징 없이 1 TON × 5 를 만든다', async () => {
    const user = userEvent.setup();
    const { sent } = renderLabelScreen(RESIN);

    const dialog = await openBatch(user);

    expect(within(dialog).getByText(tb.source.itemStorage)).toBeInTheDocument();
    expect(field(dialog, tb.packageCount).value).toBe('');
    expect(field(dialog, tb.qtyPerPackageAmount).value).toBe('');
    expect(field(dialog, tb.lotQtyAmount).value).toBe('');

    await user.type(field(dialog, tb.lotQtyAmount), '1');
    await user.type(field(dialog, tb.lotCount), '5');
    await user.click(within(dialog).getByRole('button', { name: tb.submit(5) }));

    await waitFor(() => expect(sentTo(sent, '/logistics/material-lot-batches')).toHaveLength(1));
    expect(sentTo(sent, '/logistics/material-lot-batches')[0]?.body).toMatchObject({
      plantId: PLANT_ID,
      supplierId: 8202,
      itemId: 8602,
      lotQty: 1,
      package: null,
      lotCount: 5,
    });
  });
});

describe('US1-5 공급사 LOT · 만들기', () => {
  it('US1-5 공급사 LOT SL-77 → 만드는 LOT 모두 같은 값, 본문은 POP 사번 · 멱등 키와 함께 나간다', async () => {
    const user = userEvent.setup();
    const { sent } = renderLabelScreen();

    const dialog = await openBatch(user);
    await user.type(field(dialog, new RegExp(tb.supplierLot, 'u')), 'SYN-SL-77');
    await user.type(field(dialog, tb.lotCount), '3');

    expect(
      within(dialog).getByText(new RegExp(tb.summarySupplierLot('SYN-SL-77'), 'u')),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: tb.submit(3) }));

    await waitFor(() => expect(sentTo(sent, '/logistics/material-lot-batches')).toHaveLength(1));
    const [request] = sentTo(sent, '/logistics/material-lot-batches');
    expect(request?.body).toMatchObject({
      plantId: PLANT_ID,
      supplierId: 8201,
      itemId: 8601,
      lotQty: 1000,
      package: { uomId: 8402, count: 10, qtyPerPackage: 100 },
      supplierLotNo: 'SYN-SL-77',
      lotCount: 3,
      businessDate: '2026-11-11',
    });
    expect(request?.headers.get('X-Worker-No')).toBe(WORKER_NO);
    expect(request?.headers.get('Idempotency-Key')).not.toBeNull();
  });
});

describe('US1-7 입하 대기 LOT 폐기', () => {
  it('US1-7 고른 대기 LOT 을 확인 뒤 폐기한다 — 폐기한 LOT 은 목록에서 빠진다', async () => {
    const user = userEvent.setup();
    const { sent } = renderLabelScreen();

    await pickFirstPair(user);
    await waitFor(() =>
      expect(screen.getAllByRole('checkbox', { name: /SYN-ITEM-01\|/u })).toHaveLength(2),
    );
    await user.click(screen.getByRole('checkbox', { name: /\|0001 /u }));
    await user.click(screen.getByRole('checkbox', { name: /\|0002 /u }));
    await user.click(screen.getByRole('button', { name: t.bar.void(2) }));

    const dialog = await screen.findByRole('dialog', { name: t.voidDialog.title });
    expect(within(dialog).getByText(t.voidDialog.target(2))).toBeInTheDocument();
    expect(within(dialog).getByText(t.voidDialog.body, { exact: false })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: t.voidDialog.confirm }));

    expect(await screen.findByText(t.voidDialog.done(2))).toBeInTheDocument();
    expect(sentTo(sent, '/trace/lots:void')[0]?.body).toEqual({ lotIds: [9001, 9002] });
    await waitFor(() =>
      expect(screen.queryAllByRole('checkbox', { name: /SYN-ITEM-01\|/u })).toHaveLength(0),
    );
    expect(document.body.textContent).not.toMatch(/\|000[124]/u);
  });
});
