import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { renderWithProviders } from '../../test/api-harness';
import {
  acknowledgeRequests,
  poChangeStub,
  requestedPaths,
  type PoChangeStubOptions,
} from './fixtures';
import { PoChangeReviewScreen } from './screen';

const t = messages.poChangeReview;
const deselect = messages.common.deselectConfirm;

const renderScreen = (options: PoChangeStubOptions = {}) => {
  renderWithProviders(<PoChangeReviewScreen />, {
    fetch: poChangeStub(options),
    route: '/production/po-change-review',
  });

  return { user: userEvent.setup() };
};

const selectRow = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: t.list.selectRow('SYNTH-PO-0031') }));
};

const body = async (): Promise<Record<string, unknown> | null> => {
  const [posted] = acknowledgeRequests();
  return posted === undefined ? null : ((await posted.json()) as Record<string, unknown>);
};

describe('PoChangeReviewScreen', () => {
  it('미확인 P/O만 조회한다 — 연계 원문 경로는 부르지 않는다', async () => {
    renderScreen();
    await screen.findByRole('button', { name: t.list.selectRow('SYNTH-PO-0031') });

    const listPane = screen.getByLabelText(t.panes.list);
    expect(listPane).toHaveClass('po-change-review-pane');
    expect(listPane.parentElement).toHaveClass('list-detail-split');
    expect(
      within(listPane).getByRole('table', { name: t.panes.list }).closest('.list-table'),
    ).not.toBeNull();
    const paths = requestedPaths();
    expect(paths.some((path) => path.includes('unacknowledgedOnly=true'))).toBe(true);
    expect(paths.some((path) => path.startsWith('/integration/'))).toBe(false);
  });

  it('⭐ 변경 내역을 함께 받아 목록 열과 2열 비교표를 그린다 — 감소량은 화면이 뺀다', async () => {
    const { user } = renderScreen();
    await screen.findByRole('button', { name: t.list.selectRow('SYNTH-PO-0031') });

    expect(requestedPaths().some((path) => path.includes('withLastChange=true'))).toBe(true);
    expect(screen.getByText('수량 5000→4000 · 납기 2026-08-20→2026-08-20')).toBeInTheDocument();

    await selectRow(user);
    const diff = await screen.findByRole('table', { name: t.panes.diff });
    expect(diff).toHaveClass('po-change-review-diff');
    expect(screen.getByText('5000 EA')).toBeInTheDocument();
    expect(screen.getByText('4000 EA')).toBeInTheDocument();
    expect(screen.getByText(t.diff.decrease('1000'))).toBeInTheDocument();
    expect(screen.getByText(t.diff.same)).toBeInTheDocument();
    expect(screen.getByText(t.diff.receivedAt('2026-08-05 07:12'))).toBeInTheDocument();
  });

  it('변경 내역이 없으면 그 사실을, 열거 밖이면 원문 안내를 적는다', async () => {
    const absent = renderScreen({ lastChange: 'absent' });
    await selectRow(absent.user);
    expect(await screen.findByText(t.diff.noLastChange)).toBeInTheDocument();
    expect(screen.getByText(t.list.changedFieldsUnknown)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.diff.viewSource })).toHaveAttribute(
      'href',
      '/master-data/integration-sync',
    );
  });

  it('⛔ 변경 내역을 못 받은 건은 [처리]를 잠그고 주황 한 줄로 말한다', async () => {
    const { user } = renderScreen({ lastChange: 'absent' });
    await selectRow(user);
    await user.click(await screen.findByRole('radio', { name: t.decision.apply }));

    expect(screen.getByText(t.lock.noChange)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.decision.submit })).toBeDisabled();
    expect(acknowledgeRequests()).toHaveLength(0);
  });

  it('열거 밖 항목만 바뀌면 항목을 낼 수 없다고 적는다', async () => {
    const { user } = renderScreen({ lastChange: 'empty' });
    await selectRow(user);
    expect(await screen.findByText(t.diff.outOfScope)).toBeInTheDocument();
    expect(screen.getByText(t.list.changedFieldsOutOfScope)).toBeInTheDocument();
  });

  it('⭐ 영향 W/O를 실적과 함께 받는다', async () => {
    const { user } = renderScreen();
    await selectRow(user);

    await waitFor(() => {
      expect(
        requestedPaths().some(
          (path) => path.includes('/production/work-orders') && path.includes('withProgress=true'),
        ),
      ).toBe(true);
    });
    const table = await screen.findByRole('table', { name: t.panes.workOrders });
    expect(table).toHaveClass('po-change-review-table');
    expect(within(table).getByText('1200')).toBeInTheDocument();
    expect(within(table).queryByText(/이미 생산됨/)).not.toBeInTheDocument();
    expect((await screen.findByText('합성 상태 B')).closest('td')).toHaveAttribute(
      'data-align',
      'center',
    );
    expect(screen.getByRole('heading', { name: t.panes.workOrdersCount(1) })).toBeInTheDocument();
  });

  it('⚠ 실적이 변경 후 수량을 넘으면 경고하되 막지 않는다', async () => {
    const { user } = renderScreen({ producedQty: 5000 });
    await selectRow(user);

    expect(
      await screen.findByText(t.workOrders.producedOverWarning('5000', '4000')),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: t.decision.apply }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: t.decision.submit })).toBeEnabled();
    });
  });

  it('⛔ 강행은 사유 없이 저장할 수 없다', async () => {
    const { user } = renderScreen();
    await selectRow(user);
    await user.click(await screen.findByRole('radio', { name: t.decision.proceed }));

    expect(screen.getByRole('button', { name: t.decision.submit })).toBeDisabled();
    expect(screen.getByText(t.decision.proceedNote)).toBeInTheDocument();
  });

  it('반영은 사유 없이 저장할 수 있다 — 조정을 못 보내는 파급만 말한다', async () => {
    const { user } = renderScreen();
    await selectRow(user);
    await user.click(await screen.findByRole('radio', { name: t.decision.apply }));

    expect(screen.getByRole('button', { name: t.decision.submit })).toBeEnabled();
    expect(screen.getByText(t.decision.applyWithoutAdjustment)).toBeInTheDocument();
  });

  it('⚠ 반영에는 사유 칸을 싣지 않는다', async () => {
    const { user } = renderScreen();
    await selectRow(user);
    await user.click(await screen.findByRole('radio', { name: t.decision.apply }));
    await user.click(screen.getByRole('button', { name: t.decision.submit }));

    await waitFor(async () => {
      const sent = await body();
      expect(sent).toEqual({ decisionCode: 'APPLY' });
    });
  });

  it('강행은 사유를 실어 보낸다', async () => {
    const { user } = renderScreen();
    await selectRow(user);
    await user.click(await screen.findByRole('radio', { name: t.decision.proceed }));
    await user.type(screen.getByLabelText(t.decision.reasonLabel), '납기 우선');
    await user.click(screen.getByRole('button', { name: t.decision.submit }));

    await waitFor(async () => {
      expect(await body()).toEqual({ decisionCode: 'PROCEED', reason: '납기 우선' });
    });
  });

  it('⭐ 확인 처리에 잠금 토큰을 실어 보낸다', async () => {
    const { user } = renderScreen();
    await selectRow(user);
    await user.click(await screen.findByRole('radio', { name: t.decision.apply }));
    await user.click(screen.getByRole('button', { name: t.decision.submit }));

    await waitFor(() => {
      expect(acknowledgeRequests()[0]?.headers.get('If-Match')).toBe('"3"');
    });
  });

  it('⛔ 잠금 토큰을 못 받으면 요청을 만들지 않는다', async () => {
    const { user } = renderScreen({ omitEtag: true });
    await selectRow(user);
    await user.click(await screen.findByRole('radio', { name: t.decision.apply }));
    await user.click(screen.getByRole('button', { name: t.decision.submit }));

    await waitFor(() => {
      expect(screen.getByText(messages.save.staleToken)).toBeInTheDocument();
    });
    expect(acknowledgeRequests()).toHaveLength(0);
  });

  it('저장 오류 상자는 선택을 풀고 다시 고르면 사라진다', async () => {
    const { user } = renderScreen({ omitEtag: true });
    await selectRow(user);
    await user.click(await screen.findByRole('radio', { name: t.decision.apply }));
    await user.click(screen.getByRole('button', { name: t.decision.submit }));
    expect(await screen.findByText(messages.save.staleToken)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.list.selectRow('SYNTH-PO-0031') }));
    await user.click(
      within(await screen.findByRole('dialog', { name: deselect.title })).getByRole('button', {
        name: deselect.confirm,
      }),
    );
    await selectRow(user);
    await screen.findByRole('radio', { name: t.decision.apply });
    expect(screen.queryByText(messages.save.staleToken)).not.toBeInTheDocument();
  });

  it('⭐⭐ 충돌이 나면 「ERP가 다시 변경했습니다」로 말한다 — 「남이 고쳤다」가 아니다', async () => {
    const { user } = renderScreen({
      acknowledgeResponse: () =>
        new Response(JSON.stringify({ conflictCause: 'erpSync', message: '충돌' }), {
          status: 409,
          headers: { 'Content-Type': 'application/json' },
        }),
    });
    await selectRow(user);
    await user.click(await screen.findByRole('radio', { name: t.decision.apply }));
    await user.click(screen.getByRole('button', { name: t.decision.submit }));

    expect(await screen.findByText(t.conflict.title)).toBeInTheDocument();
    expect(screen.getByText(t.conflict.description)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.conflict.reload })).toBeInTheDocument();
  });

  it('대상을 바꾸면 앞서 고른 판정을 물려주지 않는다', async () => {
    const { user } = renderScreen();
    await selectRow(user);
    await user.click(await screen.findByRole('radio', { name: t.decision.proceed }));
    expect(screen.getByRole('radio', { name: t.decision.proceed })).toBeChecked();

    await user.click(screen.getByRole('button', { name: t.list.selectRow('SYNTH-PO-0031') }));
    await user.click(
      within(await screen.findByRole('dialog', { name: deselect.title })).getByRole('button', {
        name: deselect.confirm,
      }),
    );
    await selectRow(user);
    expect(await screen.findByRole('radio', { name: t.decision.proceed })).not.toBeChecked();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: t.decision.submit })).toBeDisabled();
    });
  });

  it('고른 줄을 한 번 더 누르면 선택이 풀린다', async () => {
    const { user } = renderScreen();
    await selectRow(user);
    const row = screen.getByRole('button', { name: t.list.selectRow('SYNTH-PO-0031') });
    expect(row).toHaveAttribute('aria-current', 'true');

    await user.click(row);
    expect(screen.queryByRole('dialog', { name: deselect.title })).not.toBeInTheDocument();
    expect(row).not.toHaveAttribute('aria-current');
    expect(screen.getAllByText(t.diff.selectFirst).length).toBeGreaterThan(0);
  });

  it('적던 판정이 있으면 고른 줄을 다시 눌렀을 때 먼저 묻는다', async () => {
    const { user } = renderScreen();
    await selectRow(user);
    await user.click(await screen.findByRole('radio', { name: t.decision.proceed }));
    await user.type(screen.getByLabelText(t.decision.reasonLabel), '납기 우선');
    const row = screen.getByRole('button', { name: t.list.selectRow('SYNTH-PO-0031') });

    await user.click(row);
    const dialog = await screen.findByRole('dialog', { name: deselect.title });
    expect(within(dialog).getByText(deselect.body)).toBeInTheDocument();
    expect(row).toHaveAttribute('aria-current', 'true');

    await user.click(within(dialog).getByRole('button', { name: deselect.cancel }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: deselect.title })).not.toBeInTheDocument();
    });
    expect(row).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('radio', { name: t.decision.proceed })).toBeChecked();
    expect(screen.getByLabelText(t.decision.reasonLabel)).toHaveValue('납기 우선');

    await user.click(row);
    await user.click(
      within(await screen.findByRole('dialog', { name: deselect.title })).getByRole('button', {
        name: deselect.confirm,
      }),
    );
    await waitFor(() => expect(row).not.toHaveAttribute('aria-current'));
    expect(screen.getAllByText(t.diff.selectFirst).length).toBeGreaterThan(0);
  });

  it('⚠ 취소 후속을 이 화면에 두지 않았다는 것은 판정 ⓘ 로 읽힌다', async () => {
    renderScreen();
    await screen.findByRole('button', { name: t.list.selectRow('SYNTH-PO-0031') });

    expect(screen.getByRole('button', { name: t.withdrawn.cancelFollowUp })).toBeInTheDocument();
  });

  it('⭐ 반영에서 조정 수량을 적으면 잠금 토큰과 함께 본문에 싣는다', async () => {
    const { user } = renderScreen();
    await selectRow(user);
    await user.click(await screen.findByRole('radio', { name: t.decision.apply }));
    expect(screen.getByText(t.decision.applyWithoutAdjustment)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.workOrders.adjustHelp })).toBeInTheDocument();

    await user.type(screen.getByLabelText(t.workOrders.adjustLabel('SYNTH-WO-013')), '2500');
    expect(screen.queryByText(t.decision.applyWithoutAdjustment)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: t.decision.submit }));

    await waitFor(async () => {
      expect(await body()).toEqual({
        decisionCode: 'APPLY',
        workOrderAdjustments: [{ workOrderId: 13, versionNo: 4, orderQty: 2500 }],
      });
    });
  });

  it('조정 칸에 잘못된 값이 있으면 저장을 막고 그 줄에 오류를 붙인다', async () => {
    const { user } = renderScreen();
    await selectRow(user);
    await user.click(await screen.findByRole('radio', { name: t.decision.apply }));
    await user.type(screen.getByLabelText(t.workOrders.adjustLabel('SYNTH-WO-013')), 'abc');

    expect(screen.getByText(t.workOrders.adjustNotNumber)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.decision.submit })).toBeDisabled();
  });

  it('목록을 접으면 탭에 건수가 서고, 펼친 뒤에도 고른 P/O · 고른 판정 · 적어 둔 사유가 그대로다', async () => {
    const collapsedKey = 'omf-mes:po-change-review:split:collapsed';
    window.localStorage.removeItem(collapsedKey);
    const { user } = renderScreen();
    await selectRow(user);
    await user.click(await screen.findByRole('radio', { name: t.decision.proceed }));
    await user.type(screen.getByLabelText(t.decision.reasonLabel), '납기 우선');
    const layout = document.querySelector('.list-detail-split');

    await user.click(
      within(screen.getByLabelText(t.panes.list)).getByRole('button', {
        name: messages.common.inspectionHub.listCollapse,
      }),
    );
    expect(layout).toHaveAttribute('data-left-collapsed', 'true');
    const tab = layout!.querySelector<HTMLElement>('.po-board-list-tab');
    expect(tab).toHaveTextContent('목록1건');

    await user.click(tab!);
    expect(layout).not.toHaveAttribute('data-left-collapsed');
    expect(layout!.querySelector('.po-board-list-tab')).toBeNull();
    expect(screen.getByRole('button', { name: t.list.selectRow('SYNTH-PO-0031') })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(screen.getByRole('radio', { name: t.decision.proceed })).toBeChecked();
    expect(screen.getByLabelText(t.decision.reasonLabel)).toHaveValue('납기 우선');
    window.localStorage.removeItem(collapsedKey);
  });
});
