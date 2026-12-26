import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { PopIdentityProvider, type PopIdentity } from '../../patterns/pop-identity';
import { PuToastHost } from '../../patterns/pop-uniform';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { directRow, printLabelStub } from '../pop-label-print/label-fixtures';
import { FAILED_ISSUE, PRINTED_ISSUE, directLot } from './direct-fixtures';
import type { DirectRegistrationLot } from './direct-lots';
import { PopDirectLotLabelScreen } from './screen';

const t = messages.popDirectLotLabel;
const PLANT_ID = 7701;
const LIST_PATH = '/inventory/stock-direct-registration-lots';
const PC_LIST_PATH = '/logistics/print-labels';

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
    printLabelStub(unprinted.map(directRow), (search) => {
      sent.push({ path: PC_LIST_PATH, search, body: null });
    }),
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
const issues = (sent: Sent[]) =>
  sent.filter((each) => each.path === '/app/document-issues').map((each) => each.body);

describe('P-06-03 직접 등록 LOT 라벨', () => {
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

  describe('PC 모드', () => {
    const renderPc = () =>
      render({
        unprinted: [MATERIAL, directLot({ lotId: 5, lotNo: 'SYN-DR-M-0005' })],
        warehouseId: 51,
      });

    it('방향키와 스페이스로 고른 LOT 을 F9 로 찍는다', async () => {
      const user = userEvent.setup();
      shellPrints();
      const { sent } = renderPc();

      await loaded();
      await user.keyboard('{ArrowDown}{ArrowDown} {F9}');

      await waitFor(() => {
        expect(issues(sent)).toEqual([
          expect.objectContaining({
            documentTypeCode: 'MATERIAL_LOT_LABEL',
            targets: [expect.objectContaining({ targetId: 5 })],
          }),
        ]);
      });
    });

    it('고른 LOT 이 없으면 F9 로 찍지 않는다', async () => {
      const user = userEvent.setup();
      shellPrints();
      const { sent } = renderPc();

      await loaded();
      await user.keyboard('{F9}');

      expect(issues(sent)).toEqual([]);
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('스캔한 LOT 은 고르고, 품목코드로 찾은 줄은 조회 뒤에도 남는다', async () => {
      const user = userEvent.setup();
      renderPc();

      await loaded();
      const input = screen.getByRole('textbox', { name: messages.popStockInquiry.search.label });
      await user.type(input, 'SYN-DR-M-0005{Enter}');
      await waitFor(() => {
        expect((checkbox('SYN-DR-M-0005') as HTMLInputElement).checked).toBe(true);
      });

      await user.type(input, 'SYN-ITEM-M{Enter}');
      await waitFor(() => {
        expect(screen.queryByRole('alert')).toBeNull();
      });
      expect((input as HTMLInputElement).value).toBe('SYN-ITEM-M');
      expect(checkbox('SYN-DR-M-0005')).toBeTruthy();
    });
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
        .getAllByRole('checkbox', { name: / 선택$/u })
        .map((box) => box.getAttribute('aria-label')?.replace(' 선택', ''));

    it('위치 라벨을 스캔하면 그 위치와 하위 위치의 LOT 만 서버에서 받고, 해제하면 돌아온다', async () => {
      const user = userEvent.setup();
      const { sent } = render({ unprinted: [atZone, atOther] });

      await screen.findByRole('checkbox', { name: t.table.choose(atOther.lotNo) });
      await user.type(screen.getByRole('textbox', { name: t.search.label }), 'WH-SYN-Z01{Enter}');

      expect(await screen.findByText(t.search.locationFiltered('K 구역'))).toBeInTheDocument();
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
        expect(lotsOf()).toEqual([atProduct.lotNo, atOther.lotNo]);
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
      const { sent } = render({ unprinted: [atZone], warehouseId: 51 });

      await screen.findByRole('checkbox', { name: t.table.choose(atZone.lotNo) });

      expect(screen.queryByRole('combobox', { name: t.warehouse.label })).toBeNull();
      expect(
        sent
          .filter((each) => each.path === PC_LIST_PATH)
          .map((each) => each.search.get('warehouseId')),
      ).toEqual(['51']);
    });
  });
});
