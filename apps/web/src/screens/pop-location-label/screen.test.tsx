import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { PuToastHost } from '../../patterns/pop-uniform';
import { PopLocationLabelScreen } from './screen';

const t = messages.popLocationLabel;

/** 사번을 갖춘 정상 진입. 값은 지어낸 것이다. */
const ENTRY_ROUTE = '/pop/location-label?workerNo=3391';

const pathOf = (request: Request): string => new URL(request.url).pathname;

const WAREHOUSE = {
  warehouseId: 7,
  plantId: 1,
  warehouseCode: 'S230',
  warehouseName: '자재창고',
  warehouseTypeCode: 'MATERIAL',
  isExternal: false,
  isDefect: false,
  isActive: true,
};

/*
 * ⚠ `locationId` 와 `locationCode` 를 «닮지 않게» 둔다. 코드에서 식별자를 유추하는 잘못을
 *   테스트가 잡아내야 한다 — 실 데이터에서 둘은 전혀 다른 축이다.
 */
const location = (locationId: number, locationCode: string, isActive = true) => ({
  locationId,
  warehouseId: 7,
  parentLocationId: null,
  locationCode,
  locationName: `${locationCode} NAME`,
  isActive,
  aliasName: locationCode === 'S230-01' ? '입구 선반' : null,
});

const LOCATIONS = [
  location(41, 'S230-01'),
  location(42, 'S230-02'),
  location(43, 'S230-03', false),
];

const issuedRecord = (documentIssueLogId: number, targetId: number, issueSeq: number) => ({
  documentIssueLogId,
  documentTypeCode: 'LOCATION_LABEL',
  target: { targetTypeCode: 'LOCATION', targetId },
  issueSeq,
  issuedBy: 1,
  issuedByName: '샘플 작업자',
  issuedAt: '2026-09-16T01:00:00Z',
  printOutcome: 'PENDING',
});

interface Options {
  /** 위치별 발행 횟수. 없는 위치는 요약에서 빠진다(=아직 안 찍었다). */
  issueCounts?: Record<number, number>;
  /** 프린터 목록. 기본은 1건 */
  printers?: unknown[];
  /** 발행 요청을 담아 둔다 */
  writes?: Request[];
  /** 인쇄 결과 보고 요청을 담아 둔다 */
  reports?: Request[];
  /** 렌디션 조회 요청을 담아 둔다 — 건별로 나가는지 검사한다 */
  renditionCalls?: string[];
  /** 렌디션 조회가 실패하는 경우 — 인쇄 실패로 이어져야 한다 */
  renditionFails?: boolean;
  /** 발행 이력 요약 조회가 실패하는 경우 — 발행이 막히고 사유가 보여야 한다 */
  summaryFails?: boolean;
  /** 위치 목록을 바꾼다 — 서버 한 쪽(50건 묶음) 시험용. */
  locations?: ReturnType<typeof location>[];
  /** 위치 조회 요청을 담아 둔다 */
  locationCalls?: URLSearchParams[];
}

const routes = (options: Options): StubRoute[] => [
  {
    match: (request) => pathOf(request) === '/mdm/warehouses',
    respond: () => jsonResponse({ items: [WAREHOUSE], page: { total: 1 } }),
  },
  {
    match: (request) => pathOf(request) === '/mdm/locations',
    respond: (request) => {
      const search = new URL(request.url).searchParams;
      /* 서버처럼 `includeInactive` 가 참이 아니면 사용 중인 위치만 낸다. */
      const all = (options.locations ?? LOCATIONS).filter(
        (each) => search.get('includeInactive') === 'true' || each.isActive,
      );
      const page = Number(search.get('page') ?? '1');
      const size = Number(search.get('size') ?? '50');

      options.locationCalls?.push(search);

      return jsonResponse({
        items: all.slice((page - 1) * size, page * size),
        page: { total: all.length },
      });
    },
  },
  {
    match: (request) => pathOf(request) === '/app/printers',
    respond: () =>
      jsonResponse({
        items: options.printers ?? [
          {
            printerName: 'label-a',
            displayName: '샘플 라벨 프린터 A',
            status: 'READY',
            statusMessage: '대기 중',
            isDefault: true,
            supportedDocumentTypeCodes: ['LOCATION_LABEL'],
          },
        ],
      }),
  },
  {
    match: (request) => pathOf(request) === '/mdm/code-values',
    respond: () =>
      jsonResponse({
        items: [
          {
            codeValueId: 1,
            code: 'DAMAGED',
            codeName: '라벨 훼손',
            displayOrder: 1,
            isActive: true,
          },
          { codeValueId: 2, code: 'LOST', codeName: '라벨 분실', displayOrder: 2, isActive: true },
        ],
      }),
  },
  {
    match: (request) => pathOf(request) === '/app/document-issues/summary',
    respond: (request) => {
      if (options.summaryFails === true) {
        return jsonResponse({ message: '조회 실패' }, { status: 500 });
      }

      const targetIds = new URL(request.url).searchParams.getAll('targetIds').map(Number);

      return jsonResponse({
        items: targetIds.map((targetId) => ({
          targetTypeCode: 'LOCATION',
          targetId,
          issueCount: options.issueCounts?.[targetId] ?? 0,
          lastIssueSeq: options.issueCounts?.[targetId] ?? 0,
        })),
      });
    },
  },
  {
    match: (request) => pathOf(request) === '/app/document-issues' && request.method === 'POST',
    respond: async (request) => {
      options.writes?.push(request.clone());
      const body = (await request.clone().json()) as { targets: { targetId: number }[] };

      return jsonResponse(
        {
          items: body.targets.map((target, index) =>
            issuedRecord(
              7000 + index,
              target.targetId,
              (options.issueCounts?.[target.targetId] ?? 0) + 1,
            ),
          ),
          issuedCount: body.targets.length,
        },
        { status: 201 },
      );
    },
  },
  {
    match: (request) => /\/app\/document-issues\/\d+\/rendition$/u.test(pathOf(request)),
    respond: (request) => {
      options.renditionCalls?.push(request.url);

      if (options.renditionFails === true) {
        return jsonResponse({ message: '그리지 못했습니다' }, { status: 500 });
      }

      return new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: { 'Content-Type': 'application/octet-stream' },
      });
    },
  },
  {
    match: (request) => pathOf(request).endsWith(':report-print'),
    respond: (request) => {
      options.reports?.push(request.clone());

      return jsonResponse({ ok: true });
    },
  },
];

const renderScreen = (options: Options = {}) =>
  renderWithProviders(
    <>
      <PopLocationLabelScreen />
      <PuToastHost />
    </>,
    {
      route: ENTRY_ROUTE,
      fetch: createStubFetch(routes(options)),
    },
  );

/** 셸 인쇄 통로를 세운다. 실기에서는 preload 가 `window.pop` 을 심는다. */
const installPrintBridge = (save: (...args: unknown[]) => Promise<string>) => {
  (globalThis as { pop?: unknown }).pop = { rendition: { save } };
};

afterEach(() => {
  delete (globalThis as { pop?: unknown }).pop;
  vi.restoreAllMocks();
});

const chooseWarehouse = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: /S230/u }));
};

const chooseLocation = async (user: ReturnType<typeof userEvent.setup>, locationCode: string) => {
  await user.click(await screen.findByRole('checkbox', { name: t.location.choose(locationCode) }));
};

/**
 * 발행 단추가 열릴 때까지 기다렸다가 누른다.
 *
 * ⚠ **고른 직후에는 잠겨 있다** — 회차를 모르는 채 보내면 사유가 빠져 전건이 실패하므로,
 *   화면이 발행 이력 요약을 받을 때까지 단추를 열지 않는다. 기다리지 않고 누르면 **아무 일도
 *   일어나지 않은 것**을 시험이 「보내지 않았다」로 잘못 읽는다.
 */
const clickIssue = async (user: ReturnType<typeof userEvent.setup>) => {
  /* 고른 수가 단추 이름에 붙는다 — 「라벨 N장 발행」. */
  const button = await screen.findByRole('button', { name: /^라벨 \d+장 발행$/u });

  await waitFor(() => {
    expect(button).toBeEnabled();
  });

  await user.click(button);
};

describe('P-06-01 창고 적재 위치 라벨 발행', () => {
  it('처음 찍는 자리는 사유를 묻지 않고 발행하고, 셸로 라벨을 보낸 뒤 결과를 보고한다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];
    const reports: Request[] = [];
    const renditionCalls: string[] = [];
    const save = vi.fn().mockResolvedValue('/tmp/label.tspl');
    installPrintBridge(save);

    renderScreen({ writes, reports, renditionCalls });

    await chooseWarehouse(user);
    await chooseLocation(user, 'S230-01');
    await clickIssue(user);

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });

    /*
     * ⛔ **첫 발행에 재발행 사유가 실리면 안 된다** — 서버는 회차 2 이상인 기록에만 이 값을
     *    남기므로, 붙여 보내면 이력이 거짓이 된다. `toEqual` 이라 여분의 칸도 잡힌다.
     */
    await expect(writes[0]?.clone().json()).resolves.toEqual({
      documentTypeCode: 'LOCATION_LABEL',
      targets: [{ targetTypeCode: 'LOCATION', targetId: 41 }],
      printerName: 'label-a',
    });

    /*
     * 발행 기록 1건 = 인쇄 1번 = 보고 1번. ⭐ 서버 렌디션은 부르지 않는다 — 100 × 60 mm 좌표라
     * 80 × 30 mm 라벨지에 맞지 않아 POP 이 직접 짠다(#1344).
     */
    await waitFor(() => {
      expect(save).toHaveBeenCalledTimes(1);
    });
    expect(renditionCalls).toHaveLength(0);
    await waitFor(() => {
      expect(reports).toHaveLength(1);
    });
    await expect(reports[0]?.clone().json()).resolves.toEqual({ outcome: 'SUCCEEDED' });
    expect(await screen.findByText(t.print.printed(1))).toBeInTheDocument();
  });

  it('이미 찍은 자리가 섞이면 사유를 받은 뒤에야 발행한다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];
    installPrintBridge(vi.fn().mockResolvedValue('/tmp/label.tspl'));

    renderScreen({ writes, issueCounts: { 42: 2 } });

    await chooseWarehouse(user);
    await chooseLocation(user, 'S230-02');
    await clickIssue(user);

    /* 사유를 받기 전에는 한 건도 나가지 않는다 — 나가면 전건이 422 로 실패한다. */
    expect(await screen.findByText(t.reissue.notice(1))).toBeInTheDocument();
    expect(writes).toHaveLength(0);

    await user.click(await screen.findByRole('radio', { name: '라벨 훼손' }));
    await user.click(await screen.findByRole('button', { name: t.reissue.confirm }));

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    await expect(writes[0]?.clone().json()).resolves.toMatchObject({
      reissueReasonCode: 'DAMAGED',
    });
  });

  it('한 건이 인쇄에 실패해도 나머지를 계속 찍고, 실패한 자리를 위치 코드로 짚는다', async () => {
    const user = userEvent.setup();
    const reports: Request[] = [];
    /* 첫 건만 실패시킨다 — 「건별 실패가 정상」이 지켜지는지 잰다. */
    const save = vi
      .fn()
      .mockRejectedValueOnce(new Error('프린터를 찾을 수 없습니다'))
      .mockResolvedValue('/tmp/label.tspl');
    installPrintBridge(save);

    renderScreen({ reports });

    await chooseWarehouse(user);
    await chooseLocation(user, 'S230-01');
    await chooseLocation(user, 'S230-02');
    await clickIssue(user);

    await waitFor(() => {
      expect(save).toHaveBeenCalledTimes(2);
    });

    expect(await screen.findByText(t.print.summary(1, 1))).toBeInTheDocument();
    expect(
      await screen.findByText(t.print.failedAt('S230-01', '프린터를 찾을 수 없습니다')),
    ).toBeInTheDocument();

    /* 실패도 보고한다 — 찍히지 않았다는 사실이 서버에 남아야 재발행 사유가 선다. */
    await waitFor(() => {
      expect(reports).toHaveLength(2);
    });
    await expect(reports[0]?.clone().json()).resolves.toMatchObject({ outcome: 'FAILED' });
  });

  it('인쇄 통로가 없으면 발행만 하고, 인쇄했다고 말하지 않는다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];
    const reports: Request[] = [];
    const renditionCalls: string[] = [];

    /* 통로를 세우지 않는다 — 관리웹 브라우저에서 이 화면을 연 상황이다. */
    renderScreen({ writes, reports, renditionCalls });

    await chooseWarehouse(user);
    await chooseLocation(user, 'S230-01');
    await clickIssue(user);

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });

    /*
     * ⛔ **통로가 없으면 그리지도 보고하지도 않는다.** 받아 봐야 버릴 바이트이고, 보고하면
     *    나오지 않은 라벨이 나온 것으로 남는다(공유계약 F-6).
     */
    expect(renditionCalls).toHaveLength(0);
    expect(reports).toHaveLength(0);
    expect(await screen.findByText(t.print.noBridge)).toBeInTheDocument();
  });

  it('작은 용지 50 × 30 mm TSPL 을 tspl 형식으로 보내고, QR 에는 위치 코드만 싣는다', async () => {
    const user = userEvent.setup();
    const save = vi.fn().mockResolvedValue('/tmp/label.tspl');
    installPrintBridge(save);

    renderScreen({});

    await chooseWarehouse(user);
    await chooseLocation(user, 'S230-02');
    await clickIssue(user);

    await waitFor(() => {
      expect(save).toHaveBeenCalledTimes(1);
    });

    const [bytes, , , format] = save.mock.calls[0] as [Uint8Array, string, string, string];
    const command = new TextDecoder().decode(bytes);

    /* ⛔ 형식은 바이트가 정한다 — 셸이 고른 형식을 따라가면 TSPL 이 그림으로 저장된다. */
    expect(format).toBe('tspl');
    expect(command).toContain('SIZE 50 mm,30 mm');
    /* 별칭이 없는 위치 — 코드가 큰 줄, 끝 줄은 창고와 회차. 위치명은 싣지 않는다. */
    expect(command).toContain('"S230-02"');
    expect(command).toContain('"WH S230"');
    expect(command).toContain('"#1"');
    expect(command).not.toContain('NAME');
    expect(command).toMatch(/QRCODE [^\r\n]*,"S230-02"\r\n/u);
  });

  it('별칭이 있으면 별칭을 첫 줄에 크게, 위치 코드는 그 아래 작게 찍는다', async () => {
    const user = userEvent.setup();
    const save = vi.fn().mockResolvedValue('/tmp/label.tspl');
    installPrintBridge(save);

    renderScreen({});

    await chooseWarehouse(user);
    await chooseLocation(user, 'S230-01');
    await clickIssue(user);

    await waitFor(() => {
      expect(save).toHaveBeenCalledTimes(1);
    });

    const [bytes] = save.mock.calls[0] as [Uint8Array];
    const lines = [
      ...new TextDecoder().decode(bytes).matchAll(/^TEXT \d+,\d+,"0",0,(\d+),\d+,"([^"]*)"\r$/gmu),
    ].map((match) => ({ point: Number(match[1]), content: match[2] }));

    /* jsdom 에는 Canvas 가 없어 한글 별칭은 결정 17 대로 ? 로 찍힌다 — 자리와 크기만 본다. */
    const alias = lines.find((line) => line.content === '?? ??');
    const code = lines.find((line) => line.content === 'S230-01');

    expect(lines.map((line) => line.content)).toEqual(
      expect.arrayContaining(['LOCATION', '?? ??', 'S230-01', 'WH S230', '#1']),
    );
    expect(alias?.point).toBeGreaterThan(code?.point ?? 0);
  });

  it('발행 이력을 못 물으면 사유와 다시 시도를 보이고, 발행을 열지 않는다', async () => {
    const user = userEvent.setup();
    renderScreen({ summaryFails: true });

    await chooseWarehouse(user);
    await chooseLocation(user, 'S230-01');

    /*
     * ⛔ **조용히 잠그지 않는다.** 사유가 없으면 작업자는 고른 자리를 앞에 두고 죽은 단추만
     *    누른다 — 기다려도 풀리지 않는 상태다.
     */
    expect(await screen.findByText(t.issue.summaryFailed)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: t.issue.retrySummary })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.issue.actionCount(1) })).toBeDisabled();
  });

  it('서버 렌디션이 실패해도 라벨은 찍힌다 — 렌디션을 부르지 않는다', async () => {
    const user = userEvent.setup();
    const reports: Request[] = [];
    const save = vi.fn().mockResolvedValue('/tmp/label.tspl');
    installPrintBridge(save);

    renderScreen({ reports, renditionFails: true });

    await chooseWarehouse(user);
    await chooseLocation(user, 'S230-01');
    await clickIssue(user);

    await waitFor(() => {
      expect(reports).toHaveLength(1);
    });
    expect(save).toHaveBeenCalledTimes(1);
    await expect(reports[0]?.clone().json()).resolves.toEqual({ outcome: 'SUCCEEDED' });
    expect(await screen.findByText(t.print.printed(1))).toBeInTheDocument();
  });

  it('고른 창고를 한 번 더 누르면 선택이 풀리고 창고를 고르라는 안내로 돌아간다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await chooseWarehouse(user);
    const row = screen.getByRole('button', { name: /S230/u });
    expect(row).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByText('S230-01')).toBeInTheDocument();

    await user.click(row);
    expect(row).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByText('S230-01')).toBeNull();
    expect(screen.getByText(t.location.awaitingWarehouse)).toBeInTheDocument();
  });

  /* 세 번째 열은 「상태」 — 모든 줄에 사용 여부를 적는다(사용자 지시 2026-09-18 · omf-all-around#11). */
  it('상태 열에 사용·미사용을 모든 줄에 적는다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await chooseWarehouse(user);
    await user.click(await screen.findByRole('tab', { name: t.location.usage.all }));
    await screen.findByText('S230-03');

    expect(await screen.findByRole('columnheader', { name: '상태' })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: '발행' })).not.toBeInTheDocument();

    const stateOf = (locationCode: string): string | undefined => {
      const row = screen.getByText(locationCode).closest('tr');
      return row?.querySelectorAll('td')[4]?.textContent ?? undefined;
    };

    expect(stateOf('S230-01')).toBe('사용');
    expect(stateOf('S230-02')).toBe('사용');
    expect(stateOf('S230-03')).toBe('미사용');
  });

  /* 사용 여부 보기(사용자 결정 2026-12-10) — 처음엔 사용만, 미사용은 미사용만, 전체는 모두. 바꾸면 고른 자리가 풀린다. */
  it('사용 여부 구분 단추로 미사용 위치를 숨기거나 따로 본다', async () => {
    const user = userEvent.setup();
    const locationCalls: URLSearchParams[] = [];
    renderScreen({ locationCalls });

    await chooseWarehouse(user);
    await screen.findByText('S230-01');

    expect(screen.getByRole('tab', { name: t.location.usage.active })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(locationCalls[0]?.get('includeInactive')).toBe('false');
    expect(screen.getByText('S230-02')).toBeInTheDocument();
    expect(screen.queryByText('S230-03')).not.toBeInTheDocument();

    await chooseLocation(user, 'S230-01');
    await user.click(screen.getByRole('tab', { name: t.location.usage.inactive }));

    await screen.findByText('S230-03');
    expect(screen.queryByText('S230-01')).not.toBeInTheDocument();
    expect(screen.queryByText('S230-02')).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: t.location.choose('S230-03') })).toHaveAttribute(
      'aria-checked',
      'false',
    );
    expect(screen.getByRole('button', { name: t.issue.action })).toBeDisabled();

    await user.click(screen.getByRole('tab', { name: t.location.usage.all }));

    await screen.findByText('S230-01');
    expect(screen.getByText('S230-02')).toBeInTheDocument();
    expect(screen.getByText('S230-03')).toBeInTheDocument();
    expect(locationCalls.at(-1)?.get('includeInactive')).toBe('true');
  });

  it('미사용 위치가 없으면 미사용 보기에서 그렇다고 알린다', async () => {
    const user = userEvent.setup();
    renderScreen({ locations: [location(41, 'S230-01'), location(42, 'S230-02')] });

    await chooseWarehouse(user);
    await screen.findByText('S230-01');
    await user.click(screen.getByRole('tab', { name: t.location.usage.inactive }));

    expect(await screen.findByText(t.location.emptyInactive)).toBeInTheDocument();
  });

  /* 위치명 옆에 별칭 열(`aliasName`) — 없으면 「–」(사용자 지시 2026-11-19). */
  it('별칭 열에 위치 별칭을 적는다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await chooseWarehouse(user);

    expect(
      await screen.findByRole('columnheader', { name: t.location.columnAlias }),
    ).toBeInTheDocument();
    const aliasOf = (locationCode: string): string | undefined =>
      screen.getByText(locationCode).closest('tr')?.querySelectorAll('td')[3]?.textContent ??
      undefined;

    expect(aliasOf('S230-01')).toBe('입구 선반');
    expect(aliasOf('S230-02')).toBe('–');
  });

  /*
   * 「등록된 프린터가 없다」 띠는 두지 않고, 본문에 프린터 칸도 두지 않는다 — 프린터는 공통 메뉴 맨 위 줄
   * 프린터 칩이 «프린터 미연결»로 말한다(#291 · 사용자 지시 2026-11-17).
   */
  it('프린터가 없으면 맨 위 줄 프린터 칩이 미연결이라 말하고, 본문에 프린터 칸은 없다', async () => {
    renderScreen({ printers: [] });

    /* 맨 위 줄은 아이콘 + 점만 보인다(사용자 지시 2026-12-04) — 「미연결」은 힌트로 남는다. */
    expect(
      await screen.findByTitle(messages.productionResult.flow.work.printerNone),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('combobox', { name: messages.popLocationLabel.printer.label }),
    ).toBeNull();
    expect(screen.queryByText(/등록된 프린터가 없습니다/u)).not.toBeInTheDocument();
  });

  it('사번이 없으면 발행을 열지 않는다', async () => {
    renderWithProviders(<PopLocationLabelScreen />, {
      route: '/pop/location-label',
      fetch: createStubFetch(routes({})),
    });

    expect(await screen.findByText(messages.popChrome.workerMissing)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.issue.action })).toBeDisabled();
  });

  /*
   * 서버에서는 전처럼 50건 묶음으로 받고 화면에서 쪽으로 나눈다. 「전체 선택」은 받은 묶음 50건을 모두 고른다 —
   * 한 화면 쪽(표 높이)만 고르면 많이 뽑는 일이 불편해진다(main 결정 #295).
   */
  it('전체 선택은 받은 50건 묶음을 모두 고르고, 다음 묶음에서 다시 누르면 더해진다', async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 60 }, (_, index) =>
      location(1000 + index, `S230-${String(index + 1).padStart(3, '0')}`),
    );
    const locationCalls: URLSearchParams[] = [];
    renderScreen({ locations: many, locationCalls });

    await chooseWarehouse(user);
    await screen.findByRole('checkbox', { name: t.location.choose('S230-001') });

    expect(locationCalls[0]?.get('size')).toBe('50');
    expect(locationCalls[0]?.get('page')).toBe('1');
    /* 한 화면 쪽에는 표 높이만큼만(시험 환경 기본 5줄) 보인다. */
    expect(screen.getAllByRole('checkbox')).toHaveLength(5);

    await user.click(screen.getByRole('button', { name: t.location.selectAll(50) }));
    expect(screen.getByRole('button', { name: t.issue.actionCount(50) })).toBeInTheDocument();

    /* 마지막 화면 쪽으로 가면 다음 묶음(51~60)을 받는다 — 쪽 번호는 전체 기준 하나다. */
    await user.click(screen.getByRole('button', { name: messages.popUniform.pager.next }));
    for (let index = 0; index < 9; index += 1) {
      await user.click(screen.getByRole('button', { name: messages.popUniform.pager.next }));
    }
    await screen.findByRole('checkbox', { name: t.location.choose('S230-051') });
    expect(locationCalls.some((each) => each.get('page') === '2')).toBe(true);

    await user.click(screen.getByRole('button', { name: t.location.selectAll(10) }));
    expect(screen.getByRole('button', { name: t.issue.actionCount(60) })).toBeInTheDocument();
  });
});
