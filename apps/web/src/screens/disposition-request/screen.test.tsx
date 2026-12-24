import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { renderWithProviders } from '../../test/api-harness';
import { dispositionEntryPath } from '../disposition-decision/filters';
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
  it('판정 대상 목록을 부르고 상태 칩을 보인다', async () => {
    renderScreen({ allCandidates: true });

    expect(
      await screen.findByRole('button', { name: t.actions.selectRow('LOT-TEST-0311') }),
    ).toBeInTheDocument();
    const list = within(screen.getByRole('region', { name: t.panes.list }));
    expect(list.getByText(t.values.stage.NONE)).toBeInTheDocument();
    expect(list.getByText(t.values.stage.NOT_REQUESTED)).toBeInTheDocument();
    expect(list.getByText(t.values.stage.DECIDED)).toBeInTheDocument();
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
});

describe('DispositionRequestScreen — 부적합 없음: 한 번에 의뢰', () => {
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
});

describe('DispositionRequestScreen — 판정 완료', () => {
  it('처분 목록과 처분별 합을 보이고, 판정 결과는 품질 화면의 진입 주소로 연다', async () => {
    const { user } = renderScreen({ allCandidates: true });
    await selectRow(user, 'LOT-TEST-0299');

    const decisions = within(await detailPane().findByRole('table', { name: t.panes.decisions }));
    expect(decisions.getByText(t.values.dispositionType.REWORK)).toBeInTheDocument();
    expect(decisions.getByText(t.values.dispositionType.SCRAP)).toBeInTheDocument();
    expect(decisions.getAllByText(t.values.followUp.NOT_STARTED)).toHaveLength(2);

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
