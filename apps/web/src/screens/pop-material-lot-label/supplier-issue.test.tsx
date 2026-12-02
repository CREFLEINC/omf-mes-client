import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  HARNESS_NOW,
  PLANT_ID,
  WORKER_NO,
  group,
  lot,
  renderLabelScreen,
  sentTo,
  UOMS,
  type HarnessOptions,
} from './screen-harness';

/**
 * 005 T028 — P-01-01 「자재 관리 LOT 만들기」(공급사·품목 단위 발행) · 폐기(screens/P-01-01.md · FR-002~008).
 * 기본값 채우기 · 검사 규칙은 관리웹 W-01-14 와 같은 모듈(`patterns/material-lot-batch`)이다.
 */

const t = messages.popMaterialLotLabel;
const tb = t.batch;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(HARNESS_NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

/** 공급사 칸 첫 공급사 → 품목 표 첫 품목을 고른다(세 칸 · 피처 014 — 화면을 열기만 해서는 고르지 않는다). */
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

/** 레진 — 기본 단위 TON, 품목 LOT 기본값 없음, 품목 기본 보관 단위 드럼(8403)·환산 없음. */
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

describe('US1-1 품목 기본값으로 채운다', () => {
  it('US1-1 S·A 를 고르면 품목 기본값(봉지 · 10 · 1,000 EA)이 채워지고 「품목 기본값에서 가져옴」을 보인다', async () => {
    const user = userEvent.setup();
    renderLabelScreen();

    const dialog = await openBatch(user);

    expect(within(dialog).getByText(tb.source.item)).toBeInTheDocument();
    expect(field(dialog, tb.packageCount).value).toBe('10');
    expect(field(dialog, tb.qtyPerPackage).value).toBe('100');
    expect(field(dialog, tb.lotQty).value).toBe('1000');
    expect(within(dialog).getByText('봉지 10 × 100 = 1,000 EA')).toBeInTheDocument();
  });

  it('G2 L17 패키징 단위 고르는 칸은 단위 코드가 아니라 이름(봉지)을 보인다', async () => {
    const user = userEvent.setup();
    renderLabelScreen({
      uoms: UOMS.map((uom) => (uom.uomId === 8402 ? { ...uom, uomCode: 'SYN-BAG' } : uom)),
    });

    const dialog = await openBatch(user);

    await waitFor(() =>
      expect(within(dialog).getByRole('combobox', { name: tb.packageUom })).toHaveTextContent(
        '봉지',
      ),
    );
    expect(within(dialog).queryByText('SYN-BAG')).toBeNull();
  });

  it('US1-1 채운 값은 바꿀 수 있다 — 패키징 수를 바꾸면 재고 수량이 곱을 따라간다', async () => {
    const user = userEvent.setup();
    renderLabelScreen();

    const dialog = await openBatch(user);
    await user.clear(field(dialog, tb.packageCount));
    await user.type(field(dialog, tb.packageCount), '5');

    expect(field(dialog, tb.lotQty).value).toBe('500');
    expect(within(dialog).getByText('봉지 5 × 100 = 500 EA')).toBeInTheDocument();
  });

  it('곱이 맞지 않으면 빨간 줄로 말하고 만들기를 잠근다(FR-003)', async () => {
    const user = userEvent.setup();
    renderLabelScreen();

    const dialog = await openBatch(user);
    /* 비우면 곱으로 다시 채운다(시안 동작) — 통째로 골라 덮어 쓴다. */
    await user.tripleClick(field(dialog, tb.lotQty));
    await user.keyboard('950');
    await user.type(field(dialog, tb.lotCount), '3');

    expect(
      within(dialog).getByText(tb.errors.mismatch('950 EA', '봉지 10 × 100 = 1,000 EA')),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: tb.submitIdle })).toBeDisabled();
  });

  it('LOT 1개 수를 손으로 바꿔도 포장 수 · 포장당 수를 다시 바꾸면 곱으로 다시 채운다(자동 키인)', async () => {
    const user = userEvent.setup();
    renderLabelScreen();

    const dialog = await openBatch(user);
    await user.tripleClick(field(dialog, tb.lotQty));
    await user.keyboard('950');
    expect(field(dialog, tb.lotQty).value).toBe('950');

    await user.clear(field(dialog, tb.qtyPerPackage));
    await user.type(field(dialog, tb.qtyPerPackage), '50');

    expect(field(dialog, tb.lotQty).value).toBe('500');
    expect(within(dialog).getByText('봉지 10 × 50 = 500 EA')).toBeInTheDocument();
  });

  it('개수는 1~200 정수다 — 201 이면 막는다', async () => {
    const user = userEvent.setup();
    renderLabelScreen();

    const dialog = await openBatch(user);
    await user.type(field(dialog, tb.lotCount), '201');

    expect(within(dialog).getByText(tb.errors.lotCount)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: tb.submitIdle })).toBeDisabled();

    await user.clear(field(dialog, tb.lotCount));
    await user.type(field(dialog, tb.lotCount), '200');
    expect(within(dialog).getByRole('button', { name: tb.submit(200) })).toBeEnabled();
  });
});

describe('US1-3 품목 기본값이 없으면', () => {
  it('US1-3 품목 기본 보관 단위로 패키징 단위만 채우고 수량은 빈칸 — 패키징 없이 1 TON × 5 를 만든다', async () => {
    const user = userEvent.setup();
    const { sent } = renderLabelScreen(RESIN);

    const dialog = await openBatch(user);

    expect(within(dialog).getByText(tb.source.itemStorage)).toBeInTheDocument();
    expect(field(dialog, tb.packageCount).value).toBe('');
    expect(field(dialog, tb.qtyPerPackageAmount).value).toBe('');
    expect(field(dialog, tb.lotQtyAmount).value).toBe('');

    /* 포장은 선택 — [포장 없음] 단추 없이 포장 수를 비워 두면 포장 없이 만든다(사용자 2026-12-01). */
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

  it('품목 기본값도 품목 기본 보관 단위도 없으면 「직접 입력」으로 시작한다 — 포장 칸은 비어 있고 [포장 넣기 · 포장 없음] 단추는 없다', async () => {
    const user = userEvent.setup();
    renderLabelScreen({ ...RESIN, items: [{ itemId: 8602, baseUomId: 8404 }] });

    const dialog = await openBatch(user);

    expect(within(dialog).getByText(tb.source.none)).toBeInTheDocument();
    expect(field(dialog, tb.packageCount).value).toBe('');
    expect(within(dialog).queryByRole('button', { name: '포장 없음' })).toBeNull();
    expect(within(dialog).queryByRole('button', { name: '포장 넣기' })).toBeNull();
  });

  it('품목 환산이 있으면 패키징당 수량도 채운다(재고 수량은 빈칸)', async () => {
    const user = userEvent.setup();
    renderLabelScreen({
      ...RESIN,
      items: [{ itemId: 8602, baseUomId: 8404, defaultLotStorageUomId: 8403, storageRate: 0.5 }],
    });

    const dialog = await openBatch(user);

    expect(field(dialog, tb.qtyPerPackageAmount).value).toBe('0.5');
    expect(field(dialog, tb.packageCount).value).toBe('');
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

  it('만들면 창이 닫히고 만든 LOT 을 고른 채로 둔다 — 알림이 라벨을 발행하라고 말한다', async () => {
    const user = userEvent.setup();
    renderLabelScreen({ groups: [group([])] });

    const dialog = await openBatch(user);
    await user.type(field(dialog, tb.lotCount), '2');
    await user.click(within(dialog).getByRole('button', { name: tb.submit(2) }));

    expect(await screen.findByText(tb.created(2))).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen
          .getAllByRole('checkbox', { name: /SYN-ITEM-01\|/u })
          .filter((row) => row.getAttribute('aria-checked') === 'true'),
      ).toHaveLength(2),
    );
    expect(screen.queryByRole('dialog', { name: tb.title })).toBeNull();
    expect(screen.getByRole('button', { name: t.bar.issue(2) })).toBeEnabled();
  });

  it('서버가 거절하면 창을 닫지 않고 사유를 보인다', async () => {
    const user = userEvent.setup();
    renderLabelScreen({
      batchFail: {
        status: 400,
        body: {
          errors: [
            {
              scope: 'field',
              field: 'lotQty',
              code: 'INVALID',
              message: '패키징 곱이 맞지 않습니다.',
            },
          ],
        },
      },
    });

    const dialog = await openBatch(user);
    await user.type(field(dialog, tb.lotCount), '1');
    await user.click(within(dialog).getByRole('button', { name: tb.submit(1) }));

    expect(await within(dialog).findByText('패키징 곱이 맞지 않습니다.')).toBeInTheDocument();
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
    /* 폐기한 LOT 은 발행 대기 목록에서 빠진다(사용자 지시 2026-11-23). */
    expect(document.body.textContent).not.toMatch(/\|000[124]/u);
  });

  it('대기가 아닌 LOT 은 서버가 건별 실패로 돌려준다 — 「N개 폐기 · 실패 N」으로 묶는다', async () => {
    const user = userEvent.setup();
    renderLabelScreen({
      groups: [group([lot(9001), lot(9002)])],
      voidRejects: [9002],
    });

    await pickFirstPair(user);
    await waitFor(() =>
      expect(screen.getAllByRole('checkbox', { name: /SYN-ITEM-01\|/u })).toHaveLength(2),
    );
    await user.click(screen.getByRole('checkbox', { name: /\|0001 /u }));
    await user.click(screen.getByRole('checkbox', { name: /\|0002 /u }));
    await user.click(screen.getByRole('button', { name: t.bar.void(2) }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: t.voidDialog.confirm,
      }),
    );

    expect(await screen.findByText(t.voidDialog.partial(1, 1))).toBeInTheDocument();
  });
});

describe('기본값 한 줄 — 품목 기본값(피처 014)', () => {
  it('US1-4 품목 기본값이 없으면 품목 표에 「기본값 없음」 칩 — 상세 제목엔 기본값 줄을 적지 않는다(#1758)', async () => {
    const user = userEvent.setup();
    renderLabelScreen({
      shares: { '8201:8601': { creatable: 0, lotQty: 0, package: null, status: 'NO_DEFAULT' } },
    });

    await pickFirstPair(user);
    const head = await screen.findByRole('heading', { name: /SYN-ITEM-01/u });
    expect(head).not.toHaveTextContent(t.precreate.noDefault);
    expect(head).not.toHaveTextContent('1,000 EA');
    const items = screen.getByRole('group', { name: t.precreate.threeCols.items });
    expect(within(items).getByText(t.precreate.threeCols.miss.NO_DEFAULT)).toBeInTheDocument();
  });
});

describe('FR-019 [만들기] 처음 값은 품목 기본값', () => {
  it('FR-019 품목 기본값(기본크기 · 패키징)이 있으면 그 값으로 채운다', async () => {
    const user = userEvent.setup();
    renderLabelScreen({
      items: [
        {
          itemId: 8601,
          baseUomId: 8401,
          defaultLotStorageUomId: 8401,
          defaultProductionLotSize: 100,
          defaultPackageUomId: 8403,
          defaultPackageCount: 10,
        },
      ],
    });

    const dialog = await openBatch(user);

    expect(within(dialog).getByText(tb.source.item)).toBeInTheDocument();
    expect(field(dialog, tb.packageCount).value).toBe('10');
    expect(field(dialog, tb.qtyPerPackage).value).toBe('10');
    expect(field(dialog, tb.lotQty).value).toBe('100');
  });
});
