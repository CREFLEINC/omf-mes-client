import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { SessionProvider } from '../../patterns/session';
import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import {
  POLICY_ETAG,
  businessUnitsResponse,
  effectiveResponse,
  enabledListResponse,
  isPolicyDetailPath,
  itemsResponse,
  makeRatio,
  moldListResponse,
  plantsResponse,
  policyCodeOf,
  policyIdOf,
  processesResponse,
  ratioItems,
  ratioListResponse,
} from './fixtures';
import { pickDate } from '../../test/date-picker';
import { POLICY_PAGE_SIZE } from './queries';
import { ShotConversionScreen } from './screen';
import type { OperationPolicy } from './types';

const t = messages.shotConversion;

const isPath = (request: Request, path: string): boolean => new URL(request.url).pathname === path;

const queryOf = (request: Request): URLSearchParams => new URL(request.url).searchParams;

interface Options {
  reads?: Request[];
  policies?: OperationPolicy[];
  total?: number;
  listStatus?: number;
  failLookup?: string;
  truncateLookup?: string;
}

const lookupBody = (path: string, options: Options) => {
  const bodies: Record<
    string,
    () => { items: unknown[]; page: { page: number; size: number; total: number } }
  > = {
    '/mdm/items': itemsResponse,
    '/mdm/processes': processesResponse,
    '/mdm/plants': plantsResponse,
    '/mdm/business-units': businessUnitsResponse,
  };
  const body = bodies[path]?.() ?? { items: [], page: { page: 1, size: 100, total: 0 } };

  return options.truncateLookup === path
    ? { ...body, page: { ...body.page, total: body.page.total + 9 } }
    : body;
};

const routes = (options: Options): StubRoute[] => [
  {
    match: (request) => request.method === 'GET' && isPolicyDetailPath(request),
    respond: (request) =>
      jsonResponse(makeRatio(policyIdOf(request), 0.25), { headers: { ETag: POLICY_ETAG } }),
  },
  {
    match: (request) =>
      isPath(request, '/app/operation-policies') &&
      policyCodeOf(request) === 'SHOT_CONVERSION_ENABLED',
    respond: () => jsonResponse(enabledListResponse()),
  },
  {
    match: (request) => isPath(request, '/app/operation-policies'),
    respond: (request) => {
      options.reads?.push(request);

      return options.listStatus === undefined
        ? jsonResponse(ratioListResponse(options.policies ?? ratioItems, options.total))
        : jsonResponse({ errors: [] }, { status: options.listStatus });
    },
  },
  {
    match: (request) => isPath(request, '/app/operation-policies/effective'),
    respond: () => jsonResponse(effectiveResponse()),
  },
  {
    match: (request) => isPath(request, '/mdm/molds'),
    respond: () => jsonResponse(moldListResponse()),
  },
  ...['/mdm/items', '/mdm/processes', '/mdm/plants', '/mdm/business-units'].map((path) => ({
    match: (request: Request) => isPath(request, path),
    respond: () =>
      options.failLookup === path
        ? jsonResponse({ errors: [] }, { status: 500 })
        : jsonResponse(lookupBody(path, options)),
  })),
];

const renderScreen = (options: Options = {}) =>
  renderWithProviders(
    <SessionProvider>
      <ShotConversionScreen />
    </SessionProvider>,
    { session: null, fetch: createStubFetch(routes(options)) },
  );

const pane = (): HTMLElement => screen.getByRole('region', { name: t.board.listLabel });
const filterBox = (): HTMLElement => screen.getByRole('region', { name: t.board.filterLabel });
const detail = (): HTMLElement => screen.getByRole('region', { name: t.board.detailLabel });

const only = (requests: readonly Request[], index = 0): Request => {
  const found = requests[index];

  if (found === undefined) throw new Error(`나간 요청이 ${String(index + 1)}건에 못 미칩니다.`);

  return found;
};

const pickRow = async (user: ReturnType<typeof userEvent.setup>, scope: string): Promise<void> => {
  await user.click(await within(pane()).findByRole('button', { name: t.board.pick(scope) }));
};

describe('W-05-01 ① — 비율 정책을 본다', () => {
  it('비율 코드로 좁혀 조회한다', async () => {
    const reads: Request[] = [];

    renderScreen({ reads });
    await within(pane()).findByText(t.scope.all);

    expect(queryOf(only(reads)).get('policyCode')).toBe('SHOT_CONVERSION_RATIO');
  });

  it('첫 조회에는 기준일을 싣지 않는다', async () => {
    const reads: Request[] = [];

    renderScreen({ reads });
    await within(pane()).findByText(t.scope.all);

    expect(queryOf(only(reads)).has('effectiveOn')).toBe(false);
  });

  it('네 정책이 범위 · 대상 두 칸으로 그려진다', async () => {
    renderScreen();

    expect(await within(pane()).findByText(t.scope.all)).toBeInTheDocument();
    expect(within(pane()).getByRole('heading', { name: t.board.listLabel })).toBeInTheDocument();
    expect(within(pane()).getByRole('table', { name: t.board.listLabel })).toBeInTheDocument();
    expect(within(pane()).getByText('가상 1공장')).toBeInTheDocument();
    expect(within(pane()).getByText('ITM-201 · 가상 하우징')).toBeInTheDocument();
    expect(within(pane()).getByText('PRC-301 · 가상 프레스')).toBeInTheDocument();
    expect(within(pane()).getByText(t.scope.plantId)).toBeInTheDocument();
    expect(within(pane()).getByText(t.scope.itemId)).toBeInTheDocument();
  });

  it('유효 시작 · 유효 종료를 따로 그린다', async () => {
    renderScreen();

    expect(await within(pane()).findAllByText('2026-01-01')).toHaveLength(4);
    expect(within(pane()).getByText('2026-12-31')).toBeInTheDocument();
  });

  it('계산식은 목록이 아니라 상세에 보인다', async () => {
    const user = userEvent.setup();
    renderScreen();
    await within(pane()).findByText(t.scope.all);

    expect(within(pane()).queryByText(t.formula(0.25))).toBeNull();

    await pickRow(user, t.scope.entry(t.scope.itemId, 'ITM-201 · 가상 하우징'));

    expect(await within(detail()).findByText(t.formula(0.25))).toBeInTheDocument();
  });

  it('겹칠 때의 규칙을 조회 줄 ⓘ 로 말한다', async () => {
    renderScreen();
    await within(pane()).findByText(t.scope.all);

    expect(
      within(filterBox()).getByRole('button', { name: t.ratioList.overlapNote }),
    ).toBeInTheDocument();
  });
});

describe('W-05-01 ① — 줄을 고르면 오른쪽에 정책 상세', () => {
  it('고르기 전에는 고르라고만 말한다', async () => {
    renderScreen();
    await within(pane()).findByText(t.scope.all);

    expect(within(detail()).getByText(t.board.detailEmptyTitle)).toBeInTheDocument();
  });

  it('고른 정책의 단계별 값과 기간을 격자 표로 보인다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await pickRow(user, t.scope.entry(t.scope.processId, 'PRC-301 · 가상 프레스'));

    expect(await within(detail()).findByText('PRC-301 · 가상 프레스')).toBeInTheDocument();
    expect(within(detail()).getByText('2026-12-31')).toBeInTheDocument();
    expect(within(detail()).getByRole('button', { name: t.board.edit })).toBeInTheDocument();
  });

  it('생산 수량을 넣으면 이 비율로 셈을 보인다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await pickRow(user, t.scope.entry(t.scope.itemId, 'ITM-201 · 가상 하우징'));
    await user.type(
      await within(detail()).findByRole('textbox', { name: t.board.calcQuantity }),
      '500',
    );

    expect(within(detail()).getByText(t.board.calcResult(500, 0.25, 125))).toBeInTheDocument();
  });

  it('고른 줄을 한 번 더 누르면 고르기를 푼다', async () => {
    const user = userEvent.setup();
    renderScreen();
    const scope = t.scope.entry(t.scope.plantId, '가상 1공장');

    await pickRow(user, scope);
    expect(await within(detail()).findByRole('button', { name: t.board.edit })).toBeInTheDocument();

    await pickRow(user, scope);
    expect(within(detail()).getByText(t.board.detailEmptyTitle)).toBeInTheDocument();
  });
});

describe('W-05-01 ① — 조회 줄', () => {
  it('고른 날을 조건으로 싣는다', async () => {
    const user = userEvent.setup();
    const reads: Request[] = [];

    renderScreen({ reads });
    await within(pane()).findByText(t.scope.all);

    const box = within(filterBox()).getByLabelText(t.ratioList.effectiveOnLabel);

    await pickDate(user, box, '2026-08-23');
    await user.click(within(filterBox()).getByRole('button', { name: messages.common.search }));

    await waitFor(() => expect(reads.length).toBeGreaterThan(1));
    expect(queryOf(only(reads, reads.length - 1)).get('effectiveOn')).toBe('2026-08-23');
  });

  it('적용하지 않은 입력도 초기화가 거둔다', async () => {
    const user = userEvent.setup();

    renderScreen();
    await within(pane()).findByText(t.scope.all);

    const box = within(filterBox()).getByLabelText(t.ratioList.effectiveOnLabel);
    expect(within(filterBox()).queryByRole('button', { name: messages.common.reset })).toBeNull();

    await pickDate(user, box, '2026-08-23');
    await user.click(within(filterBox()).getByRole('button', { name: messages.common.reset }));

    expect(box).toHaveTextContent(messages.common.selectDate);
  });

  it('그 날에 유효한 것이 없으면 비우라고 말한다', async () => {
    const user = userEvent.setup();

    renderScreen({ policies: [] });
    await within(pane()).findByText(t.ratioList.emptyTitle);

    await pickDate(
      user,
      within(filterBox()).getByLabelText(t.ratioList.effectiveOnLabel),
      '2026-08-23',
    );
    await user.click(within(filterBox()).getByRole('button', { name: messages.common.search }));

    expect(await within(pane()).findByText(t.ratioList.noMatchTitle)).toBeInTheDocument();
  });

  it('범위를 고르면 그 단계의 정책만 남고 서버에 싣지 않는다', async () => {
    const user = userEvent.setup();
    const reads: Request[] = [];

    renderScreen({ reads });
    await within(pane()).findByText(t.scope.all);

    await user.click(within(filterBox()).getByRole('combobox', { name: t.board.scopeLabel }));
    await user.click(await screen.findByRole('option', { name: t.scope.plantId }));
    await user.click(within(filterBox()).getByRole('button', { name: messages.common.search }));

    await waitFor(() => expect(within(pane()).queryByText('ITM-201 · 가상 하우징')).toBeNull());
    expect(within(pane()).getByText('가상 1공장')).toBeInTheDocument();
    expect(reads.every((request) => !queryOf(request).has('scope'))).toBe(true);
  });
});

describe('W-05-01 ① — 끝난 정책', () => {
  it('끝난 정책은 상태가 종료다', async () => {
    renderScreen({
      policies: [makeRatio(9001, 1, { plantId: 11, effectiveTo: '2020-01-01' })],
    });

    expect(await within(pane()).findByText(t.board.status.ended)).toBeInTheDocument();
  });

  it('끝나지 않은 정책은 적용 중, 시작 전이면 예정이다', async () => {
    renderScreen({
      policies: [
        makeRatio(9001, 1, { plantId: 11 }),
        makeRatio(9002, 1, { itemId: 21, effectiveFrom: '2999-01-01' }),
      ],
    });

    expect(await within(pane()).findByText(t.board.status.active)).toBeInTheDocument();
    expect(within(pane()).getByText(t.board.status.planned)).toBeInTheDocument();
    expect(within(pane()).queryByText(t.board.status.ended)).not.toBeInTheDocument();
  });
});

describe('W-05-01 ① — 빈 상태와 실패', () => {
  it('정책이 하나도 없으면 그 결과까지 말한다', async () => {
    renderScreen({ policies: [] });

    expect(await within(pane()).findByText(t.ratioList.emptyTitle)).toBeInTheDocument();
    expect(within(pane()).getByText(t.ratioList.emptyDescription)).toBeInTheDocument();
  });

  it('조회에 쪽 크기를 싣는다', async () => {
    const reads: Request[] = [];

    renderScreen({ reads });
    await within(pane()).findByText(t.scope.all);

    expect(queryOf(only(reads)).get('size')).toBe(String(POLICY_PAGE_SIZE));
  });

  it('목록이 잘리면 좁히라고 말한다', async () => {
    renderScreen({ total: 300 });

    expect(await within(pane()).findByText(t.ratioList.listTruncated(4, 300))).toBeInTheDocument();
  });

  it('목록이 온전하면 잘림 안내를 세우지 않는다', async () => {
    renderScreen();
    await within(pane()).findByText(t.scope.all);

    expect(within(pane()).queryByText(t.ratioList.listTruncated(4, 4))).not.toBeInTheDocument();
  });

  it('조회가 실패하면 배너와 다시 시도할 자리를 준다', async () => {
    renderScreen({ listStatus: 500 });

    expect(await within(pane()).findByText(messages.httpError.loadTitle)).toBeInTheDocument();
    expect(within(pane()).getByRole('button', { name: messages.common.retry })).toBeInTheDocument();
  });
});

describe('W-05-01 ① — 이름 풀이의 한계', () => {
  it('화면 위에는 선택 목록 안내를 띄우지 않는다', async () => {
    renderScreen({ truncateLookup: '/mdm/plants' });
    await within(pane()).findByText(t.scope.all);

    expect(screen.queryByText(t.optionsTruncated)).not.toBeInTheDocument();
  });

  it('하나라도 실패하면 적용 확인 창에서 그 사실을 말한다', async () => {
    const user = userEvent.setup();
    renderScreen({ failLookup: '/mdm/items' });
    await within(pane()).findByText(t.scope.all);

    await user.click(within(filterBox()).getByRole('button', { name: t.board.previewAction }));

    expect(
      await within(await screen.findByRole('dialog')).findByText(t.optionsLoadFailed),
    ).toBeInTheDocument();
  });

  it('잘렸을 뿐이면 잘렸다고만 말한다', async () => {
    const user = userEvent.setup();
    renderScreen({ truncateLookup: '/mdm/plants' });
    await within(pane()).findByText(t.scope.all);

    await user.click(within(filterBox()).getByRole('button', { name: t.board.previewAction }));
    const dialog = within(await screen.findByRole('dialog'));

    expect(await dialog.findByText(t.optionsTruncated)).toBeInTheDocument();
    expect(dialog.queryByText(t.optionsLoadFailed)).not.toBeInTheDocument();
  });

  it('잘렸다는 안내를 등록 창의 적용 범위 ⓘ 에 한 번만 붙인다', async () => {
    const user = userEvent.setup();

    renderScreen({ truncateLookup: '/mdm/plants' });
    await within(pane()).findByText(t.scope.all);
    await user.click(screen.getByRole('button', { name: '정책' }));

    const dialog = within(await screen.findByRole('dialog'));

    expect(
      dialog.getByRole('button', { name: `${t.form.scopeNote} ${t.optionsTruncated}` }),
    ).toBeInTheDocument();
    expect(dialog.queryByText(t.optionsTruncated)).not.toBeInTheDocument();
  });

  it('잘리지 않았으면 적용 범위 ⓘ 에 그 안내를 붙이지 않는다', async () => {
    const user = userEvent.setup();

    renderScreen();
    await within(pane()).findByText(t.scope.all);
    await user.click(screen.getByRole('button', { name: '정책' }));

    const dialog = within(await screen.findByRole('dialog'));

    expect(dialog.getByRole('button', { name: t.form.scopeNote })).toBeInTheDocument();
  });

  it('이름을 못 받으면 실패 상태가 선다', async () => {
    renderScreen({ failLookup: '/mdm/items', policies: [makeRatio(9003, 0.25, { itemId: 21 })] });

    expect(await within(pane()).findByText(messages.common.reference.failed)).toBeInTheDocument();
  });
});

describe('W-05-01 — 목록 접기(#350)', () => {
  afterEach(() => {
    window.localStorage.removeItem('omf-mes:shot-conversion:split:collapsed');
  });

  it('접으면 「목록 N건」 탭이 서고, 펼쳐도 적던 기준일 · 고른 정책이 그대로다', async () => {
    const user = userEvent.setup();
    renderScreen();
    await within(pane()).findByText(t.scope.all);
    await pickDate(
      user,
      within(filterBox()).getByLabelText(t.ratioList.effectiveOnLabel),
      '2026-08-23',
    );
    await pickRow(user, t.scope.entry(t.scope.plantId, '가상 1공장'));
    const split = document.querySelector('.board-frame-split')!;

    await user.click(
      screen.getAllByRole('button', { name: messages.common.inspectionHub.listCollapse })[0]!,
    );
    expect(split).toHaveAttribute('data-left-collapsed', 'true');
    const tab = split.querySelector<HTMLElement>('.po-board-list-tab');
    expect(tab).toHaveTextContent('목록4건');

    await user.click(tab!);
    expect(split).not.toHaveAttribute('data-left-collapsed');
    expect(within(filterBox()).getByLabelText(t.ratioList.effectiveOnLabel)).toHaveTextContent(
      '2026-08-23',
    );
    expect(within(detail()).getByRole('button', { name: t.board.edit })).toBeInTheDocument();
  });
});
