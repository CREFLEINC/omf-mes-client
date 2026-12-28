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

  it('⛔ 변경 내역을 못 받은 건은 [처리]를 잠그고 주황 한 줄로 말한다', async () => {
    const { user } = renderScreen({ lastChange: 'absent' });
    await selectRow(user);
    await user.click(await screen.findByRole('radio', { name: t.decision.apply }));

    expect(screen.getByText(t.lock.noChange)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.decision.submit })).toBeDisabled();
    expect(acknowledgeRequests()).toHaveLength(0);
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
});
