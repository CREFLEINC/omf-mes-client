import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { PopIdentityProvider, type PopIdentity } from '../../patterns/pop-identity';
import { PuToastHost } from '../../patterns/pop-uniform';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { FAILED_ISSUE, PRINTED_ISSUE, directLot } from './direct-fixtures';
import type { DirectRegistrationLot } from './direct-lots';
import { PopDirectLotLabelScreen } from './screen';

const t = messages.popDirectLotLabel;
const PLANT_ID = 7701;
const LIST_PATH = '/inventory/stock-direct-registration-lots';

afterEach(() => {
  delete window.pop;
});

interface Sent {
  path: string;
  search: URLSearchParams;
  body: unknown;
}

const MATERIAL = directLot({ lotId: 1, lotNo: 'SYN-DR-M-0001' });
const PRODUCTION = directLot({
  lotId: 2,
  lotNo: 'SYN-DR-P-0001',
  lotTypeCode: 'PRODUCTION',
  documentTypeCode: 'PRODUCTION_LOT_LABEL',
  item: { itemId: 8202, itemCode: 'SYN-ITEM-P', itemName: '합성 제품' },
  postedAt: '2026-12-01T01:10:00Z',
});
const WIP = directLot({
  lotId: 3,
  lotNo: 'SYN-DR-W-0001',
  lotTypeCode: 'WIP',
  documentTypeCode: 'PRODUCTION_LOT_LABEL',
  item: { itemId: 8203, itemCode: 'SYN-ITEM-W', itemName: '합성 반제품' },
  place: 'OP20 조립',
  warehouseCode: null,
  locationCode: null,
  locationAliasName: null,
  postedAt: '2026-12-01T01:20:00Z',
  labelIssue: FAILED_ISSUE,
});
const DONE = directLot({
  lotId: 4,
  lotNo: 'SYN-DR-P-0002',
  lotTypeCode: 'PRODUCTION',
  documentTypeCode: 'PRODUCTION_LOT_LABEL',
  labelIssue: PRINTED_ISSUE,
});

const WAREHOUSES = [
  { warehouseId: 51, plantId: PLANT_ID, warehouseCode: 'WH-SYN', warehouseName: '합성 자재창고' },
  { warehouseId: 52, plantId: PLANT_ID, warehouseCode: 'WH-ALT', warehouseName: '합성 제품창고' },
  { warehouseId: 53, plantId: 9999, warehouseCode: 'WH-OUT', warehouseName: '다른 공장 창고' },
];

const LOCATIONS = [
  { locationId: 61, warehouseId: 51, locationCode: 'WH-SYN-Z01', aliasName: 'K 구역' },
];

const render = (
  options: {
    unprinted?: DirectRegistrationLot[];
    printed?: DirectRegistrationLot[];
    printedOlder?: DirectRegistrationLot[];
    printedTotal?: number;
    warehouseId?: number | null;
  } = {},
) => {
  const sent: Sent[] = [];
  const unprinted = options.unprinted ?? [MATERIAL, PRODUCTION, WIP];
  const printed = options.printed ?? [DONE];
  let seq = 0;
  const fetch = createStubFetch([
    {
      match: (request) => new URL(request.url).pathname === LIST_PATH,
      respond: (request) => {
        const search = new URL(request.url).searchParams;
        const lotNo = search.get('lotNo');

        sent.push({ path: LIST_PATH, search, body: null });

        const isPrinted = search.get('labelState') === 'PRINTED';
        const pool = isPrinted
          ? [...printed, ...(lotNo === null ? [] : (options.printedOlder ?? []))]
          : unprinted;
        const warehouseCode = WAREHOUSES.find(
          (each) => String(each.warehouseId) === search.get('warehouseId'),
        )?.warehouseCode;
        const locationCode = LOCATIONS.find(
          (each) => String(each.locationId) === search.get('locationId'),
        )?.locationCode;
        const batchNo = search.get('batchNo');
        const items = pool.filter(
          (lot) =>
            (lotNo === null || lot.lotNo.includes(lotNo)) &&
            (warehouseCode === undefined || lot.warehouseCode === warehouseCode) &&
            (locationCode === undefined || lot.locationCode?.startsWith(locationCode) === true) &&
            (batchNo === null || lot.registrationNo.includes(batchNo)),
        );
        const total =
          isPrinted && lotNo === null ? (options.printedTotal ?? items.length) : items.length;

        return jsonResponse({
          items,
          page: { page: 1, size: 200, total },
          unprintedCount: unprinted.length,
        });
      },
    },
    {
      match: (request) => new URL(request.url).pathname === '/mdm/warehouses',
      respond: () =>
        jsonResponse({ items: WAREHOUSES, page: { page: 1, size: 50, total: WAREHOUSES.length } }),
    },
    {
      match: (request) => new URL(request.url).pathname === '/mdm/locations',
      respond: (request) => {
        const code = new URL(request.url).searchParams.get('locationCode');
        const items = LOCATIONS.filter((each) => each.locationCode === code);

        return jsonResponse({ items, page: { page: 1, size: 50, total: items.length } });
      },
    },
    {
      match: (request) => new URL(request.url).pathname === '/app/printers',
      respond: () =>
        jsonResponse({
          items: [
            {
              printerName: 'syn-label-printer',
              displayName: '합성 라벨 프린터',
              status: 'READY',
              statusMessage: '대기 중',
              isDefault: true,
              supportedDocumentTypeCodes: ['LABEL'],
            },
          ],
        }),
    },
    {
      match: (request) => new URL(request.url).pathname === '/mdm/code-values',
      respond: () =>
        jsonResponse({
          items: [
            {
              codeValueId: 2,
              codeGroupId: 9,
              code: 'DAMAGED',
              codeName: '훼손',
              displayOrder: 1,
              isActive: true,
            },
          ],
          page: { page: 1, size: 50, total: 1 },
        }),
    },
    {
      match: (request) =>
        new URL(request.url).pathname === '/app/document-issues' && request.method === 'POST',
      respond: async (request) => {
        sent.push({
          path: '/app/document-issues',
          search: new URLSearchParams(),
          body: await request.json(),
        });
        seq += 1;

        return jsonResponse(
          {
            items: [
              { documentIssueLogId: 9000 + seq, issueSeq: 1, lotNo: null, printOutcome: 'PENDING' },
            ],
          },
          { status: 201 },
        );
      },
    },
    {
      match: (request) => /:report-print$/u.test(new URL(request.url).pathname),
      respond: async (request) => {
        sent.push({ path: 'report', search: new URLSearchParams(), body: await request.json() });

        return jsonResponse({});
      },
    },
  ]);
  const identity: PopIdentity = {
    terminalId: 7,
    processes: null,
    equipment: null,
    workerNo: '900028',
    plantId: PLANT_ID,
    warehouseId: options.warehouseId ?? null,
  };

  renderWithProviders(
    <PopIdentityProvider value={identity}>
      <PopDirectLotLabelScreen />
      <PuToastHost />
    </PopIdentityProvider>,
    { fetch },
  );

  return { sent };
};

const shellPrints = () => {
  const printed: string[] = [];

  window.pop = {
    rendition: {
      save: (bytes: Uint8Array) => {
        printed.push(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));

        return Promise.resolve('/tmp/x.tspl');
      },
    },
  } as unknown as typeof window.pop;

  return printed;
};

const checkbox = (lotNo: string) => screen.getByRole('checkbox', { name: t.table.choose(lotNo) });
const loaded = () => screen.findByRole('checkbox', { name: t.table.choose(MATERIAL.lotNo) });
const unprintedTab = () => screen.getByRole('tab', { name: new RegExp(t.tabs.unprinted, 'u') });
const issues = (sent: Sent[]) =>
  sent.filter((each) => each.path === '/app/document-issues').map((each) => each.body);

describe('P-06-03 직접 등록 LOT 라벨', () => {
  it('미출력 LOT 을 서버 차례대로 건수와 함께 보이고, 종류·위치를 보인다', async () => {
    const { sent } = render();

    await loaded();
    expect(within(unprintedTab()).getByText('3')).toBeTruthy();
    expect(screen.getAllByRole('checkbox').map((row) => row.getAttribute('aria-label'))).toEqual([
      t.table.choose(MATERIAL.lotNo),
      t.table.choose(PRODUCTION.lotNo),
      t.table.choose(WIP.lotNo),
    ]);
    expect(screen.getByText(t.lotType.MATERIAL)).toBeTruthy();
    expect(screen.getByText(t.lotType.PRODUCTION)).toBeTruthy();
    expect(screen.getByText(t.lotType.WIP)).toBeTruthy();
    expect(screen.getByText('OP20 조립')).toBeTruthy();
    expect(screen.queryByRole('columnheader', { name: t.table.issueCount })).toBeNull();
    const list = sent.find((each) => each.search.get('labelState') === 'UNPRINTED');
    expect(list?.search.get('plantId')).toBe(String(PLANT_ID));
  });

  it('omf-all-around#407 수량 칸은 라벨에 찍힐 수량 — 부분 출고로 떼어 낸 양을 뺀 값', async () => {
    render({ unprinted: [directLot({ lotId: 1, lotNo: 'SYN-DR-M-0001', qty: 80, labelQty: 50 })] });

    const row = (await loaded()).closest('tr') as HTMLElement;
    expect(row).toHaveTextContent('50 EA');
    expect(row).not.toHaveTextContent('80 EA');
  });

  it('#458 라벨 뒤 수량이 바뀐 LOT 은 LOT 번호 옆에 「수량 변경」을 보인다', async () => {
    render({
      unprinted: [
        directLot({ lotId: 1, lotNo: 'SYN-DR-M-0001', labelQtyChanged: true }),
        PRODUCTION,
      ],
    });

    const row = (await loaded()).closest('tr') as HTMLElement;
    expect(within(row).getByText(t.qtyChanged)).toBeTruthy();
    expect(screen.getAllByText(t.qtyChanged)).toHaveLength(1);
  });

  it('미출력이 없으면 건수 0 과 빈 안내를 보인다', async () => {
    render({ unprinted: [] });

    expect(await screen.findByText(t.empty.unprintedTitle)).toBeTruthy();
    expect(within(unprintedTab()).getByText('0')).toBeTruthy();
  });

  it('출력됨으로 바꾸면 출력 횟수와 최근 발행을 보인다', async () => {
    const user = userEvent.setup();
    render();

    await loaded();
    await user.click(screen.getByRole('tab', { name: t.tabs.printed }));

    expect(await screen.findByRole('checkbox', { name: t.table.choose(DONE.lotNo) })).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: t.table.issueCount })).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: t.table.lastIssuedAt })).toBeTruthy();
    expect(screen.getByText(t.table.issueCountValue(2))).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.bar.selectAll(1) })).toBeNull();
  });

  it('고른 LOT 을 종류에 맞는 라벨로 찍는다 — 자재는 자재 LOT 라벨, 생산·반제품은 생산 LOT 라벨', async () => {
    const printed = shellPrints();
    const user = userEvent.setup();
    const { sent } = render({ unprinted: [MATERIAL, PRODUCTION] });

    await user.click(await screen.findByRole('button', { name: t.bar.selectAll(2) }));
    await user.click(screen.getByRole('button', { name: t.bar.print(2) }));

    expect(await screen.findByText(t.result.printed(2))).toBeTruthy();
    expect(issues(sent)).toEqual([
      {
        documentTypeCode: 'MATERIAL_LOT_LABEL',
        targets: [{ targetTypeCode: 'LOT', targetId: 1, lotId: 1 }],
        printerName: 'syn-label-printer',
      },
      {
        documentTypeCode: 'PRODUCTION_LOT_LABEL',
        targets: [{ targetTypeCode: 'LOT', targetId: 2, lotId: 2 }],
        printerName: 'syn-label-printer',
      },
    ]);
    expect(printed[1]).toContain('"PRODUCTION LOT"');
    expect(printed[1]).toContain('SYN-DR-P-0001');
    expect(sent.filter((each) => each.path === 'report').map((each) => each.body)).toEqual([
      { outcome: 'SUCCEEDED' },
      { outcome: 'SUCCEEDED' },
    ]);
  });

  it('인쇄가 실패한 반제품 LOT 은 사유를 골라야 찍고, 반제품 라벨로 나간다', async () => {
    const printed = shellPrints();
    const user = userEvent.setup();
    const { sent } = render();

    await user.click(await screen.findByRole('checkbox', { name: t.table.choose(WIP.lotNo) }));
    await user.click(screen.getByRole('button', { name: t.bar.print(1) }));

    const dialog = await screen.findByRole('dialog', { name: t.reasons.title });
    expect(within(dialog).getByText(t.reasons.needFailed(1))).toBeTruthy();
    const confirm = within(dialog).getByRole('button', { name: t.reasons.confirm(1) });
    expect(confirm).toHaveProperty('disabled', true);
    expect(issues(sent)).toHaveLength(0);

    await user.click(await within(dialog).findByRole('radio', { name: '훼손' }));
    await user.click(confirm);

    expect(await screen.findByText(t.result.printed(1))).toBeTruthy();
    expect(issues(sent)).toEqual([
      expect.objectContaining({
        documentTypeCode: 'PRODUCTION_LOT_LABEL',
        reissueReasonCode: 'DAMAGED',
      }),
    ]);
    expect(printed[0]).toContain('WIP LOT');
  });

  it('출력됨에서 한 줄을 골라 재인쇄하려면 사유가 필요하다', async () => {
    shellPrints();
    const user = userEvent.setup();
    const { sent } = render({
      printed: [DONE, directLot({ lotId: 5, lotNo: 'SYN-DR-M-0009', labelIssue: PRINTED_ISSUE })],
    });

    await loaded();
    await user.click(screen.getByRole('tab', { name: t.tabs.printed }));
    await user.click(await screen.findByRole('checkbox', { name: t.table.choose(DONE.lotNo) }));
    await user.click(checkbox('SYN-DR-M-0009'));
    expect(checkbox(DONE.lotNo).getAttribute('aria-checked')).toBe('false');
    await user.click(checkbox(DONE.lotNo));

    await user.click(screen.getByRole('button', { name: t.bar.reprint }));
    const dialog = await screen.findByRole('dialog', { name: t.reasons.title });
    const confirm = within(dialog).getByRole('button', { name: t.bar.reprint });
    expect(confirm).toHaveProperty('disabled', true);

    await user.click(await within(dialog).findByRole('radio', { name: '훼손' }));
    await user.click(confirm);

    expect(await screen.findByText(t.result.reprinted)).toBeTruthy();
    expect(issues(sent)).toEqual([
      {
        documentTypeCode: 'PRODUCTION_LOT_LABEL',
        targets: [{ targetTypeCode: 'LOT', targetId: 4, lotId: 4 }],
        reissueReasonCode: 'DAMAGED',
        printerName: 'syn-label-printer',
      },
    ]);
  });

  it('재발행은 최근 발행 첫 쪽만 받고, 더 있으면 알린다 — 오래된 LOT 은 스캔하면 목록에 들어온다(성능 점검 중-9)', async () => {
    const user = userEvent.setup();
    const OLD = directLot({ lotId: 7, lotNo: 'SYN-DR-M-0001', labelIssue: PRINTED_ISSUE });
    const { sent } = render({ printedOlder: [OLD], printedTotal: 900 });

    await loaded();
    await user.click(screen.getByRole('tab', { name: t.tabs.printed }));
    expect(await screen.findByText(t.search.recentOnly(200))).toBeTruthy();
    const lists = sent.filter(
      (each) => each.search.get('labelState') === 'PRINTED' && each.search.get('lotNo') === null,
    );
    expect(lists.map((each) => each.search.get('page'))).toEqual(['1']);

    await user.type(screen.getByRole('textbox', { name: t.search.label }), `${OLD.lotNo}{Enter}`);
    expect(
      (await screen.findByRole('checkbox', { name: t.table.choose(OLD.lotNo) })).getAttribute(
        'aria-checked',
      ),
    ).toBe('true');
  });

  it('직접 등록 LOT 이 아닌 번호를 스캔하면 원래 화면에서 발행하라고 알린다', async () => {
    const user = userEvent.setup();
    const { sent } = render();

    await loaded();
    await user.type(screen.getByRole('textbox', { name: t.search.label }), 'SYN-GR-0001{Enter}');

    expect(await screen.findByText(t.search.notDirect)).toBeTruthy();
    const lookups = sent.filter((each) => each.search.get('lotNo') === 'SYN-GR-0001');
    expect(lookups.map((each) => each.search.get('labelState')).sort()).toEqual([
      'PRINTED',
      'UNPRINTED',
    ]);
  });

  it('출력됨에 있는 번호를 스캔하면 출력됨으로 옮겨 그 줄을 고른다', async () => {
    const user = userEvent.setup();
    render();

    await loaded();
    await user.type(screen.getByRole('textbox', { name: t.search.label }), `${DONE.lotNo}{Enter}`);

    await waitFor(() => {
      expect(screen.getByRole('tab', { name: t.tabs.printed }).getAttribute('aria-selected')).toBe(
        'true',
      );
    });
    expect(
      (await screen.findByRole('checkbox', { name: t.table.choose(DONE.lotNo) })).getAttribute(
        'aria-checked',
      ),
    ).toBe('true');
    expect(screen.getByRole('button', { name: t.bar.reprint })).toHaveProperty('disabled', false);
  });

  it('미출력에 있는 번호를 스캔하면 그 줄을 고른다', async () => {
    const user = userEvent.setup();
    render();

    await loaded();
    await user.type(
      screen.getByRole('textbox', { name: t.search.label }),
      `${PRODUCTION.lotNo}{Enter}`,
    );

    await waitFor(() => {
      expect(checkbox(PRODUCTION.lotNo).getAttribute('aria-checked')).toBe('true');
    });
    expect(checkbox(MATERIAL.lotNo).getAttribute('aria-checked')).toBe('false');
  });

  describe('거르기', () => {
    const atZone = directLot({
      lotId: 11,
      lotNo: 'SYN-DR-M-0011',
      registrationNo: 'SDB-SYN-0002-1',
      warehouseCode: 'WH-SYN',
      locationCode: 'WH-SYN-Z01-R002',
      locationAliasName: 'K-50-1-03',
    });
    const atOther = directLot({
      lotId: 12,
      lotNo: 'SYN-DR-M-0012',
      registrationNo: 'SDB-SYN-0001-1',
      warehouseCode: 'WH-SYN',
      locationCode: 'WH-SYN-A01',
      locationAliasName: null,
    });
    const atProduct = directLot({
      lotId: 13,
      lotNo: 'SYN-DR-P-0013',
      registrationNo: 'SDB-SYN-0001-2',
      warehouseCode: 'WH-ALT',
      locationCode: 'WH-ALT-B01',
      locationAliasName: null,
    });
    const lotsOf = () =>
      screen
        .getAllByRole('checkbox', { name: /고르기$/u })
        .map((box) => box.getAttribute('aria-label')?.replace(' 고르기', ''));

    it('위치 칸에는 지금 재고가 있는 창고와 위치 별칭을 보인다', async () => {
      render({ unprinted: [atZone, atOther] });

      expect(await screen.findByText('WH-SYN / K-50-1-03')).toBeInTheDocument();
      expect(screen.getByText('WH-SYN / WH-SYN-A01')).toBeInTheDocument();
    });

    it('위치 라벨을 스캔하면 그 위치와 하위 위치의 LOT 만 서버에서 받고, 해제하면 돌아온다', async () => {
      const user = userEvent.setup();
      const { sent } = render({ unprinted: [atZone, atOther] });

      await screen.findByRole('checkbox', { name: t.table.choose(atOther.lotNo) });
      await user.type(screen.getByRole('textbox', { name: t.search.label }), 'WH-SYN-Z01{Enter}');

      expect(
        await screen.findByText(t.search.locationFiltered('K 구역 (WH-SYN-Z01)')),
      ).toBeInTheDocument();
      await waitFor(() => {
        expect(lotsOf()).toEqual([atZone.lotNo]);
      });
      expect(sent.some((each) => each.search.get('locationId') === '61')).toBe(true);

      await user.click(screen.getByRole('button', { name: t.search.clearFilter }));
      expect(
        await screen.findByRole('checkbox', { name: t.table.choose(atOther.lotNo) }),
      ).toBeInTheDocument();
    });

    it('등록 묶음 번호를 넣으면 그 묶음의 LOT 만 보인다', async () => {
      const user = userEvent.setup();
      const { sent } = render({ unprinted: [atZone, atOther, atProduct] });

      await screen.findByRole('checkbox', { name: t.table.choose(atOther.lotNo) });
      await user.type(screen.getByRole('textbox', { name: t.search.label }), 'SDB-SYN-0001{Enter}');

      expect(await screen.findByText(t.search.batchFiltered('SDB-SYN-0001'))).toBeInTheDocument();
      await waitFor(() => {
        expect(lotsOf()).toEqual([atOther.lotNo, atProduct.lotNo]);
      });
      expect(sent.some((each) => each.search.get('batchNo') === 'SDB-SYN-0001')).toBe(true);
    });

    it('창고가 없는 단말은 공장 창고를 골라 거르고, 다른 공장 창고는 고를 수 없다', async () => {
      const user = userEvent.setup();
      const { sent } = render({ unprinted: [atZone, atProduct] });

      await screen.findByRole('checkbox', { name: t.table.choose(atProduct.lotNo) });
      await user.click(screen.getByRole('combobox', { name: t.warehouse.label }));

      expect(screen.queryByRole('option', { name: /WH-OUT/u })).toBeNull();
      await user.click(screen.getByRole('option', { name: 'WH-ALT 합성 제품창고' }));

      await waitFor(() => {
        expect(lotsOf()).toEqual([atProduct.lotNo]);
      });
      expect(sent.some((each) => each.search.get('warehouseId') === '52')).toBe(true);
    });

    it('창고 POP 은 창고 칸 없이 늘 단말 창고로 받는다', async () => {
      const { sent } = render({ unprinted: [atZone, atProduct], warehouseId: 51 });

      await screen.findByRole('checkbox', { name: t.table.choose(atZone.lotNo) });

      expect(screen.queryByRole('combobox', { name: t.warehouse.label })).toBeNull();
      expect(lotsOf()).toEqual([atZone.lotNo]);
      expect(
        sent
          .filter((each) => each.path === LIST_PATH)
          .every((each) => each.search.get('warehouseId') === '51'),
      ).toBe(true);
    });

    it('위치순을 고르면 위치 코드 차례로, 위치 없는 LOT 은 맨 뒤에 둔다', async () => {
      const user = userEvent.setup();
      render({ unprinted: [atZone, WIP, atOther] });

      await screen.findByRole('checkbox', { name: t.table.choose(atOther.lotNo) });
      await user.click(screen.getByRole('tab', { name: t.order.location }));

      expect(lotsOf()).toEqual([atOther.lotNo, atZone.lotNo, WIP.lotNo]);
    });
  });
});
