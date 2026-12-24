import { messages } from '@omf-mes/i18n';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { SessionProvider } from '../../patterns/session';
import { renderWithProviders } from '../../test/api-harness';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { dispositionStub, requestedPaths, requestsSent } from './fixtures';
import { DispositionDecisionScreen } from './screen';

const t = messages.dispositionDecision;
const TODAY = new Date(2026, 7, 12);
const KST = 540;

const renderScreen = (
  options: Parameters<typeof dispositionStub>[0] & { route?: string } = {},
): { user: ReturnType<typeof userEvent.setup> } => {
  renderWithProviders(
    <SessionProvider>
      <DispositionDecisionScreen today={TODAY} offsetMinutes={KST} />
    </SessionProvider>,
    {
      session: SYNTHETIC_SESSION,
      fetch: dispositionStub(options),
      route: options.route ?? '/quality/dispositions',
    },
  );

  return { user: userEvent.setup() };
};

const selectRow = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(await screen.findByText('NC-TEST-0041'));
};

describe('DispositionDecisionScreen 조회', () => {
  it('기간을 반열림으로 실어 조회한다 — 조건 없는 조회를 만들지 않는다', async () => {
    renderScreen();

    expect(await screen.findByRole('region', { name: t.panes.list })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: t.panes.list })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: t.panes.detailDecision })).toBeNull();
    expect(screen.queryByRole('heading', { name: t.form.heading })).toBeNull();

    await waitFor(() => {
      const url = requestedPaths().find((path) => path.startsWith('/quality/nonconformances?'));
      expect(url).toBeDefined();
      const params = new URLSearchParams(url?.split('?')[1] ?? '');
      expect(params.get('openedFrom')).toBe('2026-07-14T00:00:00+09:00');
      expect(params.get('openedTo')).toBe('2026-08-13T00:00:00+09:00');
    });
  });

  it('종결된 부적합은 처분 판정 없이 처분 이력만, 상세 상자에 선별로 새로 생긴 부적합으로 가는 단추를 보인다(#352)', async () => {
    const { user } = renderScreen({
      decidedQty: 320,
      nonconformance: { statusCode: 'DECIDED' },
      decision: {
        dispositionTypeCode: 'SORT',
        newNonconformanceId: 77,
        newNonconformanceNo: 'NC-TEST-0077',
      },
    });
    await selectRow(user);

    expect(await screen.findByRole('group', { name: t.panes.decisions })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: t.panes.decision })).toBeNull();
    const open = screen.getByRole('button', { name: t.inboundLot.openDerived('NC-TEST-0077') });
    expect(open).toHaveTextContent('신규 부적합 건 조회');
    await user.click(open);
    await waitFor(() => expect(requestedPaths()).toContain('/quality/nonconformances/77'));
  });

  it('⭐ 원천을 고르면 목록 조회에 그 축이 실린다', async () => {
    const { user } = renderScreen();
    await screen.findByText('NC-TEST-0041');

    await user.click(screen.getByLabelText(t.fields.sourcePick));
    await user.click(screen.getByRole('option', { name: t.values.sourceCode.RETURN }));
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(requestedPaths().some((path) => path.includes('sourceCode=RETURN'))).toBe(true);
    });
  });

  it('⛔ 고르고 보기만 해서는 쓰기가 나가지 않는다', async () => {
    const { user } = renderScreen();
    await selectRow(user);
    await screen.findByText('LOT-TEST-0088');

    expect(requestsSent().every((request) => request.method === 'GET')).toBe(true);
  });
});
