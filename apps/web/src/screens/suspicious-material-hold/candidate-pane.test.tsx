import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import type { SelectedLotSnapshot } from './candidate-model';
import { SuspiciousMaterialCandidatePane } from './candidate-pane';
import { SessionProvider } from '../../patterns/session';

type Lot = components['schemas']['LotQualityStatus'];
const LOTS = '/quality/lot-statuses';
const lot = (id: number, overrides: Partial<Lot> = {}): Lot => ({
  lotId: id,
  lotNo: `SYN-LOT-${String(id)}`,
  inboundLotId: null,
  inboundLotNo: null,
  itemId: 801001,
  lotStatusCode: 'INSPECTION_PENDING',
  versionNo: id,
  warehouseId: 802001,
  locationId: 803001,
  onHandQty: 25,
  uomId: 804001,
  fullyHeld: false,
  latestTransitionAt: '2026-08-25T09:00:00+09:00',
  ...overrides,
});
const page = (items: Lot[], current = 1, total = items.length) => ({
  items,
  page: { page: current, size: 10, total },
});
const references = (path: string): unknown => {
  const entries: Record<string, unknown> = {
    '/mdm/items': { itemId: 801001, itemCode: 'SYN', itemName: '품목' },
    '/mdm/warehouses': {
      warehouseId: 802001,
      warehouseCode: 'WH',
      warehouseName: '창고',
    },
    '/mdm/code-values': {
      code: 'INSPECTION_PENDING',
      codeName: '검사 대기',
    },
    '/mdm/uoms': { uomId: 804001, uomCode: 'SYN-EA', uomName: '합성 단위' },
    '/mdm/locations': {
      locationId: 803001,
      locationCode: 'LOC',
      locationName: '위치',
      isActive: true,
    },
  };
  /* 품목 이름은 보이는 행의 품목 상세로 푼다 — 품목 목록 첫 쪽에 없는 품목(801002)도 상세는 답한다. */
  const detail = /^\/mdm\/items\/(\d+)$/.exec(path);
  if (detail !== null)
    return {
      item: {
        itemId: Number(detail[1]),
        itemCode: `SYN-${detail[1]!}`,
        itemName: '상세 품목',
        isActive: true,
      },
    };
  return entries[path] === undefined
    ? undefined
    : { items: [entries[path]], page: { page: 1, size: 50, total: 1 } };
};
const Harness = () => {
  const [selection, setSelection] = useState<SelectedLotSnapshot[]>([]);
  return (
    <SuspiciousMaterialCandidatePane
      isLocked={false}
      selection={selection}
      onSelectionChange={setSelection}
      detail={null}
    />
  );
};
type LotResponder = (request: Request, call: number) => Response | Promise<Response>;
const renderPane = (respond: LotResponder) => {
  const urls: URL[] = [];
  let calls = 0;
  const fetch = createStubFetch([
    {
      match: (request) => {
        const path = new URL(request.url).pathname;
        return path === LOTS || references(path) !== undefined;
      },
      respond: (request) => {
        const path = new URL(request.url).pathname;
        urls.push(new URL(request.url));
        if (path === LOTS) return respond(request, ++calls) as Response;
        return jsonResponse(references(path));
      },
    },
  ]);
  return {
    ...renderWithProviders(
      <SessionProvider>
        <Harness />
      </SessionProvider>,
      { fetch, session: null },
    ),
    urls,
    user: userEvent.setup(),
  };
};
const lotUrls = (urls: URL[]): URL[] => urls.filter((url) => url.pathname === LOTS);

describe('의심자재 후보 pane', () => {
  it('6열 이름과 다중 선택을 제공하고 전량 보류·raw ID 노출을 막는다', async () => {
    const { user } = renderPane(() =>
      jsonResponse(page([lot(701), lot(702), lot(703, { fullyHeld: true })])),
    );

    expect(
      (await screen.findAllByRole('columnheader'))
        /* 열 머리마다 끌기 손잡이 아이콘 글자(drag_indicator)가 붙는다 — 이름만 본다. */
        .map((cell) => cell.textContent?.replaceAll('drag_indicator', ''))
        .join('|'),
    ).toBe('|LOT 번호|품목코드|품목명|위치|보유 수량|상태|최근 상태 변경일');
    /* 선택 칸 머리는 이 쪽 전체 선택 칸이다(사용자 2026-11-02). */
    expect(screen.getByRole('checkbox', { name: '이 쪽 LOT 전체 선택' })).toBeVisible();
    /* 목록 제목 줄에 이름이 선다(2026-11-23 지시 · #350). */
    expect(screen.getByRole('heading', { level: 2, name: '의심자재 후보' })).toBeVisible();
    expect(screen.getByRole('table', { name: '의심자재 후보' })).toBeVisible();
    // 최근 전이 시각은 공장 시각(UTC+7)으로 보인다 — omf-all-around#20
    expect(screen.getAllByText('2026-08-25 07:00')).toHaveLength(3);
    await user.click(screen.getByRole('checkbox', { name: 'SYN-LOT-701 선택' }));
    await user.click(screen.getByRole('checkbox', { name: 'SYN-LOT-702 선택' }));
    expect(screen.getByRole('checkbox', { name: 'SYN-LOT-701 선택' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'SYN-LOT-702 선택' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'SYN-LOT-703 선택' })).toBeDisabled();
    expect(screen.getByText(/이미 전량 보류되어 선택할 수 없습니다/)).toBeVisible();
    for (const raw of ['701', '801001', '802001', '803001', '804001'])
      expect(screen.queryByText(raw)).toBeNull();
  });

  it('draft는 조회 전 요청을 바꾸지 않고 조회·page 이동 때 선택을 비운다', async () => {
    const { urls, user } = renderPane((_, call) =>
      jsonResponse(page(call === 1 ? [lot(701)] : [lot(702)], call === 3 ? 2 : 1, 40)),
    );
    await user.click(await screen.findByRole('checkbox', { name: 'SYN-LOT-701 선택' }));
    await user.type(screen.getByLabelText('LOT 번호'), 'SYN-SEARCH');
    expect(lotUrls(urls)).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: '조회' }));
    expect(await screen.findByRole('checkbox', { name: 'SYN-LOT-702 선택' })).not.toBeChecked();
    expect(lotUrls(urls)[1]?.searchParams.get('q')).toBe('SYN-SEARCH');
    await user.click(screen.getByRole('button', { name: '다음' }));
    await waitFor(() => expect(lotUrls(urls).at(-1)?.searchParams.get('page')).toBe('2'));
  });

  it('품목 · 창고는 「조건 더보기」에 접혀 있고, 걸린 창고는 칩으로 보이며 × 가 그것만 풀어 조회한다(C-6)', async () => {
    const { urls, user } = renderPane(() => jsonResponse(page([lot(701)])));
    await screen.findByRole('checkbox', { name: 'SYN-LOT-701 선택' });
    const more = screen.getByRole('button', { name: messages.common.filterMore.open });
    /* 처음 값이면 「초기화」를 세우지 않는다. */
    expect(screen.queryByRole('button', { name: '초기화' })).toBeNull();
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByLabelText('위치 검색')).not.toBeVisible();

    await user.click(more);
    await user.click(screen.getByLabelText('위치 검색'));
    await user.click(await screen.findByRole('option', { name: 'WH · 창고' }));
    expect(screen.getByRole('button', { name: '초기화' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '조회' }));
    await waitFor(() =>
      expect(lotUrls(urls).at(-1)?.searchParams.get('warehouseId')).toBe('802001'),
    );

    await user.click(screen.getByRole('button', { name: messages.common.filterMore.close }));
    /* 창고 칸의 라벨은 「위치 검색」이지만 고른 값이 창고라 칩은 「창고」다. */
    expect(screen.getByText('창고: WH · 창고')).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: messages.common.filterMore.remove('창고') }),
    );
    await waitFor(() => expect(lotUrls(urls).at(-1)?.searchParams.has('warehouseId')).toBe(false));
    expect(screen.queryByText('창고: WH · 창고')).toBeNull();
  });

  it('창고 조건 없이도 품목·위치·단위 이름을 풀고, 재고 없는 LOT은 빈 값(—)으로 보인다', async () => {
    renderPane(() =>
      jsonResponse(
        page([
          lot(701, { itemId: 801002 }),
          lot(702, {
            warehouseId: undefined,
            locationId: undefined,
            onHandQty: undefined,
            uomId: undefined,
          }),
        ]),
      ),
    );

    expect(await screen.findByText('WH · 창고 / LOC · 위치')).toBeVisible();
    /* 품목은 코드 · 이름 두 칸이다(#1728). */
    expect(screen.getByText('SYN-801002')).toBeVisible();
    expect(screen.getAllByText('상세 품목').length).toBeGreaterThan(0);
    expect(screen.getByText('25 SYN-EA')).toBeVisible();
    expect(screen.getAllByText('—')).toHaveLength(2);
    for (const unknown of [
      '품목 이름 미확인',
      '창고 이름 미확인',
      '위치 이름 미확인',
      '단위 이름 미확인',
    ])
      expect(screen.queryByText(new RegExp(unknown))).toBeNull();
  });

  it('loading·error·retry·empty를 정상 빈 결과와 구분한다', async () => {
    let release!: (response: Response) => void;
    const pending = new Promise<Response>((resolve) => {
      release = resolve;
    });
    const view = renderPane((_, call) => (call === 1 ? pending : jsonResponse(page([]))));
    expect(
      await screen.findByRole('status', { name: '의심자재 후보를 불러오는 중' }),
    ).toBeVisible();
    release(jsonResponse({ message: 'synthetic' }, { status: 500 }));
    expect(await screen.findByText('의심자재 후보를 불러오지 못했습니다.')).toBeVisible();
    await view.user.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(await screen.findByText('조건에 맞는 LOT이 없습니다.')).toBeVisible();
  });

  it('background error와 성공 응답의 소실 뒤 같은 LOT이 재등장해도 선택은 부활하지 않는다', async () => {
    const view = renderPane((_, call) =>
      call === 2
        ? jsonResponse({ message: 'synthetic' }, { status: 500 })
        : jsonResponse(page(call === 3 ? [] : [lot(701)])),
    );
    await view.user.click(await screen.findByRole('checkbox', { name: 'SYN-LOT-701 선택' }));
    await view.queryClient.invalidateQueries({ queryKey: ['suspicious-material-hold'] });
    expect(await screen.findByText('의심자재 후보를 불러오지 못했습니다.')).toBeVisible();
    await view.user.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(await screen.findByText('조건에 맞는 LOT이 없습니다.')).toBeVisible();
    await view.queryClient.invalidateQueries({ queryKey: ['suspicious-material-hold'] });
    expect(await screen.findByRole('checkbox', { name: 'SYN-LOT-701 선택' })).not.toBeChecked();
  });

  it('background pending 즉시 cached 선택과 checkbox를 fail-closed한다', async () => {
    let release!: (value: Response) => void;
    const pending = new Promise<Response>((resolve) => {
      release = resolve;
    });
    const view = renderPane((_, call) => (call === 1 ? jsonResponse(page([lot(701)])) : pending));
    await view.user.click(await screen.findByRole('checkbox', { name: 'SYN-LOT-701 선택' }));
    void view.queryClient.invalidateQueries({ queryKey: ['suspicious-material-hold'] });
    await waitFor(() =>
      expect(screen.getByRole('checkbox', { name: 'SYN-LOT-701 선택' })).toBeDisabled(),
    );
    expect(screen.getByRole('checkbox', { name: 'SYN-LOT-701 선택' })).toBeChecked();
    release(jsonResponse(page([lot(701, { versionNo: 702 })])));
    await waitFor(() =>
      expect(screen.getByRole('checkbox', { name: 'SYN-LOT-701 선택' })).toBeEnabled(),
    );
    expect(screen.getByRole('checkbox', { name: 'SYN-LOT-701 선택' })).toBeChecked();
  });

  it('줄 아무 곳이나 눌러도 그 LOT 을 고르고, 다시 누르면 푼다', async () => {
    const { user } = renderPane(() => jsonResponse(page([lot(701), lot(702)])));
    const box = await screen.findByRole('checkbox', { name: 'SYN-LOT-701 선택' });
    await waitFor(() => expect(box).toBeEnabled());
    const row = box.closest('tr');
    if (row === null) throw new Error('후보 행이 없습니다.');
    await user.click(row.querySelectorAll('td')[2]!);
    expect(box).toBeChecked();
    await user.click(row.querySelectorAll('td')[2]!);
    expect(box).not.toBeChecked();
  });

  /* 목록 제목 줄 「목록 접기」 · 접힌 「목록 N건」 탭(#350). */
  it('목록을 접으면 탭에 건수가 서고, 펼친 뒤에도 고른 LOT · 적어 둔 조건이 그대로다', async () => {
    const collapsedKey = 'omf-mes:suspicious-material-hold:split:collapsed';
    window.localStorage.removeItem(collapsedKey);
    const { user } = renderPane(() => jsonResponse(page([lot(701), lot(702)], 1, 1234)));
    const box = await screen.findByRole('checkbox', { name: 'SYN-LOT-701 선택' });
    await waitFor(() => expect(box).toBeEnabled());
    await user.click(box);
    await user.type(screen.getByLabelText('LOT 번호'), 'SYN-SEARCH');
    const split = document.querySelector('.lot-status-split');

    /* 막대 위 원과 제목 줄 「목록 접기」가 같은 이름이다. */
    await user.click(screen.getAllByRole('button', { name: '목록 접기' })[0]!);
    expect(split).toHaveAttribute('data-left-collapsed', 'true');
    const tab = split!.querySelector<HTMLElement>('.po-board-list-tab');
    expect(tab).toHaveTextContent('목록1234건');

    await user.click(tab!);
    expect(split).not.toHaveAttribute('data-left-collapsed');
    expect(screen.getByRole('checkbox', { name: 'SYN-LOT-701 선택' })).toBeChecked();
    expect(screen.getByLabelText('LOT 번호')).toHaveValue('SYN-SEARCH');
    window.localStorage.removeItem(collapsedKey);
  });
});
