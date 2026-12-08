import type { components } from '@omf-mes/api-client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import type { LotStatusCandidate } from './candidate';
import { lotHoldDetailPath, LotStatusTransitionPreparation } from './transition-preparation';

const TRANSITIONS = '/quality/lot-status-transitions';
const HOLDS = '/quality/lot-holds';
const lot = (overrides: Partial<LotStatusCandidate> = {}): LotStatusCandidate => ({
  lotId: 701,
  lotNo: 'SYN-LOT-ALPHA',
  inboundLotId: null,
  inboundLotNo: null,
  itemId: 801,
  lotStatusCode: 'NORMAL',
  versionNo: 7,
  warehouseId: 31,
  locationId: 41,
  fullyHeld: false,
  ...overrides,
});
const hold = (
  id: number,
  reasonCode: string,
  heldAt = '2026-08-25T08:00:00+09:00',
): components['schemas']['LotHold'] => ({
  lotHoldId: id,
  lotId: 701,
  lotNo: 'SYN-LOT-ALPHA',
  holdQty: 10,
  reasonCode,
  statusCode: 'HELD',
  heldAt,
});
const transition = (
  actionCode: 'RELEASE_HOLD' | 'CREATE_HOLD',
  targetLotStatusCode: string,
  allowed = true,
  impact?: components['schemas']['LotStatusTransition']['impact'],
): components['schemas']['LotStatusTransition'] => ({
  actionCode,
  targetLotStatusCode,
  allowed,
  ...(impact === undefined ? {} : { impact }),
});
const route = (path: string, body: unknown, headers?: HeadersInit, method = 'GET'): StubRoute => ({
  match: (request) => request.method === method && new URL(request.url).pathname === path,
  respond: () => jsonResponse(body, { headers }),
});
const transitionRoute = (
  transitions: components['schemas']['LotStatusTransition'][],
  note?: string,
): StubRoute =>
  route(TRANSITIONS, { lotId: 701, currentLotStatusCode: 'NORMAL', transitions, note });
/* 사유 선택지 — 보류(`LOT_HOLD_REASON`)·해제(`LOT_HOLD_RELEASE_REASON`)는 그룹으로 나눠 답한다. */
const REASON_LABELS: Record<string, string> = {
  SYN_REASON: 'Synthetic hold reason',
  SYN_RELEASE_REASON: 'Synthetic release reason',
};
const reasonRoute = (group: string, code: string): StubRoute => ({
  match: (request) => {
    const url = new URL(request.url);
    return url.pathname === '/mdm/code-values' && url.searchParams.get('codeGroupCode') === group;
  },
  respond: () =>
    jsonResponse({
      items: [
        {
          codeValueId: 903,
          codeGroupId: 904,
          code,
          codeName: REASON_LABELS[code],
          displayOrder: 1,
          isActive: true,
        },
      ],
      page: { page: 1, size: 100, total: 1 },
    }),
});
const reasonRoutes = [
  reasonRoute('LOT_HOLD_REASON', 'SYN_REASON'),
  reasonRoute('LOT_HOLD_RELEASE_REASON', 'SYN_RELEASE_REASON'),
];
type ReasonListState = 'empty' | 'failed' | 'truncated';
/** 사유 목록이 서지 않는 세 갈래 — 비어 옴 · 못 받음 · 잘려 옴(total 이 받은 건수보다 크다). */
const reasonStateRoute = (group: string, state: ReasonListState): StubRoute => ({
  match: (request) => {
    const url = new URL(request.url);
    return url.pathname === '/mdm/code-values' && url.searchParams.get('codeGroupCode') === group;
  },
  respond: () =>
    state === 'failed'
      ? jsonResponse({ code: 'SYN_DOWN', message: 'synthetic failure' }, { status: 500 })
      : jsonResponse({
          items:
            state === 'empty'
              ? []
              : [
                  {
                    codeValueId: 903,
                    codeGroupId: 904,
                    code: 'SYN_REASON',
                    codeName: 'Synthetic hold reason',
                    displayOrder: 1,
                    isActive: true,
                  },
                ],
          page: { page: 1, size: 100, total: state === 'empty' ? 0 : 101 },
        }),
});
const statusRoute = route('/mdm/code-values', {
  items: [
    ['NORMAL', '정상'],
    ['DEFECTIVE', '불량'],
    ['INSPECTION_PENDING', '검사 대기'],
  ].map(([code, codeName], index) => ({
    codeValueId: index + 1,
    codeGroupId: 1,
    code,
    codeName,
    displayOrder: index + 1,
    isActive: true,
  })),
  page: { page: 1, size: 50, total: 3 },
});
const holdRoutes = (
  items: components['schemas']['LotHold'][],
  etag: string | null,
): StubRoute[] => [
  route(HOLDS, { items, page: { page: 1, size: 50, total: items.length } }),
  ...items.map((item) =>
    route(lotHoldDetailPath(item.lotHoldId), item, etag === null ? undefined : { ETag: etag }),
  ),
];
const pagedHoldRoutes = (
  pages: Record<number, { items: components['schemas']['LotHold'][]; size: number; total: number }>,
  etag = '"12"',
): StubRoute[] => {
  const items = Object.values(pages).flatMap((page) => page.items);
  return [
    {
      match: (request) => request.method === 'GET' && new URL(request.url).pathname === HOLDS,
      respond: (request) => {
        const page = Number(new URL(request.url).searchParams.get('page') ?? 1);
        const result = pages[page] ?? { items: [], size: 50, total: 0 };
        return jsonResponse({
          items: result.items,
          page: { page, size: result.size, total: result.total },
        });
      },
    },
    ...items.map((item) => route(lotHoldDetailPath(item.lotHoldId), item, { ETag: etag })),
  ];
};
const VersionHarness = ({ selected }: { selected: LotStatusCandidate }) => {
  const [current, setCurrent] = useState(selected);
  return (
    <>
      <button type="button" onClick={() => setCurrent({ ...current, versionNo: 8 })}>
        LOT 버전 갱신
      </button>
      <LotStatusTransitionPreparation lot={current} />
    </>
  );
};
const renderPreparation = (
  routes: StubRoute[],
  selected = lot(),
  tracksVersion = false,
  reasonOverrides: StubRoute[] = [],
) => {
  const urls: URL[] = [];
  const requests: Request[] = [];
  const stub = createStubFetch([...reasonOverrides, ...reasonRoutes, statusRoute, ...routes]);
  const view = renderWithProviders(
    tracksVersion ? (
      <VersionHarness selected={selected} />
    ) : (
      <LotStatusTransitionPreparation lot={selected} />
    ),
    {
      fetch: async (request) => {
        urls.push(new URL(request.url));
        requests.push(request.clone());
        return stub(request);
      },
    },
  );
  return { ...view, requests, urls, user: userEvent.setup() };
};
/** 입력 칸은 [상태 변경 검토]를 눌러야 열린다 — 누를 수 있게 되면 누른다(보류 · 상세를 아직 못 받았으면 그대로 둔다). */
const reviewIfReady = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  const ready = await waitFor(
    () => {
      const button = screen.getByRole('button', { name: '상태 변경 검토' });
      expect(button).toBeEnabled();
      return button;
    },
    { timeout: 500 },
  ).catch(() => null);
  if (ready !== null) await user.click(ready);
};
const chooseHold = async (
  user: ReturnType<typeof userEvent.setup>,
  reasonCode: string,
  /** 화면에 보이는 보류 시각 — 공장 시각(UTC+7) `YYYY-MM-DD HH:mm` (omf-all-around#20) */
  visibleHeldAt: string,
): Promise<void> => {
  await screen.findAllByText(reasonCode);
  const row = screen.getAllByRole('row').find((candidate) => {
    const text = candidate.textContent ?? '';
    return text.includes(reasonCode) && text.includes(visibleHeldAt);
  });
  if (row === undefined) throw new Error(`보류 ${reasonCode} / ${visibleHeldAt}의 행이 없습니다.`);
  /* 줄 아무 곳이나 눌러 고른다(앱 공통 줄 고르기) — 보류일시 칸을 누른다. */
  await user.click(within(row).getByText(visibleHeldAt));
  await reviewIfReady(user);
};
/** 해제 팝업의 [취소] — 팝업을 닫는다. */
const closeReleasePopup = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '취소' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
};
const chooseTransition = async (
  user: ReturnType<typeof userEvent.setup>,
  label: string,
): Promise<void> => {
  await user.click(await screen.findByRole('radio', { name: label }));
  await reviewIfReady(user);
};
const releaseRoute = (
  status = 200,
  message = 'LOT 보류가 이미 해제된 최신 상태입니다.',
  currentLotStatusCode?: string,
): StubRoute => ({
  match: (request) =>
    request.method === 'POST' &&
    new URL(request.url).pathname === `${lotHoldDetailPath(501)}:release`,
  respond: () =>
    jsonResponse(
      status === 200
        ? { ...hold(501, 'QUALITY_A'), statusCode: 'RELEASED' }
        : status === 409
          ? { conflictCause: 'user', message, currentLotStatusCode }
          : { message: '잠금 토큰이 만료됐습니다.' },
      { status },
    ),
});
const createRoute = (
  status = 201,
  message = 'LOT versionNo 8이 최신 상태입니다.',
  currentLotStatusCode?: string,
): StubRoute => ({
  match: (request) => request.method === 'POST' && new URL(request.url).pathname === HOLDS,
  respond: () =>
    jsonResponse(
      status === 201
        ? [hold(601, 'SYN_REASON')]
        : status === 409
          ? { conflictCause: 'user', message, currentLotStatusCode }
          : { code: 'INVALID_STATE', message: 'LOT 상태가 바뀌었습니다.' },
      { status },
    ),
});
const prepareRelease = async (
  release: StubRoute,
  detail: StubRoute[] = holdRoutes([hold(501, 'QUALITY_A')], 'W/"11"'),
  selected = lot(),
) => {
  const view = renderPreparation(
    [transitionRoute([transition('RELEASE_HOLD', 'NORMAL')]), ...detail, release],
    selected,
  );
  await chooseTransition(view.user, '정상');
  await screen.findByRole('region', { name: '보류 해제 입력' });
  return view;
};
/** 사유 Select — 선택지가 서기(질의 완료) 전엔 잠겨 있어 열리기를 기다린 뒤 코드에 맞는 이름을 고른다. */
const chooseReason = async (
  user: ReturnType<typeof userEvent.setup>,
  label: '보류 사유' | '해제 사유',
  code: string,
) => {
  const field = screen.getByLabelText(label);
  await waitFor(() => expect(field).toBeEnabled());
  await user.click(field);
  await user.click(await screen.findByRole('option', { name: REASON_LABELS[code] }));
};
const fillRelease = async (
  user: ReturnType<typeof userEvent.setup>,
  quantity = '5',
  reason = 'SYN_RELEASE_REASON',
  remarks = '재검사 합격으로 해제',
) => {
  await user.click(await screen.findByRole('radio', { name: '일부 해제' }));
  await user.type(screen.getByLabelText('해제 수량'), quantity);
  if (reason !== '') await chooseReason(user, '해제 사유', reason);
  if (remarks !== '') await user.type(screen.getByLabelText('비고'), remarks);
};
const fillFullRelease = async (
  user: ReturnType<typeof userEvent.setup>,
  reason = 'SYN_RELEASE_REASON',
  remarks = '재검사 합격으로 전량 해제',
) => {
  await chooseReason(user, '해제 사유', reason);
  await user.type(screen.getByLabelText('비고'), remarks);
};
const prepareCreate = async (
  response = createRoute(),
  selected = lot({ availableQty: 20 }),
  selectedTransition = transition('CREATE_HOLD', 'DEFECTIVE'),
) => {
  const view = renderPreparation([transitionRoute([selectedTransition]), response], selected);
  await chooseTransition(view.user, '불량');
  await screen.findByRole('radio', { name: '전량 보류' });
  return view;
};
const fillCreate = async (
  user: ReturnType<typeof userEvent.setup>,
  quantity = '5',
  reason = 'SYN_REASON',
  remarks = '외관 이상으로 보류',
) => {
  await user.click(screen.getByRole('radio', { name: '일부 보류' }));
  await user.type(screen.getByLabelText('보류량'), quantity);
  if (reason !== '') await chooseReason(user, '보류 사유', reason);
  if (remarks !== '') await user.type(screen.getByLabelText('보류 비고'), remarks);
};
const fillFullCreate = async (
  user: ReturnType<typeof userEvent.setup>,
  reason = 'SYN_REASON',
  remarks = '',
) => {
  if (reason !== '') await chooseReason(user, '보류 사유', reason);
  if (remarks !== '') await user.type(screen.getByLabelText('보류 비고'), remarks);
};

describe('Lot Status 전이 준비', () => {
  it('서버 outbound가 없으면 빈 선택기 대신 서버 안내를 표시한다', async () => {
    renderPreparation([transitionRoute([], '현재 LOT은 전이할 수 없습니다.')]);

    expect(await screen.findByText('현재 LOT은 전이할 수 없습니다.')).toBeVisible();
    expect(screen.queryByRole('radiogroup', { name: '전이' })).toBeNull();
  });

  it('서버가 허용한 전이만 LOT Status 이름의 radio로 표시한다', async () => {
    const { user } = renderPreparation([
      transitionRoute([
        transition('CREATE_HOLD', 'DEFECTIVE'),
        transition('RELEASE_HOLD', 'NORMAL', false),
        transition('CREATE_HOLD', 'SYN-UNKNOWN'),
      ]),
    ]);
    const group = await screen.findByRole('radiogroup', { name: '전이' });

    expect(within(group).getAllByRole('radio')).toHaveLength(2);
    expect(within(group).getByRole('radio', { name: '불량' })).toBeVisible();
    expect(within(group).getByRole('radio', { name: 'SYN-UNKNOWN' })).toBeVisible();
    expect(within(group).queryByRole('radio', { name: '정상' })).toBeNull();
    await chooseTransition(user, '불량');
    /* 준비가 끝나면 안내 문구 없이 입력 칸이 열린다(사용자 2026-11-02). */
    expect(await screen.findByRole('region', { name: '보류 등록 입력' })).toBeVisible();
    expect(screen.queryByText('보류 등록 준비가 완료되었습니다.')).toBeNull();
  });

  it.each([
    [7, null],
    [undefined, 'LOT 잠금 정보를 확인하지 못해 진행할 수 없습니다.'],
  ])('CREATE_HOLD는 versionNo=%p에서 준비 경계를 지킨다', async (versionNo, expected) => {
    const { requests, urls, user } = renderPreparation(
      [transitionRoute([transition('CREATE_HOLD', 'DEFECTIVE')]), createRoute()],
      lot({ versionNo }),
    );
    await chooseTransition(user, '불량');

    if (expected === null) {
      expect(await screen.findByRole('region', { name: '보류 등록 입력' })).toBeVisible();
    } else {
      expect(await screen.findByText(expected)).toBeVisible();
    }
    expect(urls.some((url) => url.pathname === HOLDS)).toBe(false);
    if (versionNo === undefined) {
      expect(screen.queryByLabelText('보류량')).toBeNull();
      expect(screen.getByRole('button', { name: '상태 변경 검토' })).toBeDisabled();
      expect(requests.filter((request) => request.method === 'POST')).toHaveLength(0);
    }
  });

  it.each([
    ['0', 'SYN_REASON', '보류량은 0보다 커야 합니다.'],
    ['21', 'SYN_REASON', '보류량은 보류 가능 수량 20 이하여야 합니다.'],
    /* 사유를 고르지 않은 칸 아래에는 글을 두지 않는다(사용자 지시 2026-12-08) — 단추만 잠긴다. */
    ['5', '', null],
  ])('CREATE_HOLD 입력 %s/%s를 fail-closed한다', async (quantity, reason, message) => {
    const { requests, user } = await prepareCreate();
    await fillCreate(user, quantity, reason);
    const confirm = screen.getByRole('button', { name: '등록 확인' });

    if (message === null) expect(screen.queryByText('사유를 선택하세요.')).toBeNull();
    else expect(screen.getByText(message)).toBeVisible();
    expect(confirm).toBeDisabled();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(requests.filter((request) => request.method === 'POST')).toHaveLength(0);
  });

  it('보류 모드를 바꾸면 이전 입력을 버리고 새 모드의 필수값부터 다시 받는다', async () => {
    const { user } = await prepareCreate();
    await fillCreate(user);
    expect(screen.getByRole('button', { name: '등록 확인' })).toBeEnabled();

    await user.click(screen.getByRole('radio', { name: '전량 보류' }));
    expect(screen.queryByLabelText('보류량')).toBeNull();
    expect(screen.getByLabelText('보류 사유')).toHaveTextContent('사유를 선택하세요');
    expect(screen.getByLabelText('보류 비고')).toHaveValue('');
    expect(screen.getByRole('button', { name: '등록 확인' })).toBeDisabled();
  });

  it('전량 보류는 수량·비고를 생략하고 위치 누락까지 영향 확인 후 등록한다', async () => {
    const { requests, user } = await prepareCreate(
      createRoute(),
      lot({ availableQty: undefined, warehouseId: undefined, locationId: undefined }),
    );
    expect(screen.getByRole('radio', { name: '전량 보류' })).toBeChecked();
    expect(screen.queryByLabelText('보류량')).toBeNull();
    expect(screen.getByRole('button', { name: '등록 확인' })).toBeDisabled();
    await fillFullCreate(user);
    await user.click(screen.getByRole('button', { name: '등록 확인' }));
    const dialog = await screen.findByRole('dialog');
    const impact = within(dialog).getByRole('alert');
    expect(impact).toHaveTextContent('이 전이가 하는 일');
    expect(impact).toHaveTextContent('대상 수량: 전량');
    expect(impact).toHaveTextContent('대상 위치: 창고 미확인 / Location 미확인');
    await user.click(within(dialog).getByRole('button', { name: '보류 등록' }));
    await waitFor(() =>
      expect(requests.filter((request) => request.method === 'POST')).toHaveLength(1),
    );
    expect(await requests.find((request) => request.method === 'POST')!.json()).toEqual({
      lots: [{ lotId: 701, versionNo: 7 }],
      reasonCode: 'SYN_REASON',
      targetLotStatusCode: 'DEFECTIVE',
    });
  });

  it('CREATE_HOLD만 영향 확인 뒤 계약 body·새 멱등 키로 등록하고 조회를 갱신한다', async () => {
    const { queryClient, requests, urls, user } = await prepareCreate();
    const related = [
      ['lot-status-transition', 'candidates', 'synthetic'],
      ['lot-status-transition', 'open-holds', 701],
      ['lot-status-history', 'rows', 'synthetic'],
    ] as const;
    queryClient.setQueryData(related[0], {});
    queryClient.setQueryData(related[1], {
      items: [],
      page: { page: 1, size: 50, total: 0 },
    });
    queryClient.setQueryData(related[2], {});
    await fillCreate(user);
    await user.click(screen.getByRole('button', { name: '등록 확인' }));
    let dialog = await screen.findByRole('dialog');
    const impact = within(dialog).getByRole('alert');
    expect(impact).toHaveTextContent('Hold는 대상 수량의 출고·출하 및 피킹을 막습니다.');
    expect(impact).toHaveTextContent('대상 수량: 5');
    expect(impact).toHaveTextContent('대상 위치: 창고 31 / Location 41');
    expect(impact).toHaveTextContent(
      '다시 사용하려면 Release 전이가 필요하며, 이미 출고된 수량은 회수되지 않습니다.',
    );
    await user.click(within(dialog).getByRole('button', { name: '취소' }));
    expect(requests.filter((request) => request.method === 'POST')).toHaveLength(0);

    await fillCreate(user);
    const transitionsBeforeCreate = urls.filter((url) => url.pathname === TRANSITIONS).length;
    await user.click(screen.getByRole('button', { name: '등록 확인' }));
    dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: '보류 등록' }));
    await waitFor(() =>
      expect(requests.filter((request) => request.method === 'POST')).toHaveLength(1),
    );
    const sent = requests.find((request) => request.method === 'POST')!;
    expect(await sent.json()).toEqual({
      lots: [{ lotId: 701, versionNo: 7 }],
      holdQty: 5,
      reasonCode: 'SYN_REASON',
      targetLotStatusCode: 'DEFECTIVE',
      remarks: '외관 이상으로 보류',
    });
    expect(sent.headers.get('If-Match')).toBeNull();
    expect(sent.headers.get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/i);
    expect(await screen.findByText('LOT 보류를 등록했습니다.')).toBeVisible();
    await waitFor(() =>
      expect(urls.filter((url) => url.pathname === TRANSITIONS).length).toBeGreaterThan(
        transitionsBeforeCreate,
      ),
    );
    expect(related.map((key) => queryClient.getQueryState(key)?.isInvalidated)).toEqual([
      true,
      true,
      true,
    ]);
    expect(requests.some((request) => request.url.includes(':release'))).toBe(false);
  });

  it('서버가 계산한 피킹·출고 영향은 확인 경고로 보이되 실행을 막지 않는다', async () => {
    const { requests, user } = await prepareCreate(
      createRoute(),
      lot({ availableQty: 20 }),
      transition('CREATE_HOLD', 'DEFECTIVE', true, {
        openPickingCount: 2,
        shippedQty: 300,
      }),
    );
    await fillFullCreate(user);
    await user.click(screen.getByRole('button', { name: '등록 확인' }));
    const dialog = await screen.findByRole('dialog');

    expect(dialog).toHaveTextContent('피킹 중인 요청 2건이 막힙니다.');
    expect(dialog).toHaveTextContent('이미 출고된 수량 300은 이 전이로 회수되지 않습니다.');
    expect(within(dialog).getByRole('button', { name: '보류 등록' })).toBeEnabled();
    expect(requests.filter((request) => request.method === 'POST')).toHaveLength(0);
  });

  it('CREATE_HOLD 일반 실패는 같은 body·멱등 키로 명시적으로 재시도한다', async () => {
    const { queryClient, requests, urls, user } = await prepareCreate(createRoute(500));
    await fillCreate(user);
    await user.click(screen.getByRole('button', { name: '등록 확인' }));
    const dialog = await screen.findByRole('dialog');
    const submit = within(dialog).getByRole('button', { name: '보류 등록' });
    await user.click(submit);
    expect(await within(dialog).findByText('LOT 상태가 바뀌었습니다.')).toBeVisible();
    const before = urls.length;
    await queryClient.invalidateQueries({ queryKey: ['lot-status-transition'] });
    expect(urls).toHaveLength(before);
    expect(dialog).toBeInTheDocument();
    await user.click(submit);
    await waitFor(() =>
      expect(requests.filter((request) => request.method === 'POST')).toHaveLength(2),
    );
    const posts = requests.filter((request) => request.method === 'POST');
    expect(posts.map((request) => request.headers.get('Idempotency-Key'))).toEqual([
      posts[0]?.headers.get('Idempotency-Key'),
      posts[0]?.headers.get('Idempotency-Key'),
    ]);
  });

  it.each([
    ['409', createRoute(409), 'LOT versionNo 8이 최신 상태입니다.'],
    [
      '409-empty',
      createRoute(409, ''),
      'LOT 정보가 변경되었습니다. 최신 정보를 불러온 뒤 다시 확인하세요.',
    ],
    [
      '409-current-status',
      createRoute(409, '합성 자유 문구', 'DEFECTIVE'),
      'LOT 정보가 변경되었습니다. 현재 상태는 불량입니다. 최신 정보를 불러온 뒤 다시 확인하세요.',
    ],
    ['412', createRoute(412), 'LOT 상태가 바뀌었습니다.'],
  ])(
    '%s CREATE_HOLD 충돌은 서버 최신 상태 또는 fallback 뒤 owner를 비운다',
    async (_case, response, expected) => {
      const { requests, urls, user } = await prepareCreate(response);
      await fillCreate(user);
      await user.click(screen.getByRole('button', { name: '등록 확인' }));
      await user.click(
        within(await screen.findByRole('dialog')).getByRole('button', { name: '보류 등록' }),
      );
      expect(await screen.findByText(expected)).toBeVisible();
      expect(requests.filter((request) => request.method === 'POST')).toHaveLength(1);
      const before = urls.length;
      await user.click(screen.getByRole('button', { name: '최신 불러오기' }));
      await waitFor(() => expect(urls.length).toBeGreaterThan(before));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.queryByRole('region', { name: '보류 등록 입력' })).toBeNull();
      expect(screen.getByRole('radio', { name: '불량' })).not.toBeChecked();
      expect(requests.filter((request) => request.method === 'POST')).toHaveLength(1);
    },
  );

  it('CREATE_HOLD 확인 중 전이 변경을 막고 취소 뒤 새 owner 입력을 받는다', async () => {
    const view = renderPreparation(
      [
        transitionRoute([
          transition('CREATE_HOLD', 'DEFECTIVE'),
          transition('CREATE_HOLD', 'INSPECTION_PENDING'),
        ]),
        createRoute(),
      ],
      lot({ availableQty: 20 }),
      true,
    );
    await chooseTransition(view.user, '불량');
    await fillCreate(view.user);
    await view.user.click(screen.getByRole('button', { name: '등록 확인' }));
    const dialog = await screen.findByRole('dialog');
    expect(screen.getByRole('radio', { name: '검사 대기' })).toBeDisabled();
    await view.user.click(within(dialog).getByRole('button', { name: '취소' }));
    await chooseTransition(view.user, '검사 대기');
    expect(screen.getByLabelText('보류 사유')).toHaveTextContent('사유를 선택하세요');

    await fillCreate(view.user);
    await view.user.click(screen.getByRole('button', { name: 'LOT 버전 갱신' }));
    expect(await screen.findByRole('radio', { name: '전량 보류' })).toBeChecked();
    expect(screen.queryByLabelText('보류량')).toBeNull();
    expect(screen.getByLabelText('보류 사유')).toHaveTextContent('사유를 선택하세요');
  });

  it('열린 보류가 하나면 자동 선택하고 상세 ETag가 있을 때만 준비한다', async () => {
    const selectedHold = hold(501, 'QUALITY_A');
    const { apiClient, urls, user } = renderPreparation([
      transitionRoute([transition('RELEASE_HOLD', 'NORMAL')]),
      ...holdRoutes([selectedHold], 'W/"11"'),
    ]);
    await chooseTransition(user, '정상');

    expect(await screen.findByRole('region', { name: '보류 해제 입력' })).toBeVisible();
    expect(apiClient.etags.ifMatch(lotHoldDetailPath(501))).toBe('W/"11"');
    expect(urls.find((url) => url.pathname === HOLDS)?.searchParams.get('open')).toBe('true');
  });

  it('열린 보류가 여러 건이면 전체 자동 해제하지 않고 정확히 한 건을 고른다', async () => {
    const holds = [hold(501, 'QUALITY_A'), hold(502, 'QUALITY_B')];
    const { urls, user } = renderPreparation([
      transitionRoute([transition('RELEASE_HOLD', 'NORMAL')]),
      ...holdRoutes(holds, '"12"'),
    ]);
    await chooseTransition(user, '정상');
    const list = await screen.findByRole('region', { name: '열린 보류 목록' });

    expect(within(list).getByText('QUALITY_A')).toBeVisible();
    expect(within(list).getByText('QUALITY_B')).toBeVisible();
    /* 「해제 대상」 열 · 「선택」 단추 없이 줄을 눌러 고른다 — 아직 아무 줄도 고르지 않았다. */
    expect(within(list).queryByRole('columnheader', { name: '해제 대상' })).toBeNull();
    expect(within(list).queryByRole('button', { name: '선택' })).toBeNull();
    expect(within(list).queryAllByRole('button', { pressed: true })).toHaveLength(0);
    expect(screen.getByRole('button', { name: '상태 변경 검토' })).toBeDisabled();
    expect(urls.filter((url) => url.pathname.includes('/quality/lot-holds/'))).toHaveLength(0);
    await chooseHold(user, 'QUALITY_A', '2026-08-25 06:00');
    await screen.findByRole('region', { name: '보류 해제 입력' });
    await fillRelease(user);
    await closeReleasePopup(user);
    /* 팝업을 닫으면 목록을 다시 불러온다 — 표를 새로 찾는다. */
    expect(await screen.findByRole('button', { name: 'QUALITY_A', pressed: true })).toBeEnabled();
    await chooseHold(user, 'QUALITY_B', '2026-08-25 06:00');
    expect(screen.getByRole('button', { name: 'QUALITY_A', pressed: false })).toBeVisible();
    expect(screen.getByRole('button', { name: 'QUALITY_B', pressed: true })).toBeVisible();
    expect(await screen.findByRole('region', { name: '보류 해제 입력' })).toBeVisible();
    expect(screen.getByRole('radio', { name: '전량 해제' })).toBeChecked();
    expect(screen.queryByLabelText('해제 수량')).toBeNull();
    expect(screen.getByLabelText('해제 사유')).toHaveTextContent('사유를 선택하세요');
    expect(screen.getByLabelText('비고')).toHaveValue('');
    expect(urls.filter((url) => url.pathname === lotHoldDetailPath(502))).toHaveLength(1);
  });

  it('열린 보류의 모든 페이지를 모아 한 목록에 나열하고 그중 한 건만 선택한다', async () => {
    const first = [
      hold(501, 'SAME_REASON', '2026-08-25T08:00:00+09:00'),
      hold(502, 'SAME_REASON', '2026-08-25T09:00:00+09:00'),
    ];
    const second = [hold(503, 'SAME_REASON', '2026-08-25T10:00:00+09:00')];
    const { urls, user } = renderPreparation([
      transitionRoute([
        transition('RELEASE_HOLD', 'NORMAL'),
        transition('RELEASE_HOLD', 'DEFECTIVE'),
      ]),
      ...pagedHoldRoutes({
        1: { items: first, size: 2, total: 3 },
        2: { items: second, size: 2, total: 3 },
      }),
    ]);
    await chooseTransition(user, '정상');
    const list = await screen.findByRole('region', { name: '열린 보류 목록' });
    expect(within(list).getAllByText('SAME_REASON')).toHaveLength(3);
    /* 보류 시각은 공장 시각(UTC+7)으로 보인다 — omf-all-around#20 */
    expect(within(list).getByText('2026-08-25 06:00')).toBeVisible();
    expect(within(list).getByText('2026-08-25 07:00')).toBeVisible();
    expect(within(list).getByText('2026-08-25 08:00')).toBeVisible();
    const holdRequests = urls.filter((url) => url.pathname === HOLDS);
    expect(holdRequests).toHaveLength(2);
    expect(holdRequests[0]?.searchParams.has('page')).toBe(false);
    expect(holdRequests[0]?.searchParams.get('size')).toBe('50');
    expect(holdRequests[1]?.searchParams.get('page')).toBe('2');
    expect(screen.queryByRole('region', { name: '보류 해제 입력' })).toBeNull();
    await chooseHold(user, 'SAME_REASON', '2026-08-25 08:00');
    await screen.findByRole('region', { name: '보류 해제 입력' });
    await closeReleasePopup(user);

    await chooseTransition(user, '불량');
    expect(screen.queryByRole('region', { name: '보류 해제 입력' })).toBeNull();
    expect(await screen.findByRole('region', { name: '열린 보류 목록' })).toBeVisible();
    expect(screen.queryAllByRole('button', { pressed: true })).toHaveLength(0);
  });

  it('고른 보류 줄을 다시 누르면 선택이 풀리고 [상태 변경 검토]가 잠긴다', async () => {
    const { user } = renderPreparation([
      transitionRoute([transition('RELEASE_HOLD', 'NORMAL')]),
      ...holdRoutes([hold(501, 'QUALITY_A'), hold(502, 'QUALITY_B')], '"12"'),
    ]);
    await user.click(await screen.findByRole('radio', { name: '정상' }));
    const list = await screen.findByRole('region', { name: '열린 보류 목록' });
    await user.click(within(list).getAllByText('2026-08-25 06:00')[0]!);
    const review = screen.getByRole('button', { name: '상태 변경 검토' });
    await waitFor(() => expect(review).toBeEnabled());
    await user.click(within(list).getAllByText('2026-08-25 06:00')[0]!);
    expect(within(list).queryAllByRole('button', { pressed: true })).toHaveLength(0);
    expect(review).toBeDisabled();
  });

  it('보류량은 「전량」 대신 숫자 + 단위로 — 전량 보류는 LOT 보유 수량', async () => {
    const uomRoute = route('/mdm/uoms', {
      items: [{ uomId: 3, uomCode: 'EA', uomName: '개', isActive: true }],
      page: { page: 1, size: 200, total: 1 },
    });
    const { user } = renderPreparation(
      [
        transitionRoute([transition('RELEASE_HOLD', 'NORMAL')]),
        ...holdRoutes(
          [
            { ...hold(501, 'QUALITY_A'), holdQty: 1200, uomId: 3 },
            { ...hold(502, 'QUALITY_B'), holdQty: null },
          ],
          '"12"',
        ),
        uomRoute,
      ],
      lot({ onHandQty: 5000, uomId: 3 }),
    );
    await user.click(await screen.findByRole('radio', { name: '정상' }));
    const list = await screen.findByRole('region', { name: '열린 보류 목록' });
    expect(await within(list).findByText('1,200 EA')).toBeVisible();
    expect(within(list).getByText('5,000 EA')).toBeVisible();
    expect(within(list).queryByText('전량')).toBeNull();
  });

  it('잘못된 page size는 추가 조회를 반복하지 않고 전체 목록을 fail-closed한다', async () => {
    const { urls, user } = renderPreparation([
      transitionRoute([transition('RELEASE_HOLD', 'NORMAL')]),
      ...pagedHoldRoutes({ 1: { items: [hold(501, 'A'), hold(502, 'B')], size: 0, total: 100 } }),
    ]);
    await chooseTransition(user, '정상');

    expect(await screen.findByText('열린 보류를 불러오지 못했습니다.')).toBeVisible();
    expect(urls.filter((url) => url.pathname === HOLDS)).toHaveLength(1);
    expect(screen.queryByRole('region', { name: '열린 보류 목록' })).toBeNull();
  });

  it.each([
    [
      '로딩',
      {
        match: (request: Request) => new URL(request.url).pathname === HOLDS,
        respond: () => new Promise<Response>(() => undefined) as unknown as Response,
      },
      '열린 보류를 불러오는 중입니다.',
    ],
    [
      '오류',
      {
        match: (request: Request) => new URL(request.url).pathname === HOLDS,
        respond: () => jsonResponse({ message: 'failed' }, { status: 500 }),
      },
      '열린 보류를 불러오지 못했습니다.',
    ],
    [
      '0건',
      route(HOLDS, { items: [], page: { page: 1, size: 50, total: 0 } }),
      '해제할 열린 보류가 없습니다.',
    ],
  ])('열린 보류 %s 상태를 준비 완료와 구분한다', async (_case, holdsRoute, expected) => {
    const { user } = renderPreparation([
      transitionRoute([transition('RELEASE_HOLD', 'NORMAL')]),
      holdsRoute,
    ]);
    await chooseTransition(user, '정상');

    expect(await screen.findByText(expected)).toBeVisible();
    expect(screen.queryByRole('region', { name: '보류 해제 입력' })).toBeNull();
  });

  it('open holds background 재조회 중·오류에는 cached 보류로 해제를 열지 않는다', async () => {
    let calls = 0;
    let finishRefetch!: (response: Response) => void;
    const pending = new Promise<Response>((resolve) => {
      finishRefetch = resolve;
    });
    const selectedHold = hold(501, 'QUALITY_A');
    const holdsRoute: StubRoute = {
      match: (request) => new URL(request.url).pathname === HOLDS,
      respond: () => {
        calls += 1;
        return calls === 1
          ? jsonResponse({ items: [selectedHold], page: { page: 1, size: 50, total: 1 } })
          : (pending as unknown as Response);
      },
    };
    const view = renderPreparation([
      transitionRoute([transition('RELEASE_HOLD', 'NORMAL')]),
      holdsRoute,
      route(lotHoldDetailPath(501), selectedHold, { ETag: '"12"' }),
    ]);
    await chooseTransition(view.user, '정상');
    await screen.findByRole('region', { name: '보류 해제 입력' });
    /* 팝업이 떠 있는 동안은 조회가 멈춘다 — 닫은 뒤 다시 불러오는 사이를 본다. */
    await closeReleasePopup(view.user);

    void view.queryClient.invalidateQueries({
      queryKey: ['lot-status-transition', 'open-holds'],
    });
    await screen.findByText('열린 보류를 불러오는 중입니다.');
    expect(screen.queryByRole('region', { name: '보류 해제 입력' })).toBeNull();
    finishRefetch(jsonResponse({ message: 'failed' }, { status: 500 }));
    await screen.findByText('열린 보류를 불러오지 못했습니다.');
    expect(screen.queryByRole('region', { name: '보류 해제 입력' })).toBeNull();
  });

  it('보류 상세 background 오류에는 cached 상세와 ETag로 해제를 다시 열지 않는다', async () => {
    let detailCalls = 0;
    const selectedHold = hold(501, 'QUALITY_A');
    const detailRoute: StubRoute = {
      match: (request) => new URL(request.url).pathname === lotHoldDetailPath(501),
      respond: () => {
        detailCalls += 1;
        return detailCalls === 1
          ? jsonResponse(selectedHold, { headers: { ETag: '"12"' } })
          : jsonResponse({ message: 'failed' }, { status: 500 });
      },
    };
    const view = renderPreparation([
      transitionRoute([transition('RELEASE_HOLD', 'NORMAL')]),
      route(HOLDS, { items: [selectedHold], page: { page: 1, size: 50, total: 1 } }),
      detailRoute,
    ]);
    await chooseTransition(view.user, '정상');
    await screen.findByRole('region', { name: '보류 해제 입력' });
    await closeReleasePopup(view.user);

    await view.queryClient.invalidateQueries({
      queryKey: ['lot-status-transition', 'hold-detail'],
    });
    expect(await screen.findByText('보류 상세를 불러오지 못했습니다.')).toBeVisible();
    expect(screen.queryByRole('region', { name: '보류 해제 입력' })).toBeNull();
  });

  it('성공 재조회에서 사라진 보류는 재등장해도 자동 선택하지 않는다', async () => {
    let calls = 0;
    let empty = false;
    const selectedHold = hold(501, 'QUALITY_A');
    const view = renderPreparation([
      transitionRoute([transition('RELEASE_HOLD', 'NORMAL')]),
      {
        match: (request) => new URL(request.url).pathname === HOLDS,
        respond: () => {
          calls += 1;
          const items = empty ? [] : [selectedHold];
          return jsonResponse({ items, page: { page: 1, size: 50, total: items.length } });
        },
      },
      route(lotHoldDetailPath(501), selectedHold, { ETag: '"12"' }),
    ]);
    await chooseTransition(view.user, '정상');
    await screen.findByRole('region', { name: '보류 해제 입력' });
    await closeReleasePopup(view.user);
    /* 팝업을 닫으면 멈췄던 조회가 다시 돈다 — 그 뒤부터 센다. */
    await waitFor(() => expect(view.queryClient.isFetching()).toBe(0));
    const base = calls;

    empty = true;
    await view.queryClient.invalidateQueries({
      queryKey: ['lot-status-transition', 'open-holds'],
    });
    await screen.findByText('해제할 열린 보류가 없습니다.');
    expect(screen.queryByRole('region', { name: '보류 해제 입력' })).toBeNull();
    empty = false;
    await view.queryClient.invalidateQueries({
      queryKey: ['lot-status-transition', 'open-holds'],
    });
    await waitFor(() => expect(calls).toBe(base + 2));
    expect(screen.getByRole('button', { name: '상태 변경 검토' })).toBeDisabled();
    expect(screen.queryByRole('region', { name: '보류 해제 입력' })).toBeNull();
    expect(screen.queryByRole('region', { name: '보류 해제 입력' })).toBeNull();
  });

  it('보류 상세 ETag가 없으면 해제를 fail-closed한다', async () => {
    const { user } = renderPreparation([
      transitionRoute([transition('RELEASE_HOLD', 'NORMAL')]),
      ...holdRoutes([hold(501, 'QUALITY_A')], null),
    ]);
    await chooseTransition(user, '정상');

    expect(
      await screen.findByText('LOT 잠금 정보를 확인하지 못해 진행할 수 없습니다.'),
    ).toBeVisible();
    expect(screen.queryByRole('region', { name: '보류 해제 입력' })).toBeNull();
  });

  it('RELEASE_HOLD 전이를 바꾸면 단일 hold를 다시 준비하고 이전 입력을 지운다', async () => {
    const { user } = renderPreparation([
      transitionRoute([
        transition('RELEASE_HOLD', 'NORMAL'),
        transition('RELEASE_HOLD', 'DEFECTIVE'),
      ]),
      ...holdRoutes([hold(501, 'QUALITY_A')], '"12"'),
    ]);
    await chooseTransition(user, '정상');
    await screen.findByRole('region', { name: '보류 해제 입력' });
    await fillRelease(user);
    await closeReleasePopup(user);
    await chooseTransition(user, '불량');

    expect(await screen.findByRole('region', { name: '보류 해제 입력' })).toBeVisible();
    expect(screen.getByRole('radio', { name: '전량 해제' })).toBeChecked();
    expect(screen.queryByLabelText('해제 수량')).toBeNull();
    expect(screen.getByLabelText('해제 사유')).toHaveTextContent('사유를 선택하세요');
    expect(screen.getByLabelText('비고')).toHaveValue('');
  });

  it('해제 모드를 바꾸면 앞 입력을 버리고 새 모드의 필수값부터 다시 받는다', async () => {
    const { user } = await prepareRelease(releaseRoute());
    await fillRelease(user);
    expect(screen.getByRole('button', { name: '상태 변경 및 보류 해제' })).toBeEnabled();

    await user.click(screen.getByRole('radio', { name: '전량 해제' }));
    expect(screen.queryByLabelText('해제 수량')).toBeNull();
    expect(screen.getByLabelText('해제 사유')).toHaveTextContent('사유를 선택하세요');
    expect(screen.getByLabelText('비고')).toHaveValue('');
    expect(screen.getByRole('button', { name: '상태 변경 및 보류 해제' })).toBeDisabled();
  });

  it.each([
    ['0', 'SYN_RELEASE_REASON', '재검사 합격으로 해제', '해제 수량은 0보다 커야 합니다.'],
    ['11', 'SYN_RELEASE_REASON', '재검사 합격으로 해제', '해제 수량은 보류량 10 이하여야 합니다.'],
    /* 빈 필수 칸은 글자 오류 없이 연한 빨간 바탕만(팝업 시안) — 단추만 잠긴다. */
    ['5', '', '재검사 합격으로 해제', null],
    ['5', 'SYN_RELEASE_REASON', '', null],
  ])('해제 입력 %s/%s/%s를 fail-closed한다', async (quantity, reason, remarks, message) => {
    const { requests, user } = await prepareRelease(releaseRoute());
    await fillRelease(user, quantity, reason, remarks);
    const confirm = screen.getByRole('button', { name: '상태 변경 및 보류 해제' });

    screen.getByLabelText('해제 사유').focus();
    await user.tab();
    screen.getByLabelText('비고').focus();
    await user.tab();

    if (message === null) {
      expect(screen.queryByText('사유를 선택하세요.')).toBeNull();
      expect(screen.queryByText('비고를 입력하세요.')).toBeNull();
    } else expect(screen.getByText(message)).toBeVisible();
    expect(confirm).toBeDisabled();
    expect(requests.filter((request) => request.method === 'POST')).toHaveLength(0);
  });

  /* 처음부터 빨간 오류가 서지 않는다 — 칸을 건드리기 전에는 판정만 하고(단추 잠금) 알리지 않는다. */
  it('해제 입력을 건드리기 전에는 필수 오류를 보이지 않는다', async () => {
    await prepareRelease(releaseRoute());
    await screen.findByRole('radio', { name: '전량 해제' });

    expect(screen.queryByText('비고를 입력하세요.')).toBeNull();
    expect(screen.queryByText('사유를 선택하세요.')).toBeNull();
    expect(screen.getByRole('button', { name: '상태 변경 및 보류 해제' })).toBeDisabled();
  });

  it('전량 해제는 수량을 받지 않고 releaseQty를 생략하며 위치 누락도 확인시킨다', async () => {
    const { requests, user } = await prepareRelease(
      releaseRoute(),
      undefined,
      lot({ warehouseId: undefined, locationId: undefined }),
    );
    expect(screen.getByRole('radio', { name: '전량 해제' })).toBeChecked();
    expect(screen.queryByLabelText('해제 수량')).toBeNull();
    expect(screen.getByRole('button', { name: '상태 변경 및 보류 해제' })).toBeDisabled();
    await fillFullRelease(user);
    const dialog = screen.getByRole('dialog');
    /* 사실 상자 — 이름 · 값. 위치를 모르면 「창고 미확인 · 위치 미확인」. */
    expect(dialog).toHaveTextContent('대상 위치창고 미확인 · 위치 미확인');
    await user.click(within(dialog).getByRole('button', { name: '상태 변경 및 보류 해제' }));
    await waitFor(() =>
      expect(requests.filter((request) => request.method === 'POST')).toHaveLength(1),
    );
    expect(await requests.find((request) => request.method === 'POST')!.json()).toEqual({
      targetLotStatusCode: 'NORMAL',
      releaseReasonCode: 'SYN_RELEASE_REASON',
      remarks: '재검사 합격으로 전량 해제',
    });
  });

  it('영향을 확인한 요청만 정확한 body·ETag·새 멱등 키로 보내고 관련 조회를 갱신한다', async () => {
    const { queryClient, requests, urls, user } = await prepareRelease(releaseRoute());
    const related = [
      ['lot-status-transition', 'candidates', 'synthetic'],
      ['lot-status-history', 'rows', 'synthetic'],
    ] as const;
    for (const key of related) queryClient.setQueryData(key, {});
    let dialog = screen.getByRole('dialog');
    /* 팝업 제목 · 사실 상자(LOT · 상태 변화 · 해제할 보류 · 위치) · 주의 두 줄 작은 상자(사용자 지시). */
    expect(dialog).toHaveTextContent('상태를 변경하고 보류를 해제할까요?');
    expect(dialog).toHaveTextContent('LOTSYN-LOT-ALPHA');
    expect(dialog).toHaveTextContent('상태정상 → 정상');
    expect(dialog).toHaveTextContent('보류 사유QUALITY_A');
    expect(dialog).toHaveTextContent('보류량10');
    expect(dialog).toHaveTextContent('대상 위치창고 31 · 위치 41');
    const caution = within(dialog).getByRole('note', { name: '주의' });
    expect(caution).toHaveTextContent('해제 후 다시 보류하려면 새로 등록해야 합니다.');
    expect(caution).toHaveTextContent('이미 출고된 수량은 보류 해제 후에도 되돌아오지 않습니다.');
    await fillRelease(user);
    await closeReleasePopup(user);
    expect(requests.filter((request) => request.method === 'POST')).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: '상태 변경 검토' }));
    /* 취소하면 입력은 버려진다 — 다시 열면 빈 칸부터. */
    expect(await screen.findByRole('radio', { name: '전량 해제' })).toBeChecked();
    expect(screen.getByLabelText('비고')).toHaveValue('');
    await fillRelease(user);
    const paths = [TRANSITIONS, HOLDS, lotHoldDetailPath(501)];
    const beforeRelease = paths.map((path) => urls.filter((url) => url.pathname === path).length);
    dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: '상태 변경 및 보류 해제' }));
    await waitFor(() =>
      expect(requests.filter((request) => request.method === 'POST')).toHaveLength(1),
    );
    const sent = requests.find((request) => request.method === 'POST')!;
    expect(await sent.json()).toEqual({
      targetLotStatusCode: 'NORMAL',
      releaseQty: 5,
      releaseReasonCode: 'SYN_RELEASE_REASON',
      remarks: '재검사 합격으로 해제',
    });
    expect(sent.headers.get('If-Match')).toBe('W/"11"');
    expect(sent.headers.get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/i);
    expect(await screen.findByText('LOT 보류를 해제했습니다.')).toBeVisible();
    await waitFor(() =>
      expect(
        paths.every(
          (path, index) =>
            urls.filter((url) => url.pathname === path).length > beforeRelease[index]!,
        ),
      ).toBe(true),
    );
    expect(related.map((key) => queryClient.getQueryState(key)?.isInvalidated)).toEqual([
      true,
      true,
    ]);
  });

  it('RELEASE 확인 pin은 transition·hold·detail 조회를 멈추고 취소 뒤 재개한다', async () => {
    const view = await prepareRelease(releaseRoute());
    await fillRelease(view.user);
    const dialog = screen.getByRole('dialog');
    const paths = [TRANSITIONS, HOLDS, lotHoldDetailPath(501)];
    const counts = (): number[] =>
      paths.map((path) => view.urls.filter((url) => url.pathname === path).length);
    const before = counts();

    await view.queryClient.invalidateQueries({ queryKey: ['lot-status-transition'] });
    expect(counts()).toEqual(before);
    expect(dialog).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: '정상' })).toBeDisabled();
    await view.user.click(within(dialog).getByRole('button', { name: '취소' }));
    await waitFor(() =>
      expect(counts().every((value, index) => value > before[index]!)).toBe(true),
    );
  });

  it.each([
    ['409', releaseRoute(409), 'LOT 보류가 이미 해제된 최신 상태입니다.'],
    [
      '409-empty',
      releaseRoute(409, ''),
      'LOT 정보가 변경되었습니다. 최신 정보를 불러온 뒤 다시 확인하세요.',
    ],
    [
      '409-current-status',
      releaseRoute(409, '합성 자유 문구', 'DEFECTIVE'),
      'LOT 정보가 변경되었습니다. 현재 상태는 불량입니다. 최신 정보를 불러온 뒤 다시 확인하세요.',
    ],
    ['412', releaseRoute(412), '잠금 토큰이 만료됐습니다.'],
  ])(
    '%s 충돌은 서버 최신 상태 또는 fallback 뒤 owner를 비운다',
    async (_case, response, expected) => {
      const { requests, urls, user } = await prepareRelease(response);
      await fillRelease(user);
      await user.click(
        within(screen.getByRole('dialog')).getByRole('button', { name: '상태 변경 및 보류 해제' }),
      );
      expect(await screen.findByText(expected)).toBeVisible();
      expect(requests.filter((request) => request.method === 'POST')).toHaveLength(1);
      const before = urls.length;
      await user.click(screen.getByRole('button', { name: '최신 불러오기' }));
      await waitFor(() => expect(urls.length).toBeGreaterThan(before));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.queryByRole('region', { name: '보류 해제 입력' })).toBeNull();
      expect(screen.getByRole('radio', { name: '정상' })).not.toBeChecked();
      expect(requests.filter((request) => request.method === 'POST')).toHaveLength(1);
    },
  );

  it('재조회 ETag가 바뀌면 낡은 입력과 확인을 새 준비 결과에 넘기지 않는다', async () => {
    let etag = '"11"';
    const selectedHold = hold(501, 'QUALITY_A');
    const detailRoutes: StubRoute[] = [
      route(HOLDS, { items: [selectedHold], page: { page: 1, size: 50, total: 1 } }),
      {
        match: (request) =>
          request.method === 'GET' && new URL(request.url).pathname === lotHoldDetailPath(501),
        respond: () => jsonResponse(selectedHold, { headers: { ETag: etag } }),
      },
    ];
    const { apiClient, user } = await prepareRelease(releaseRoute(409), detailRoutes);
    await fillRelease(user);
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: '상태 변경 및 보류 해제' }),
    );
    await screen.findByRole('button', { name: '최신 불러오기' });
    etag = '"12"';
    await user.click(screen.getByRole('button', { name: '최신 불러오기' }));

    await waitFor(() => expect(apiClient.etags.ifMatch(lotHoldDetailPath(501))).toBe('"12"'));
    expect(screen.queryByRole('region', { name: '보류 해제 입력' })).toBeNull();
    expect(screen.getByRole('radio', { name: '정상' })).not.toBeChecked();
    await chooseTransition(user, '정상');
    await screen.findByRole('region', { name: '보류 해제 입력' });
    expect(screen.getByRole('radio', { name: '전량 해제' })).toBeChecked();
    expect(screen.queryByLabelText('해제 수량')).toBeNull();
    expect(screen.getByLabelText('해제 사유')).toHaveTextContent('사유를 선택하세요');
    expect(screen.getByLabelText('비고')).toHaveValue('');
    /* 다시 연 팝업에는 앞 충돌 안내가 남지 않는다. */
    expect(screen.queryByRole('button', { name: '최신 불러오기' })).toBeNull();
  });

  it.each([
    ['empty', '등록된 사유가 없습니다. 공통코드에서 사유를 등록하세요.'],
    ['failed', '사유 목록을 불러오지 못했습니다. 다시 조회하세요.'],
    ['truncated', '사유 목록을 다 불러오지 못했습니다. 다시 조회하세요.'],
  ] as const)(
    '보류 사유 목록이 %s 이면 사유 칸을 잠그고 그 사유를 밝힌다',
    async (state, message) => {
      const view = renderPreparation(
        [transitionRoute([transition('CREATE_HOLD', 'DEFECTIVE')]), createRoute()],
        lot({ availableQty: 20 }),
        false,
        [reasonStateRoute('LOT_HOLD_REASON', state)],
      );
      await chooseTransition(view.user, '불량');
      await screen.findByRole('radio', { name: '전량 보류' });

      expect(await screen.findByText(message)).toBeVisible();
      expect(screen.getByLabelText('보류 사유')).toBeDisabled();
      expect(screen.getByRole('button', { name: '등록 확인' })).toBeDisabled();
      expect(screen.queryByRole('textbox', { name: '보류 사유' })).toBeNull();
      expect(view.requests.filter((request) => request.method === 'POST')).toHaveLength(0);
    },
  );

  it('해제 사유 목록이 비어 오면 해제 사유 칸을 잠그고 해제 확인을 막는다', async () => {
    const view = renderPreparation(
      [
        transitionRoute([transition('RELEASE_HOLD', 'NORMAL')]),
        ...holdRoutes([hold(501, 'QUALITY_A')], 'W/"11"'),
        releaseRoute(),
      ],
      lot(),
      false,
      [reasonStateRoute('LOT_HOLD_RELEASE_REASON', 'empty')],
    );
    await chooseTransition(view.user, '정상');
    await screen.findByRole('region', { name: '보류 해제 입력' });

    expect(
      await screen.findByText('등록된 사유가 없습니다. 공통코드에서 사유를 등록하세요.'),
    ).toBeVisible();
    expect(screen.getByLabelText('해제 사유')).toBeDisabled();
    expect(screen.getByRole('button', { name: '상태 변경 및 보류 해제' })).toBeDisabled();
    expect(view.requests.filter((request) => request.method === 'POST')).toHaveLength(0);
  });
});
