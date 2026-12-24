import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { SessionProvider } from '../../patterns/session';
import { renderWithProviders } from '../../test/api-harness';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { dispositionStub, requestedPaths, requestsSent, saveAndConfirm } from './fixtures';
import { DispositionDecisionScreen } from './screen';

const t = messages.dispositionDecision;
const TODAY = new Date(2026, 7, 12);
const KST = 540;
const CODE = 'SCRAP';

type User = ReturnType<typeof userEvent.setup>;

const renderScreen = (options: Parameters<typeof dispositionStub>[0] = {}): { user: User } => {
  renderWithProviders(
    <SessionProvider>
      <DispositionDecisionScreen today={TODAY} offsetMinutes={KST} dispositionTypeCodes={[CODE]} />
    </SessionProvider>,
    {
      session: SYNTHETIC_SESSION,
      fetch: dispositionStub(options),
      route: '/quality/dispositions?nonconformanceId=41',
    },
  );

  return { user: userEvent.setup() };
};

const fillDecision = async (user: User, reason = '표면만 손상됐다'): Promise<void> => {
  await screen.findByText('LOT-TEST-0088');
  await user.click(screen.getByRole('radio', { name: '폐기' }));
  await user.type(screen.getByLabelText(t.form.reasonLabel), reason);
};

const save = async (user: User): Promise<void> => {
  await saveAndConfirm(user);
};

const posted = (): Request | undefined =>
  requestsSent().find((request) => request.method === 'POST');

describe('DispositionDecisionScreen 판정 저장', () => {
  it('⭐ 멱등 키와 낙관적 잠금 토큰을 실어 보낸다', async () => {
    const { user } = renderScreen();
    await fillDecision(user);
    await save(user);

    await waitFor(() => {
      expect(posted()).toBeDefined();
    });

    const request = posted();
    expect(request?.headers.get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/);
    expect(request?.headers.get('If-Match')).toBe('W/"41"');
    await expect(request?.json()).resolves.toEqual({
      dispositionTypeCode: CODE,
      decisionQty: 320,
      uomId: 7001,
      reason: '표면만 손상됐다',
    });
  });

  it('⭐ 다른 부적합에서 확인을 누르면 겨눈 부적합으로 데려간다 — 거짓 확인이 되지 않게 한다', async () => {
    const { user } = renderScreen({ saveThrows: true, secondNonconformance: true });
    await fillDecision(user);
    await save(user);
    await screen.findByRole('button', { name: t.form.checkOutcome });
    await user.click(screen.getByText('NC-TEST-0042'));
    await screen.findByText(t.form.uncertainOtherTarget('NC-TEST-0041'));

    const before = requestedPaths().filter((path) => path.includes('/41/')).length;
    await user.click(screen.getByRole('button', { name: t.form.checkOutcome }));

    await waitFor(() => {
      expect(requestedPaths().filter((path) => path.includes('/41/')).length).toBeGreaterThan(
        before,
      );
    });
  });
});

describe('DispositionDecisionScreen 결재 없이 바로 반영(#352)', () => {
  it('판정 확인 팝업에서 [판정 저장]을 누르면 결재 없이 판정 저장 경로로 보내고 결과를 바로 보인다', async () => {
    const { user } = renderScreen();
    await fillDecision(user);
    await user.click(screen.getByRole('button', { name: t.actions.save }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(t.confirm.title)).toBeInTheDocument();
    expect(within(dialog).getByText(t.confirm.direct)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: t.confirm.save }));

    await waitFor(() => {
      expect(new URL(posted()?.url ?? 'http://x').pathname).toBe(
        '/quality/nonconformances/41/disposition-decisions',
      );
    });
    expect(await screen.findByText(t.form.success)).toBeInTheDocument();
  });
});
