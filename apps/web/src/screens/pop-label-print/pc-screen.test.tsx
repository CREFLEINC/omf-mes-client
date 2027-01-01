import { messages } from '@omf-mes/i18n';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { PopIdentityProvider } from '../../patterns/pop-identity';
import { PuToastHost } from '../../patterns/pop-uniform';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { PRINTED_ISSUE, splitLot } from '../goods-issue-qr/split-fixtures';
import { directLot } from '../pop-direct-lot-label/direct-fixtures';
import { weekPeriod } from '../pop-work-history/period';
import { cartRow, directRow, printLabelStub, splitRow } from './label-fixtures';
import { PcLabelPrint } from './pc-screen';

const t = messages.popLabelPrint;
const issue = messages.goodsIssueQr;
const nav = messages.screenPatterns.pageNav;

const SPLIT = splitLot({ lotId: 3, splitAt: '2026-12-24T03:05:00Z' });
const DIRECT = directLot({ lotId: 8, lotNo: 'SYN-DR-M-0008' });

const packRows = (labelIssue: ReturnType<typeof splitLot>['labelIssue'] = null) =>
  [100, 100, 50].map((qty, index) =>
    splitRow(
      splitLot({ lotId: 31 + index, lotNo: `SYN-PACK-S${String(index + 1)}`, qty, labelIssue }),
      [31, 32, 33],
    ),
  );
const PACKS = packRows();
const packLot = splitLot({ lotId: 31 });
const GROUP_NAME = issue.table.choose(
  `${packLot.goodsIssue?.goodsIssueNo ?? ''} ${packLot.parentLot?.lotNo ?? ''}`,
);

const LIST = 'warehouseId=51&labelState=UNPRINTED&sort=NEWEST&groupSplits=true&page=1&size=100';

afterEach(() => {
  delete window.pop;
});

const setup = ({
  isPrintBroken = false,
  labels = [splitRow(SPLIT), directRow(DIRECT)],
  batches = [],
  holdSiblings,
  holdPrint,
}: {
  isPrintBroken?: boolean;
  labels?: Parameters<typeof printLabelStub>[0];
  batches?: string[];
  holdSiblings?: Promise<void>;
  holdPrint?: () => Promise<void>;
} = {}) => {
  const issued: unknown[] = [];
  const calls: string[] = [];

  window.pop = {
    rendition: {
      save: async () => {
        await holdPrint?.();
        if (isPrintBroken) throw new Error('용지 없음');

        return '/tmp/x.tspl';
      },
    },
  } as unknown as typeof window.pop;

  renderWithProviders(
    <PopIdentityProvider
      value={{
        terminalId: 7,
        processes: null,
        equipment: null,
        workerNo: '900028',
        plantId: 7701,
        warehouseId: 51,
      }}
    >
      <PcLabelPrint />
      <PuToastHost />
    </PopIdentityProvider>,
    {
      fetch: createStubFetch([
        {
          match: (request) => new URL(request.url).pathname.endsWith('/accessible-screens'),
          respond: () => jsonResponse({ screenCodes: ['P-01-02', 'P-06-03'], items: [] }),
        },
        printLabelStub(labels, (search) => {
          calls.push(decodeURIComponent(search.toString()));

          return search.has('lotIds') ? holdSiblings : undefined;
        }),
        {
          match: (request) =>
            new URL(request.url).pathname === '/inventory/stock-direct-registration-lots',
          respond: (request) => {
            const batchNo = new URL(request.url).searchParams.get('batchNo') ?? '';

            return jsonResponse({
              items: [],
              page: { page: 1, size: 1, total: batches.includes(batchNo) ? 1 : 0 },
              unprintedCount: 0,
            });
          },
        },
        {
          match: (request) => new URL(request.url).pathname === '/app/printers',
          respond: () => jsonResponse({ items: [] }),
        },
        {
          match: (request) =>
            new URL(request.url).pathname === '/app/document-issues' && request.method === 'POST',
          respond: async (request) => {
            issued.push(await request.json());

            return jsonResponse(
              {
                items: [
                  {
                    documentIssueLogId: 9000 + issued.length,
                    issueSeq: 1,
                    lotNo: null,
                    printOutcome: 'PENDING',
                  },
                ],
              },
              { status: 201 },
            );
          },
        },
        {
          match: (request) => /:report-print$/u.test(new URL(request.url).pathname),
          respond: () => jsonResponse({}),
        },
      ]),
    },
  );

  return { issued, calls };
};

const pickAll = async () => {
  const user = userEvent.setup();

  await screen.findByRole('checkbox', { name: issue.table.choose(SPLIT.lotNo) });
  await screen.findByRole('checkbox', { name: issue.table.choose(DIRECT.lotNo) });
  await user.click(screen.getByRole('checkbox', { name: issue.pc.pickAll }));

  return user;
};

describe('PC 모드 라벨 출력', () => {
  it('대차 라벨을 골라 대차 한 대에 한 장씩 발행한다', async () => {
    const { issued } = setup({ labels: [cartRow(), cartRow({ pickingCartId: 1002, cartNo: 2 })] });
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('checkbox', {
        name: issue.table.choose(`MIR-20261230-0007 ${t.cart(2)}`),
      }),
    );
    await user.keyboard('{F9}');
    await screen.findByText(t.printed(1));

    expect(issued).toEqual([
      expect.objectContaining({
        documentTypeCode: 'GOODS_ISSUE_QR',
        targets: [{ targetTypeCode: 'PICKING_CART', targetId: 1002 }],
      }),
    ]);
  });

  it('대차 라벨의 QR 을 스캔하면 그 대차를 고른다', async () => {
    setup({ labels: [cartRow()] });
    const user = userEvent.setup();
    const box = await screen.findByRole('checkbox', {
      name: issue.table.choose(`MIR-20261230-0007 ${t.cart(1)}`),
    });

    await user.type(
      screen.getByPlaceholderText(t.search),
      'OMF-CART|1001|PK-20261231-0001|1{Enter}',
    );

    await waitFor(() => {
      expect(box).toBeChecked();
    });
  });

  it('종류가 다른 라벨을 한 목록에서 골라 한 번에 발행한다', async () => {
    const { issued, calls } = setup();
    const user = await pickAll();

    await user.keyboard('{F9}');
    await screen.findByText(t.printed(2));

    expect(issued).toEqual([
      expect.objectContaining({ targets: [expect.objectContaining({ targetId: 3 })] }),
      expect.objectContaining({ targets: [expect.objectContaining({ targetId: 8 })] }),
    ]);
    await waitFor(() => {
      expect(calls).toEqual([LIST, LIST]);
    });
  });

  it('인쇄가 실패하면 다음 종류의 라벨도 발행하지 않는다', async () => {
    const { issued } = setup({ isPrintBroken: true });
    const user = await pickAll();

    await user.keyboard('{F9}');
    await screen.findByText(new RegExp(issue.result.notSent(1).trim(), 'u'));
    await waitFor(() => {
      expect(issued).toHaveLength(1);
    });
  });

  const boxOf = (lotNo: string) =>
    screen.findByRole('checkbox', { name: issue.table.choose(lotNo) });
  it('창고와 위치를 나눠 보이고 위치는 별칭만, 인쇄 여부와 LOT 번호는 일시 뒤에 둔다', async () => {
    setup();
    await boxOf(DIRECT.lotNo);
    const names = screen.getAllByRole('columnheader').map((each) => each.textContent);
    const start = names.indexOf(t.warehouse);

    expect(names.slice(start, start + 5)).toEqual([
      t.warehouse,
      t.location,
      `${t.at} ▼`,
      issue.pc.output,
      t.number,
    ]);
    const cells = (await boxOf(DIRECT.lotNo)).closest('tr')?.cells;
    expect(cells?.[start]).toHaveTextContent(/^WH-SYN$/u);
    expect(cells?.[start + 1]).toHaveTextContent(/^A-01$/u);
  });

  it.each([
    ['SYN1-SYS-WHOLE', '창고 전체'],
    ['SYN1-SYS-STAGING', '적치 대기'],
  ])('별칭이 없는 시스템 위치 %s는 위치 열에 「%s」로 보인다', async (locationCode, name) => {
    const lot = directLot({ locationCode, locationAliasName: null });

    setup({ labels: [directRow(lot)] });
    await boxOf(lot.lotNo);

    expect(screen.getByRole('cell', { name })).toBeInTheDocument();
    expect(screen.queryByText(locationCode)).not.toBeInTheDocument();
  });

  it.each(['MATERIAL', 'PRODUCTION', 'WIP'] as const)(
    '직접 등록 %s 라벨을 고르면 라벨 그림을 미리 보인다',
    async (lotTypeCode) => {
      const lot = directLot({
        lotTypeCode,
        documentTypeCode:
          lotTypeCode === 'MATERIAL' ? 'MATERIAL_LOT_LABEL' : 'PRODUCTION_LOT_LABEL',
      });

      setup({ labels: [directRow(lot)] });
      await userEvent.setup().click(await boxOf(lot.lotNo));

      expect(await screen.findByRole('img', { name: lot.lotNo })).toBeInTheDocument();
    },
  );

  const searchBox = () =>
    screen.getByRole('textbox', { name: messages.popStockInquiry.search.label });
  const targetIds = (issued: unknown[]) =>
    (issued as { targets: { targetId: number }[] }[]).map((each) => each.targets[0]?.targetId);

  it('쪽을 넘겨도 묶은 행에서 고른 라벨을 함께 발행한다', async () => {
    const lotNoOf = (lotId: number) => `SYN-LOT-${String(lotId)}`;
    const { issued, calls } = setup({
      labels: Array.from({ length: 203 }, (_each, index) => {
        const lotId = 1001 + index;

        return splitRow(
          splitLot({
            lotId,
            lotNo: lotNoOf(lotId),
            splitAt: `2026-12-24T03:${String(59 - Math.floor(index / 4)).padStart(2, '0')}:00Z`,
          }),
          [1100, 1101, 1102].includes(lotId) ? [1100, 1101, 1102] : [lotId],
        );
      }),
    });
    const user = userEvent.setup();

    await user.click(await screen.findByRole('checkbox', { name: GROUP_NAME }));
    await screen.findByText(issue.pc.picked(3));
    expect(calls.at(-1)).toBe('warehouseId=51&lotIds=1100,1101,1102&size=200');

    await user.click(screen.getByRole('button', { name: nav.last }));
    await user.click(await boxOf(lotNoOf(1203)));
    expect(screen.getByRole('cell', { name: '201' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: nav.first }));
    expect(await screen.findByRole('checkbox', { name: GROUP_NAME })).toBeChecked();
    await user.keyboard('{F9}');

    await screen.findByText(t.printed(4));
    expect(targetIds(issued).sort()).toEqual([1100, 1101, 1102, 1203]);
    expect(calls).toContain(
      'warehouseId=51&labelState=UNPRINTED&sort=NEWEST&groupSplits=true&page=3&size=100',
    );
  });

  it('스캔한 라벨을 서버에서 찾아 골라 두고, 이어서 스캔한 라벨과 함께 발행한다', async () => {
    const { issued, calls } = setup();
    const user = userEvent.setup();

    await boxOf(SPLIT.lotNo);
    await user.click(screen.getByRole('button', { name: new RegExp(t.kinds.direct, 'u') }));
    await user.click(searchBox());
    await user.paste(SPLIT.lotNo);
    await user.keyboard('{Enter}');
    await screen.findByText(issue.pc.picked(1));
    expect(calls).toContain(`warehouseId=51&code=${SPLIT.lotNo}`);
    await waitFor(() => {
      expect(calls.at(-1)).toContain(`q=${SPLIT.lotNo}`);
    });
    expect(calls.at(-1)).not.toContain('kind=');
    await user.type(searchBox(), `${DIRECT.lotNo}{Enter}`);
    await screen.findByText(issue.pc.picked(2));
    await user.keyboard('{F9}');
    await screen.findByText(t.printed(2));
    expect(targetIds(issued)).toEqual([3, 8]);
  });

  it('화면에 보이는 라벨을 스캔하면 목록을 그대로 두고 고른 뒤 검색 칸을 비운다', async () => {
    const { calls } = setup();
    const user = userEvent.setup();

    await boxOf(SPLIT.lotNo);
    await user.click(searchBox());
    await user.paste(SPLIT.lotNo);
    await user.keyboard('{Enter}');

    await screen.findByText(issue.pc.picked(1));
    expect(await boxOf(SPLIT.lotNo)).toBeChecked();
    expect(searchBox()).toHaveValue('');
    expect(calls).toEqual([LIST, `warehouseId=51&code=${SPLIT.lotNo}`]);
  });

  it('기간 밖에 출력한 라벨을 스캔하면 출력한 날의 출력 완료 목록을 보인다', async () => {
    const old = splitLot({ lotId: 5, lotNo: 'SYN-OLD-0005', labelIssue: PRINTED_ISSUE });
    const { calls } = setup({ labels: [splitRow(SPLIT), splitRow(old)] });
    const user = userEvent.setup();

    await boxOf(SPLIT.lotNo);
    await user.type(searchBox(), `${old.lotNo}{Enter}`);

    expect(await boxOf(old.lotNo)).not.toBeChecked();
    await waitFor(() => {
      expect(calls.at(-1)).toBe(
        `warehouseId=51&labelState=PRINTED&dateFrom=2026-11-17&dateTo=2026-11-17&q=${old.lotNo}&sort=NEWEST&groupSplits=true&page=1&size=100`,
      );
    });
  });

  it('등록 묶음 번호를 스캔하면 그 묶음의 직접 등록 라벨만 받고, 없는 번호는 알린다', async () => {
    const { calls } = setup({ batches: ['SYN-BATCH-1'] });
    const user = userEvent.setup();

    await boxOf(SPLIT.lotNo);
    await user.type(searchBox(), 'SYN-NONE{Enter}');
    expect(await screen.findByText(t.notFound('SYN-NONE'))).toBeInTheDocument();
    expect(searchBox()).toHaveValue('');

    await user.type(searchBox(), 'SYN-BATCH-1{Enter}');
    await waitFor(() => {
      expect(calls.at(-1)).toBe(
        'warehouseId=51&labelState=UNPRINTED&kind=DIRECT&batchNo=SYN-BATCH-1&sort=PLACE&groupSplits=true&page=1&size=100',
      );
    });
  });

  it('검색어에 맞는 라벨이 출력 완료 쪽에만 있으면 그 목록으로 바로 갈 수 있다', async () => {
    const recent = splitLot({
      lotId: 6,
      lotNo: 'SYN-RECENT-0006',
      labelIssue: { ...PRINTED_ISSUE, lastIssuedAt: new Date().toISOString() },
    });
    const { calls } = setup({ labels: [splitRow(SPLIT), splitRow(recent)] });
    const user = userEvent.setup();
    const { from, to } = weekPeriod();

    await boxOf(SPLIT.lotNo);
    await user.type(searchBox(), 'RECENT');
    await user.click(
      await screen.findByRole('button', { name: issue.pc.showIn(issue.pc.states.PRINTED) }),
    );
    expect(await boxOf(recent.lotNo)).toBeInTheDocument();
    expect(calls.slice(-2)).toEqual([
      `warehouseId=51&labelState=UNPRINTED&q=RECENT&otherDateFrom=${from}&otherDateTo=${to}&sort=NEWEST&groupSplits=true&page=1&size=100`,
      `warehouseId=51&labelState=PRINTED&dateFrom=${from}&dateTo=${to}&q=RECENT&sort=NEWEST&groupSplits=true&page=1&size=100`,
    ]);
  });

  it('같은 출고에서 같은 LOT을 나눈 소포장은 한 행으로 보이고, 고르면 라벨을 모두 발행한다', async () => {
    let release = (): void => undefined;
    const holdSiblings = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { issued } = setup({ labels: PACKS, holdSiblings });
    const user = userEvent.setup();
    const box = await screen.findByRole('checkbox', { name: GROUP_NAME });
    const row = box.closest('tr');

    expect(screen.getAllByRole('checkbox', { name: /SYN/u })).toHaveLength(1);
    expect(row).toHaveTextContent(t.sheetCount(3));
    expect(row).toHaveTextContent('250');

    await user.click(box);
    await user.keyboard('{F9}');
    expect(issued).toHaveLength(0);
    release();
    await screen.findByText(issue.pc.picked(3));
    expect(box).toBeChecked();

    await user.keyboard('{F9}');
    await screen.findByText(t.printed(3));
    expect(targetIds(issued)).toEqual([31, 32, 33]);
  });

  it('소포장을 묶은 행을 다시 누르면 고른 라벨을 모두 푼다', async () => {
    setup({ labels: PACKS });
    const user = userEvent.setup();
    const box = await screen.findByRole('checkbox', { name: GROUP_NAME });

    await user.click(box);
    await screen.findByText(issue.pc.picked(3));
    await user.click(box);

    expect(box).not.toBeChecked();
    expect(screen.queryByText(issue.pc.picked(3))).not.toBeInTheDocument();
  });

  it('인쇄 완료 목록에서 소포장 하나를 스캔하면 그 한 장만 고른다', async () => {
    const lastIssuedAt = new Date().toISOString();

    setup({
      labels: packRows({ ...PRINTED_ISSUE, lastIssuedAt }),
    });
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: issue.pc.states.PRINTED }));
    const box = await screen.findByRole('checkbox', { name: GROUP_NAME });
    await user.type(searchBox(), 'SYN-PACK-S2{Enter}');

    await screen.findByText(issue.pc.picked(1));
    expect(box).not.toBeChecked();
  });

  const startHeldPrint = async () => {
    const releases: (() => void)[] = [];
    const { issued } = setup({
      labels: PACKS,
      holdPrint: () =>
        new Promise((resolve) => {
          releases.push(resolve);
        }),
    });
    const user = userEvent.setup();

    await user.click(await screen.findByRole('checkbox', { name: GROUP_NAME }));
    await screen.findByText(issue.pc.picked(3));
    await user.keyboard('{F9}');
    await waitFor(() => {
      expect(releases).toHaveLength(1);
    });

    return { user, issued, releases };
  };

  it('일시정지하면 다음 라벨부터 멈추고, 계속 인쇄를 누르면 남은 라벨을 이어서 발행한다', async () => {
    const { user, issued, releases } = await startHeldPrint();

    await user.click(screen.getByRole('button', { name: t.pause }));
    releases[0]?.();
    await screen.findByText(t.paused(1, 3));
    expect(issued).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: t.resume }));
    for (const index of [1, 2]) {
      await waitFor(() => {
        expect(releases).toHaveLength(index + 1);
      });
      releases[index]?.();
    }

    await screen.findByText(t.printed(3));
    expect(targetIds(issued)).toEqual([31, 32, 33]);
  });

  it.each([false, true])(
    '인쇄를 취소하면 남은 라벨은 발행하지 않는다 (일시정지한 뒤: %s)',
    async (isPausedFirst) => {
      const { user, issued, releases } = await startHeldPrint();

      if (isPausedFirst) await user.click(screen.getByRole('button', { name: t.pause }));
      await user.click(screen.getByRole('button', { name: t.cancel }));
      releases[0]?.();

      expect(
        await screen.findByText(`${t.printed(1)}${issue.result.notSent(2)}`),
      ).toBeInTheDocument();
      expect(targetIds(issued)).toEqual([31]);
      expect(screen.queryByRole('button', { name: t.cancel })).not.toBeInTheDocument();
    },
  );
});
