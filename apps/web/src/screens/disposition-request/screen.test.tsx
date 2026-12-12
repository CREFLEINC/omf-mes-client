import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { SERVER_STATUS_WORDS } from '../../patterns/status-words';
import { renderWithProviders } from '../../test/api-harness';
import { dispositionEntryPath } from '../disposition-decision/filters';
import { DISPOSITION_TYPE_WORDS, FOLLOW_UP_WORDS } from './codes';
import { requestedPaths, requestsSent, requestStub, type RequestStubOptions } from './fixtures';
import { DispositionRequestScreen } from './screen';
import { SessionProvider } from '../../patterns/session';

const t = messages.dispositionRequest;
const DESCRIPTION = '외관 스크래치 · 상단 모서리 · 200개 중 40개 육안 확인';

const renderScreen = (
  options: RequestStubOptions & { route?: string } = {},
): { user: ReturnType<typeof userEvent.setup> } => {
  renderWithProviders(
    <SessionProvider>
      <DispositionRequestScreen />
    </SessionProvider>,
    {
      session: null,
      fetch: requestStub(options),
      route: options.route ?? '/shipment/disposition-requests',
    },
  );

  return { user: userEvent.setup() };
};

type User = ReturnType<typeof userEvent.setup>;

const selectRow = async (user: User, lotNo = 'LOT-TEST-0311'): Promise<void> => {
  await user.click(await screen.findByRole('button', { name: t.actions.selectRow(lotNo) }));
};

const detailPane = () => within(screen.getByRole('region', { name: t.panes.detail }));
const checkLine = () => within(screen.getByRole('status', { name: t.check.label }));
const submitButton = () => detailPane().getByRole('button', { name: t.actions.request });
const qtyField = () => detailPane().getByLabelText(new RegExp(`^${t.fields.requestedQty}`));
const descriptionField = () => detailPane().getByLabelText(new RegExp(`^${t.fields.description}`));

const chooseSeverity = async (user: User, name = '중'): Promise<void> => {
  await user.click(detailPane().getByLabelText(new RegExp(`^${t.fields.severity}`)));
  await user.click(screen.getByRole('option', { name }));
};

const confirm = async (user: User): Promise<void> => {
  const dialog = await screen.findByRole('dialog', { name: t.confirm.title });
  await user.click(within(dialog).getByRole('button', { name: t.confirm.submit }));
};

const posted = (suffix: string): Request | undefined =>
  requestsSent().find(
    (request) => request.method === 'POST' && new URL(request.url).pathname.endsWith(suffix),
  );

describe('DispositionRequestScreen — 판정 대상 목록', () => {
  it('조회 상자 · 목록 · 상세 세 구획이고, 고르기 전에는 고르라고 안내한다', async () => {
    renderScreen();

    expect(await screen.findByRole('region', { name: t.panes.list })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: t.panes.filters })).toBeInTheDocument();
    expect(detailPane().getByText(t.target.noneTitle)).toBeInTheDocument();
    expect(screen.queryByText(/① |② |③ /)).toBeNull();
    expect(screen.queryByRole('button', { name: '판정' })).not.toBeInTheDocument();
  });

  it('판정 대상 목록을 부르고 상태 칩을 보인다', async () => {
    renderScreen({ allCandidates: true });

    expect(
      await screen.findByRole('button', { name: t.actions.selectRow('LOT-TEST-0311') }),
    ).toBeInTheDocument();
    const list = within(screen.getByRole('region', { name: t.panes.list }));
    expect(list.getByText(t.values.stage.NONE)).toBeInTheDocument();
    expect(
      list.getByText(SERVER_STATUS_WORDS.NONCONFORMANCE_STATUS.NOT_REQUESTED),
    ).toBeInTheDocument();
    expect(list.getByText(SERVER_STATUS_WORDS.NONCONFORMANCE_STATUS.DECIDED)).toBeInTheDocument();
    expect(list.queryByText(/RT-TEST-0044/)).toBeNull();
    expect(
      requestedPaths().some((path) => path.startsWith('/quality/disposition-candidates')),
    ).toBe(true);
  });

  it('상태 「부적합 없음」은 서버 축으로 실린다', async () => {
    const { user } = renderScreen();
    await screen.findByRole('button', { name: t.actions.selectRow('LOT-TEST-0311') });

    await user.click(screen.getByLabelText(t.fields.stage));
    expect(screen.queryByRole('option', { name: t.values.stage.PENDING_DECISION })).toBeNull();
    await user.click(screen.getByRole('option', { name: t.values.stage.NONE }));
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(requestedPaths().some((path) => path.includes('withoutNonconformanceOnly=true'))).toBe(
        true,
      );
    });
  });

  it('주소에 「판정 대기」 상태가 실려 와도 부적합 목록을 부르지 않고 사유를 말한다', async () => {
    renderScreen({ route: '/shipment/disposition-requests?st=PENDING_DECISION' });

    expect(await screen.findByText(t.periodContractBlocked)).toBeInTheDocument();
    expect(requestedPaths().some((path) => path.startsWith('/quality/nonconformances?'))).toBe(
      false,
    );
    expect(screen.queryByRole('button', { name: messages.common.retry })).not.toBeInTheDocument();
  });

  it('목록 조회가 실패하면 다시 시도할 수 있다', async () => {
    renderScreen({ listStatus: 500 });

    expect(await screen.findByRole('button', { name: messages.common.retry })).toBeInTheDocument();
  });
});

describe('DispositionRequestScreen — 조회 상자', () => {
  it('원천 · 상태 · 창고 · 검색어가 한 줄에 있다 — 「조건 더보기」는 없다', async () => {
    renderScreen();
    await screen.findByRole('button', { name: t.actions.selectRow('LOT-TEST-0311') });

    expect(screen.getByRole('combobox', { name: t.fields.sourceCode })).toBeVisible();
    expect(screen.getByRole('combobox', { name: t.fields.stage })).toBeVisible();
    expect(screen.getByRole('combobox', { name: t.fields.warehouse })).toBeVisible();
    expect(screen.getByRole('textbox', { name: t.fields.keyword })).toBeVisible();
    expect(screen.queryByRole('button', { name: messages.common.filterMore.open })).toBeNull();
  });

  it('주소의 창고 조건이 조회에 실린다', async () => {
    renderScreen({ route: '/shipment/disposition-requests?wh=1003&q=LOT' });
    await screen.findByRole('button', { name: t.actions.selectRow('LOT-TEST-0311') });

    const last = requestedPaths()
      .filter((path) => path.startsWith('/quality/disposition-candidates'))
      .at(-1);
    expect(last).toContain('warehouseId=1003');
    expect(last).toContain('q=LOT');
  });

  it('「초기화」는 처음 값과 달라진 것이 있을 때만 보이고, 누르면 비운다', async () => {
    const { user } = renderScreen();
    await screen.findByRole('button', { name: t.actions.selectRow('LOT-TEST-0311') });

    expect(screen.queryByRole('button', { name: messages.common.reset })).toBeNull();

    await user.type(screen.getByRole('textbox', { name: t.fields.keyword }), 'LOT');
    await user.click(screen.getByRole('button', { name: messages.common.reset }));

    expect(screen.getByRole('textbox', { name: t.fields.keyword })).toHaveValue('');
    expect(screen.queryByRole('button', { name: messages.common.reset })).toBeNull();
  });
});

describe('DispositionRequestScreen — 대상 머리 표', () => {
  it('줄을 고르면 머리 표에 LOT · 원천 · 입고 정보가 보이고 원천은 묻지 않는다', async () => {
    const { user } = renderScreen();
    await selectRow(user);

    const target = within(detailPane().getByLabelText(t.panes.target));
    expect(target.getByText('LOT-TEST-0311')).toBeInTheDocument();
    expect(target.getByText('RT-TEST-0044')).toBeInTheDocument();
    expect(target.getByText('합성 거래처')).toBeInTheDocument();
    expect(target.getByText('200 EA')).toBeInTheDocument();
    expect(detailPane().queryByRole('radio')).not.toBeInTheDocument();
    expect(detailPane().getByText(t.values.stage.NONE)).toBeInTheDocument();
  });

  it('⭐ 주소로 LOT 을 지목하면 그 대상이 자동으로 골라진다', async () => {
    renderScreen({ route: '/shipment/disposition-requests?lot=8201' });

    const target = within(await detailPane().findByLabelText(t.panes.target));
    expect(target.getByText('LOT-TEST-0311')).toBeInTheDocument();
  });

  it('부적합이 있는 대상은 부적합 머리 표에 번호 · 심각도 이름 · 내용이 보인다', async () => {
    const { user } = renderScreen({ allCandidates: true });
    await selectRow(user, 'LOT-TEST-0305');

    const head = within(
      await detailPane().findByLabelText(t.panes.nonconformance, { selector: 'dl' }),
    );
    expect(head.getByText('NC-TEST-0001')).toBeInTheDocument();
    expect(await head.findByText('중')).toBeInTheDocument();
    expect(head.getByText(/외관 스크래치/)).toBeInTheDocument();
  });
});

describe('DispositionRequestScreen — 부적합 없음: 한 번에 의뢰', () => {
  it('적을 것이 남으면 [판정 의뢰]가 잠기고 점검 줄이 무엇이 남았는지 말한다', async () => {
    const { user } = renderScreen();
    await selectRow(user);

    await waitFor(() => {
      expect(checkLine().getByText(t.check.noSeverity)).toBeInTheDocument();
    });
    expect(submitButton()).toBeDisabled();

    await chooseSeverity(user);
    expect(checkLine().getByText(t.check.noDescription)).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
    expect(posted('/quality/nonconformances')).toBeUndefined();
  });

  it('심각도 기준값이 비면 의뢰를 잠근다', async () => {
    const { user } = renderScreen({ emptySeverity: true });
    await selectRow(user);

    await waitFor(() => {
      expect(checkLine().getByText(t.check.severityPending)).toBeInTheDocument();
    });
    expect(submitButton()).toBeDisabled();
  });

  it('짧은 내용은 점검 줄이 알린다 — 의뢰는 막지 않는다', async () => {
    const { user } = renderScreen();
    await selectRow(user);
    await chooseSeverity(user);
    await user.type(descriptionField(), '불량');

    expect(checkLine().getByText(t.check.shortDescription)).toBeInTheDocument();
    expect(submitButton()).toBeEnabled();
  });

  it('대상 수량을 넘는 의뢰 수량은 칸 아래와 점검 줄이 알리고 보내지 않는다', async () => {
    const { user } = renderScreen();
    await selectRow(user);
    await chooseSeverity(user);
    await user.type(descriptionField(), DESCRIPTION);
    await user.clear(qtyField());
    await user.type(qtyField(), '201');

    expect(checkLine().getByText(t.check.qtyError)).toBeInTheDocument();
    expect(detailPane().getAllByText(t.form.qtyExceeds('200')).length).toBeGreaterThan(0);
    expect(submitButton()).toBeDisabled();
  });

  it('⭐ [판정 의뢰] 한 번으로 부적합을 등록하고 이어서 의뢰한다', async () => {
    const { user } = renderScreen();
    await selectRow(user);
    await chooseSeverity(user);
    await user.type(descriptionField(), DESCRIPTION);
    expect(qtyField()).toHaveValue('200');
    await user.clear(qtyField());
    await user.type(qtyField(), '120');
    expect(checkLine().getByText(t.check.ready('120', 'EA'))).toBeInTheDocument();

    await user.click(submitButton());
    const dialog = await screen.findByRole('dialog', { name: t.confirm.title });
    expect(within(dialog).getByText('LOT-TEST-0311')).toBeInTheDocument();
    expect(within(dialog).getByText('120 EA')).toBeInTheDocument();
    expect(within(dialog).getByText(t.confirm.registerAndRequest)).toBeInTheDocument();
    expect(posted('/quality/nonconformances')).toBeUndefined();

    await confirm(user);
    expect(await screen.findByText(t.form.success)).toBeInTheDocument();

    const register = posted('/quality/nonconformances');
    expect(register?.headers.get('Idempotency-Key')).toMatch(/[0-9a-f-]{36}/);
    await expect(register?.json()).resolves.toEqual({
      itemId: 2003,
      severityCode: 'MAJOR',
      description: DESCRIPTION,
      lots: [{ lotId: 8201, affectedQty: 200, uomId: 7001 }],
    });

    const request = posted(':request-disposition');
    expect(new URL(request?.url ?? '').pathname).toBe(
      '/quality/nonconformances/7009:request-disposition',
    );
    expect(request?.headers.get('If-Match')).toBe('W/"1"');
    expect(request?.headers.get('Idempotency-Key')).toMatch(/[0-9a-f-]{36}/);
    await expect(request?.json()).resolves.toEqual({ requestedQty: 120, uomId: 7001 });

    await waitFor(() => {
      expect(checkLine().getByText(t.check.pending)).toBeInTheDocument();
    });
    expect(detailPane().queryByRole('button', { name: t.actions.request })).toBeNull();
    expect(detailPane().getByRole('link', { name: t.actions.goDecision })).toHaveAttribute(
      'href',
      dispositionEntryPath(7009),
    );
  });

  it('등록은 됐는데 의뢰가 거절되면 「의뢰 전」으로 남고 남은 일을 알린다', async () => {
    const { user } = renderScreen({
      requestResponse: () =>
        new Response(JSON.stringify({ code: 'INVALID_STATE', message: '합성 서버 문구' }), {
          status: 409,
          headers: { 'Content-Type': 'application/json' },
        }),
    });
    await selectRow(user);
    await chooseSeverity(user);
    await user.type(descriptionField(), DESCRIPTION);
    await user.click(submitButton());
    await confirm(user);

    expect(await screen.findByText(t.form.conflict.invalidState)).toBeInTheDocument();
    expect(screen.queryByText('합성 서버 문구')).not.toBeInTheDocument();
    expect(detailPane().getByText(t.form.registeredOnly('NC-TEST-0009'))).toBeInTheDocument();
    expect(
      requestsSent().filter(
        (request) =>
          request.method === 'POST' && new URL(request.url).pathname === '/quality/nonconformances',
      ),
    ).toHaveLength(1);
    expect(detailPane().queryByLabelText(new RegExp(`^${t.fields.severity}`))).toBeNull();
    expect(qtyField()).toHaveValue('200');
  });

  it('[입력 지우기]는 적은 값을 처음으로 되돌린다', async () => {
    const { user } = renderScreen();
    await selectRow(user);
    const clear = () => detailPane().getByRole('button', { name: t.actions.clear });
    expect(clear()).toBeDisabled();

    await user.type(descriptionField(), '외관 스크래치');
    await user.clear(qtyField());
    await user.type(qtyField(), '50');
    await user.click(clear());

    expect(descriptionField()).toHaveValue('');
    expect(qtyField()).toHaveValue('200');
  });
});

describe('DispositionRequestScreen — 의뢰 전: 의뢰만', () => {
  it('⭐ 의뢰는 상세의 ETag 를 If-Match 로 싣고 수량·단위를 보낸다', async () => {
    const { user } = renderScreen({ allCandidates: true });
    await selectRow(user, 'LOT-TEST-0305');
    await waitFor(() => {
      expect(submitButton()).toBeEnabled();
    });
    expect(detailPane().queryByLabelText(new RegExp(`^${t.fields.severity}`))).toBeNull();

    expect(qtyField()).toHaveValue('300');
    await user.clear(qtyField());
    await user.type(qtyField(), '120');
    await user.click(submitButton());
    const dialog = await screen.findByRole('dialog', { name: t.confirm.title });
    expect(within(dialog).getByText('NC-TEST-0001')).toBeInTheDocument();
    expect(within(dialog).getByText(t.confirm.requestOnly)).toBeInTheDocument();
    await confirm(user);

    expect(await screen.findByText(t.form.success)).toBeInTheDocument();

    const post = posted(':request-disposition');
    expect(post?.headers.get('If-Match')).toBe('W/"3"');
    expect(post?.headers.get('Idempotency-Key')).toMatch(/[0-9a-f-]{36}/);
    await expect(post?.json()).resolves.toEqual({ requestedQty: 120, uomId: 7001 });
    expect(posted('/quality/nonconformances')).toBeUndefined();

    await waitFor(() => {
      expect(checkLine().getByText(t.check.pending)).toBeInTheDocument();
    });
    expect(detailPane().queryByRole('button', { name: t.actions.request })).toBeNull();
  });

  it('⭐ 주소에 LOT만 있어도 그 LOT의 부적합을 따라 상세가 오고 의뢰할 수 있다', async () => {
    const { user } = renderScreen({
      allCandidates: true,
      route: '/shipment/disposition-requests?lot=8202',
    });
    await waitFor(() => {
      expect(submitButton()).toBeEnabled();
    });

    await user.click(submitButton());
    await confirm(user);

    expect(await screen.findByText(t.form.success)).toBeInTheDocument();
    expect(posted(':request-disposition')?.headers.get('If-Match')).toBe('W/"3"');
  });

  it('부적합 상세를 못 읽으면 의뢰를 잠그고 까닭을 말한다', async () => {
    const { user } = renderScreen({ allCandidates: true, detailStatus: 403 });
    await selectRow(user, 'LOT-TEST-0305');

    await waitFor(() => {
      expect(checkLine().getByText(t.check.detailFailed)).toBeInTheDocument();
    });
    expect(submitButton()).toBeDisabled();
  });

  it('상태가 바뀌어 거절되면 화면의 말로 되말한다', async () => {
    const { user } = renderScreen({
      allCandidates: true,
      requestResponse: () =>
        new Response(JSON.stringify({ code: 'INVALID_STATE', message: '합성 서버 문구' }), {
          status: 409,
          headers: { 'Content-Type': 'application/json' },
        }),
    });
    await selectRow(user, 'LOT-TEST-0305');
    await waitFor(() => {
      expect(submitButton()).toBeEnabled();
    });

    await user.click(submitButton());
    await confirm(user);

    expect(await screen.findByText(t.form.conflict.invalidState)).toBeInTheDocument();
    expect(screen.queryByText('합성 서버 문구')).not.toBeInTheDocument();
    expect(detailPane().queryByText(t.form.registeredOnly('NC-TEST-0001'))).toBeNull();
  });
});

describe('DispositionRequestScreen — 판정 완료', () => {
  it('처분 목록과 처분별 합을 보이고, 판정 결과는 품질 화면의 진입 주소로 연다', async () => {
    const { user } = renderScreen({ allCandidates: true });
    await selectRow(user, 'LOT-TEST-0299');

    const decisions = within(await detailPane().findByRole('table', { name: t.panes.decisions }));
    expect(decisions.getByText(DISPOSITION_TYPE_WORDS.REWORK)).toBeInTheDocument();
    expect(decisions.getByText(DISPOSITION_TYPE_WORDS.SCRAP)).toBeInTheDocument();
    expect(decisions.getAllByText(FOLLOW_UP_WORDS.NOT_STARTED)).toHaveLength(2);

    expect(checkLine().getByText(t.check.decided)).toBeInTheDocument();
    expect(checkLine().getByText('재작업 240 EA')).toBeInTheDocument();
    expect(checkLine().getByText('폐기 60 EA')).toBeInTheDocument();

    expect(detailPane().queryByRole('button', { name: t.actions.request })).toBeNull();
    expect(detailPane().getByRole('link', { name: t.actions.openDecision })).toHaveAttribute(
      'href',
      dispositionEntryPath(7002),
    );
    expect(detailPane().queryByRole('link', { name: t.actions.reinstate })).toBeNull();
    expect(detailPane().queryByRole('button', { name: '재작업 실적 등록' })).toBeNull();
  });
});

describe('DispositionRequestScreen — 목록 접기 · 고르기 풀기', () => {
  it('목록을 접었다 펴도 고른 대상 · 적던 내용이 그대로다', async () => {
    window.localStorage.clear();
    const { user } = renderScreen({ allCandidates: true });
    await selectRow(user);
    await user.type(descriptionField(), '외관 스크래치');
    const split = (): Element | null => document.querySelector('.po-board-split');

    await user.click(screen.getAllByRole('button', { name: t.board.listCollapse })[0]!);
    expect(split()).toHaveAttribute('data-left-collapsed', 'true');

    await user.click(screen.getAllByRole('button', { name: t.board.listExpand })[0]!);
    expect(split()).not.toHaveAttribute('data-left-collapsed');
    expect(
      screen.getByRole('button', { name: t.actions.selectRow('LOT-TEST-0311') }),
    ).toHaveAttribute('aria-current', 'true');
    expect(descriptionField()).toHaveValue('외관 스크래치');
    window.localStorage.clear();
  });

  it('적은 것이 없으면 고른 줄을 다시 눌러 바로 푼다', async () => {
    const { user } = renderScreen();
    await selectRow(user);
    await waitFor(() => {
      expect(checkLine().getByText(t.check.noSeverity)).toBeInTheDocument();
    });

    await selectRow(user);

    expect(await detailPane().findByText(t.target.noneTitle)).toBeInTheDocument();
  });
});
