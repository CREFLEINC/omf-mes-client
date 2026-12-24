import { messages } from '@omf-mes/i18n';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation, useNavigate } from 'react-router';
import { describe, expect, it } from 'vitest';

import { useSession, type Session } from '../../patterns/session';
import {
  createStubFetch,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { passwordDraftFixture } from './fixtures';
import { type PasswordDraft } from './password-draft';
import { PasswordChangeScreen } from './screen';

const t = messages.passwordChange;

const PASSWORD_CHANGE_ROUTE = '/system/password-change';
const HOME_ROUTE = '/';
const PREVIOUS_ROUTE = '/system/synthetic-previous';
const CHANGE_PASSWORD_PATH = '/app/users/me:change-password';

const LocationProbe = () => {
  const location = useLocation();

  return <output data-testid="location">{location.pathname}</output>;
};

const SessionProbe = () => {
  const { session } = useSession();

  return (
    <output data-testid="stored-session">
      {session === null ? '없음' : JSON.stringify(session)}
    </output>
  );
};

const PreviousScreenStub = () => {
  const navigate = useNavigate();

  return (
    <button
      type="button"
      onClick={() => {
        void navigate(PASSWORD_CHANGE_ROUTE);
      }}
    >
      앞 화면에서 이동
    </button>
  );
};

const noContentResponse = (): Response => new Response(null, { status: 204 });

const changeRoute = (respond: (request: Request) => Response): StubRoute => ({
  match: (request) => new URL(request.url).pathname === CHANGE_PASSWORD_PATH,
  respond,
});

const createRecordingFetch = (
  routes: StubRoute[],
  hold = false,
): { fetch: StubFetch; count: () => number; bodies: () => unknown[]; release: () => void } => {
  const stub = createStubFetch(routes);
  const sent: unknown[] = [];
  let release = (): void => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });

  const fetch: StubFetch = async (request) => {
    sent.push(await request.clone().json());

    if (hold) await gate;

    return stub(request);
  };

  return { fetch, count: () => sent.length, bodies: () => sent, release };
};

interface RenderOptions {
  fetch?: StubFetch;
  session?: Session;
  fromPreviousScreen?: boolean;
}

const renderScreen = async (options: RenderOptions = {}) => {
  const user = userEvent.setup();

  renderWithProviders(
    <>
      <Routes>
        <Route path={HOME_ROUTE} element={<p>첫 화면</p>} />
        <Route path={PREVIOUS_ROUTE} element={<PreviousScreenStub />} />
        <Route path={PASSWORD_CHANGE_ROUTE} element={<PasswordChangeScreen />} />
      </Routes>
      <LocationProbe />
      <SessionProbe />
    </>,
    {
      route: options.fromPreviousScreen === true ? PREVIOUS_ROUTE : PASSWORD_CHANGE_ROUTE,
      fetch: options.fetch,
      session: options.session ?? SYNTHETIC_SESSION,
      withSessionProvider: true,
    },
  );

  if (options.fromPreviousScreen === true) {
    await user.click(screen.getByRole('button', { name: '앞 화면에서 이동' }));
  }

  return { user };
};

const currentBox = (): HTMLElement => screen.getByLabelText(t.fields.currentPassword);
const newBox = (): HTMLElement => screen.getByLabelText(t.fields.newPassword);
const confirmBox = (): HTMLElement => screen.getByLabelText(t.fields.confirmPassword);
const submitButton = (): HTMLElement => screen.getByRole('button', { name: t.actions.submit });

const fillDraft = async (
  user: ReturnType<typeof userEvent.setup>,
  overrides: Partial<PasswordDraft> = {},
): Promise<void> => {
  const draft = passwordDraftFixture(overrides);

  if (draft.currentPassword !== '') await user.type(currentBox(), draft.currentPassword);
  if (draft.newPassword !== '') await user.type(newBox(), draft.newPassword);
  if (draft.confirmPassword !== '') await user.type(confirmBox(), draft.confirmPassword);
};

describe('PasswordChangeScreen 변경 성공', () => {
  it('현재 비밀번호와 새 비밀번호만 보낸다', async () => {
    const recording = createRecordingFetch([changeRoute(() => noContentResponse())]);
    const { user } = await renderScreen({ fetch: recording.fetch });
    const draft = passwordDraftFixture();

    await fillDraft(user);
    await user.click(submitButton());

    expect(await screen.findByText(t.toast.changed)).toBeInTheDocument();
    expect(recording.bodies()).toEqual([
      { currentPassword: draft.currentPassword, newPassword: draft.newPassword },
    ]);
  });
});
