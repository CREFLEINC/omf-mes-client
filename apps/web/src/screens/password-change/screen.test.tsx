import { messages } from '@omf-mes/i18n';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation, useNavigate } from 'react-router';
import { describe, expect, it } from 'vitest';

import { useSession, type Session } from '../../patterns/session';
import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import {
  currentMismatchBody,
  errorItemsBody,
  fieldErrorBody,
  mismatchBodyWithAttemptsHint,
  passwordDraftFixture,
} from './fixtures';
import { MIN_NEW_PASSWORD_LENGTH, type PasswordDraft } from './password-draft';
import { PasswordChangeScreen } from './screen';

const t = messages.passwordChange;

const PASSWORD_CHANGE_ROUTE = '/system/password-change';
const HOME_ROUTE = '/';
const PREVIOUS_ROUTE = '/system/synthetic-previous';
const CHANGE_PASSWORD_PATH = '/app/users/me:change-password';

const TOO_SHORT = 'S'.repeat(MIN_NEW_PASSWORD_LENGTH - 1);

const FORCED_SESSION: Session = { ...SYNTHETIC_SESSION, mustChangePassword: true };

const FORBIDDEN_PHRASES = [
  '잠기',
  '잠깁',
  '잠긴',
  '잠금',
  '시도 횟수',
  '남은 횟수',
  '강도',
  '대문자',
  '특수문자',
  '재사용',
  '다시 로그인',
  '로그아웃',
];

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

const failingFetch = (): { fetch: StubFetch; count: () => number; keys: () => string[] } => {
  const keys: string[] = [];
  const fetch: StubFetch = async (request) => {
    keys.push(request.headers.get('Idempotency-Key') ?? '');

    return Promise.reject(new Error('연결 실패(합성)'));
  };

  return { fetch, count: () => keys.length, keys: () => keys };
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
const cancelButton = (): HTMLElement =>
  screen.getByRole('button', { name: messages.common.cancel });
const currentPath = (): string => screen.getByTestId('location').textContent ?? '';
const storedSession = (): string => screen.getByTestId('stored-session').textContent ?? '';

const messageFor = (box: HTMLElement): string =>
  (box.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .filter((id) => id !== '')
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .join(' ');

const fillDraft = async (
  user: ReturnType<typeof userEvent.setup>,
  overrides: Partial<PasswordDraft> = {},
): Promise<void> => {
  const draft = passwordDraftFixture(overrides);

  if (draft.currentPassword !== '') await user.type(currentBox(), draft.currentPassword);
  if (draft.newPassword !== '') await user.type(newBox(), draft.newPassword);
  if (draft.confirmPassword !== '') await user.type(confirmBox(), draft.confirmPassword);
};

describe('PasswordChangeScreen 처음 모습', () => {
  it('제목과 가려진 세 칸이 자동완성 힌트와 함께 보인다', async () => {
    await renderScreen();

    expect(screen.getByRole('heading', { name: t.title })).toBeInTheDocument();

    expect(currentBox()).toHaveAttribute('type', 'password');
    expect(newBox()).toHaveAttribute('type', 'password');
    expect(confirmBox()).toHaveAttribute('type', 'password');

    expect(currentBox()).toHaveAttribute('autocomplete', 'current-password');
    expect(newBox()).toHaveAttribute('autocomplete', 'new-password');
    expect(confirmBox()).toHaveAttribute('autocomplete', 'new-password');
  });

  it('규칙 안내가 새 비밀번호 칸 아래에 처음부터 보인다', async () => {
    await renderScreen();

    expect(messageFor(newBox())).toBe(t.notice(MIN_NEW_PASSWORD_LENGTH));
  });

  it('변경 단추가 처음부터 열려 있다', async () => {
    await renderScreen();

    expect(submitButton()).toBeEnabled();
  });

  it('임시 비밀번호 안내는 강제 변경일 때만 보인다', async () => {
    await renderScreen();

    expect(screen.queryByText(t.forcedNotice)).toBeNull();
  });
});

describe('PasswordChangeScreen 오류가 나타나는 때', () => {
  it('입력하는 동안에는 오류가 없고 칸을 벗어나면 나타난다', async () => {
    const { user } = await renderScreen();

    await user.type(newBox(), TOO_SHORT);

    expect(newBox()).toBeValid();
    expect(messageFor(newBox())).toBe(t.notice(MIN_NEW_PASSWORD_LENGTH));

    await user.tab();

    expect(newBox()).toBeInvalid();
    expect(messageFor(newBox())).toBe(t.validation.tooShort(MIN_NEW_PASSWORD_LENGTH));
  });

  it('고쳐서 맞으면 오류가 바로 사라지고 규칙 안내로 돌아간다', async () => {
    const { user } = await renderScreen();

    await user.type(newBox(), TOO_SHORT);
    await user.tab();
    await user.type(newBox(), 'S');

    expect(newBox()).toBeValid();
    expect(messageFor(newBox())).toBe(t.notice(MIN_NEW_PASSWORD_LENGTH));
  });

  it('확인 값이 다르면 확인 칸에만 오류가 붙는다', async () => {
    const { user } = await renderScreen();

    await fillDraft(user, { confirmPassword: 'SYN-OTHER-0001' });
    await user.tab();

    expect(confirmBox()).toBeInvalid();
    expect(messageFor(confirmBox())).toBe(t.validation.confirmMismatch);
    expect(newBox()).toBeValid();
  });

  it('새 비밀번호가 현재 비밀번호와 같으면 새 비밀번호 칸에 오류가 붙는다', async () => {
    const { user } = await renderScreen();
    const draft = passwordDraftFixture();

    await user.type(currentBox(), draft.currentPassword);
    await user.type(newBox(), draft.currentPassword);
    await user.tab();

    expect(messageFor(newBox())).toBe(t.validation.sameAsCurrent);
  });

  it('빈 칸은 벗어나도 오류가 없다', async () => {
    const { user } = await renderScreen();

    await user.click(currentBox());
    await user.tab();
    await user.tab();
    await user.tab();

    expect(currentBox()).toBeValid();
    expect(newBox()).toBeValid();
    expect(confirmBox()).toBeValid();
  });
});

describe('PasswordChangeScreen 변경 단추', () => {
  it('빈 채로 누르면 요청 없이 칸마다 이유를 보이고 첫 칸으로 커서를 옮긴다', async () => {
    const recording = createRecordingFetch([changeRoute(() => noContentResponse())]);
    const { user } = await renderScreen({ fetch: recording.fetch });

    await user.click(submitButton());

    expect(recording.count()).toBe(0);
    expect(currentBox()).toHaveFocus();
    expect(messageFor(currentBox())).toBe(t.validation.currentRequired);
    expect(messageFor(newBox())).toBe(t.validation.newRequired);
    expect(messageFor(confirmBox())).toBe(t.validation.confirmRequired);
  });

  it('틀린 칸이 있으면 요청 없이 처음 틀린 칸으로 커서를 옮긴다', async () => {
    const recording = createRecordingFetch([changeRoute(() => noContentResponse())]);
    const { user } = await renderScreen({ fetch: recording.fetch });

    await fillDraft(user, { newPassword: TOO_SHORT, confirmPassword: TOO_SHORT });
    await user.keyboard('{Enter}');

    expect(recording.count()).toBe(0);
    expect(newBox()).toHaveFocus();
    expect(messageFor(newBox())).toBe(t.validation.tooShort(MIN_NEW_PASSWORD_LENGTH));
  });

  it('보내는 동안 다시 눌러도 요청이 한 번만 나간다', async () => {
    const recording = createRecordingFetch([changeRoute(() => noContentResponse())], true);
    const { user } = await renderScreen({ fetch: recording.fetch });

    await fillDraft(user);
    await user.keyboard('{Enter}');

    await waitFor(() => {
      expect(recording.count()).toBe(1);
    });

    await user.type(confirmBox(), '{Enter}');

    expect(recording.count()).toBe(1);

    recording.release();

    expect(await screen.findByText(t.toast.changed)).toBeInTheDocument();
  });
});

describe('PasswordChangeScreen 입력 확인', () => {
  it('눈 단추가 그 칸만 보였다 가렸다 한다', async () => {
    const { user } = await renderScreen();

    await user.click(screen.getByRole('button', { name: t.actions.show(t.fields.newPassword) }));

    expect(newBox()).toHaveAttribute('type', 'text');
    expect(currentBox()).toHaveAttribute('type', 'password');
    expect(confirmBox()).toHaveAttribute('type', 'password');

    await user.click(screen.getByRole('button', { name: t.actions.hide(t.fields.newPassword) }));

    expect(newBox()).toHaveAttribute('type', 'password');
  });

  it('Caps Lock 이 켜지면 입력 중인 칸 아래에 알린다', async () => {
    const { user } = await renderScreen();

    await user.click(currentBox());
    await user.keyboard('{CapsLock}');

    expect(messageFor(currentBox())).toContain(t.hints.capsLock);

    await user.tab();

    expect(messageFor(currentBox())).not.toContain(t.hints.capsLock);
  });
});

describe('PasswordChangeScreen 취소', () => {
  it('직접 들어왔으면 첫 화면으로 간다', async () => {
    const { user } = await renderScreen();

    await user.click(cancelButton());

    expect(currentPath()).toBe(HOME_ROUTE);
  });

  it('앱 안에서 이동해 들어왔으면 앞 화면으로 돌아간다', async () => {
    const { user } = await renderScreen({ fromPreviousScreen: true });

    await user.click(cancelButton());

    expect(currentPath()).toBe(PREVIOUS_ROUTE);
  });

  it('취소는 제출 단추가 아니다', async () => {
    await renderScreen();

    expect(cancelButton()).toHaveAttribute('type', 'button');
  });
});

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

  it('알림을 띄우고 들어오기 전 화면으로 돌아간다', async () => {
    const { user } = await renderScreen({
      fetch: createStubFetch([changeRoute(() => noContentResponse())]),
      fromPreviousScreen: true,
    });

    await fillDraft(user);
    await user.click(submitButton());

    const notice = await screen.findByText(t.toast.changed);

    expect(notice.closest('[aria-live]')?.getAttribute('aria-live')).toBe('polite');
    expect(currentPath()).toBe(PREVIOUS_ROUTE);
  });

  it('직접 들어왔으면 첫 화면으로 간다', async () => {
    const { user } = await renderScreen({
      fetch: createStubFetch([changeRoute(() => noContentResponse())]),
    });

    await fillDraft(user);
    await user.click(submitButton());

    expect(await screen.findByText(t.toast.changed)).toBeInTheDocument();
    expect(currentPath()).toBe(HOME_ROUTE);
  });

  it('로그인이 유지된다', async () => {
    const { user } = await renderScreen({
      fetch: createStubFetch([changeRoute(() => noContentResponse())]),
    });
    const before = storedSession();

    await fillDraft(user);
    await user.click(submitButton());

    expect(await screen.findByText(t.toast.changed)).toBeInTheDocument();
    expect(storedSession()).toBe(before);
  });
});

describe('PasswordChangeScreen 임시 비밀번호로 들어온 경우', () => {
  it('안내가 보인다', async () => {
    await renderScreen({ session: FORCED_SESSION });

    expect(screen.getByText(t.forcedNotice)).toBeInTheDocument();
  });

  it('취소하면 앞 화면이 아니라 첫 화면으로 간다', async () => {
    const { user } = await renderScreen({ session: FORCED_SESSION, fromPreviousScreen: true });

    await user.click(cancelButton());

    expect(currentPath()).toBe(HOME_ROUTE);
  });

  it('바꾸면 첫 화면으로 가고 강제 변경 표시가 풀린다', async () => {
    const { user } = await renderScreen({
      fetch: createStubFetch([changeRoute(() => noContentResponse())]),
      session: FORCED_SESSION,
      fromPreviousScreen: true,
    });

    await fillDraft(user);
    await user.click(submitButton());

    expect(await screen.findByText(t.toast.changed)).toBeInTheDocument();
    expect(currentPath()).toBe(HOME_ROUTE);
    expect(storedSession()).toBe(JSON.stringify(SYNTHETIC_SESSION));
  });
});

describe('PasswordChangeScreen 현재 비밀번호 불일치(401)', () => {
  const mismatchFetch = (body: unknown = currentMismatchBody()): StubFetch =>
    createStubFetch([changeRoute(() => jsonResponse(body, { status: 401 }))]);

  it('현재 비밀번호 칸에 오류를 보이고 그 칸으로 커서를 옮긴다', async () => {
    const { user } = await renderScreen({ fetch: mismatchFetch() });
    const draft = passwordDraftFixture();

    await fillDraft(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(currentBox()).toBeInvalid();
    });

    expect(messageFor(currentBox())).toBe(t.validation.currentMismatch);
    expect(currentBox()).toHaveFocus();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(currentPath()).toBe(PASSWORD_CHANGE_ROUTE);

    expect(currentBox()).toHaveValue(draft.currentPassword);
    expect(newBox()).toHaveValue(draft.newPassword);
    expect(confirmBox()).toHaveValue(draft.confirmPassword);
  });

  it('로그인이 풀리지 않는다', async () => {
    const { user } = await renderScreen({ fetch: mismatchFetch() });
    const before = storedSession();

    await fillDraft(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(currentBox()).toBeInvalid();
    });

    expect(storedSession()).toBe(before);
  });

  it('다른 칸을 고쳐도 남고 현재 비밀번호 칸을 고치면 사라진다', async () => {
    const { user } = await renderScreen({ fetch: mismatchFetch() });

    await fillDraft(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(currentBox()).toBeInvalid();
    });

    await user.type(newBox(), 'X');

    expect(currentBox()).toBeInvalid();

    await user.type(currentBox(), 'X');

    expect(currentBox()).toBeValid();
  });

  it('응답에 남은 횟수가 실려 와도 화면에 나오지 않는다', async () => {
    const { user } = await renderScreen({ fetch: mismatchFetch(mismatchBodyWithAttemptsHint()) });

    await fillDraft(user);
    await user.click(submitButton());

    expect(await screen.findByText(t.validation.currentMismatch)).toBeInTheDocument();

    const text = document.body.textContent ?? '';

    for (const phrase of FORBIDDEN_PHRASES) {
      expect(text).not.toContain(phrase);
    }

    expect(text).not.toContain('3회');
  });
});

describe('PasswordChangeScreen 서버가 준 검증 실패(400)', () => {
  const invalidFetch = (body: unknown): StubFetch =>
    createStubFetch([changeRoute(() => jsonResponse(body, { status: 400 }))]);

  it('입력칸을 지목하면 그 칸에 보이고 배너는 없다', async () => {
    const { user } = await renderScreen({
      fetch: invalidFetch(fieldErrorBody('newPassword', '합성 칸 오류 문구입니다.')),
    });

    await fillDraft(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(newBox()).toBeInvalid();
    });

    expect(messageFor(newBox())).toBe('합성 칸 오류 문구입니다.');
    expect(screen.queryByText(t.banner.failureTitle)).toBeNull();
  });

  it('화면 수준 오류는 배너에 보이고 칸에는 붙지 않는다', async () => {
    const { user } = await renderScreen({ fetch: invalidFetch(currentMismatchBody()) });

    await fillDraft(user);
    await user.click(submitButton());

    expect(await screen.findByText(t.banner.failureTitle)).toBeInTheDocument();
    expect(currentBox()).toBeValid();
    expect(newBox()).toBeValid();
  });

  it('입력칸이 없는 이름을 지목하면 배너로 올라간다', async () => {
    const { user } = await renderScreen({
      fetch: invalidFetch(fieldErrorBody('confirmPassword', '합성 확인 칸 문구입니다.')),
    });

    await fillDraft(user);
    await user.click(submitButton());

    expect(await screen.findByText(/합성 확인 칸 문구입니다\./)).toBeInTheDocument();
    expect(confirmBox()).toBeValid();
  });

  it('빈 문구만 오면 공용 안내와 다시 시도가 보인다', async () => {
    const { user } = await renderScreen({
      fetch: invalidFetch(errorItemsBody([{ scope: 'screen', code: 'SYN_CODE_L', message: '  ' }])),
    });

    await fillDraft(user);
    await user.click(submitButton());

    expect(await screen.findByText(messages.httpError.description)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: messages.common.retry })).toBeInTheDocument();
  });
});

describe('PasswordChangeScreen 통신 실패', () => {
  it('바뀌었는지 확인하지 못했다고 알리고 다시 시도를 둔다', async () => {
    const failing = failingFetch();
    const { user } = await renderScreen({ fetch: failing.fetch });

    await fillDraft(user);
    await user.click(submitButton());

    expect(await screen.findByText(t.banner.networkUnconfirmed)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: messages.common.retry })).toBeInTheDocument();
    expect(currentPath()).toBe(PASSWORD_CHANGE_ROUTE);
  });

  it('다시 시도는 첫 요청과 같은 멱등 키로 나간다', async () => {
    const failing = failingFetch();
    const { user } = await renderScreen({ fetch: failing.fetch });

    await fillDraft(user);
    await user.click(submitButton());

    await screen.findByText(t.banner.networkUnconfirmed);

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(failing.count()).toBe(2);
    });

    expect(failing.keys()[0]).toBeTruthy();
    expect(failing.keys()[1]).toBe(failing.keys()[0]);
  });

  it('값을 고쳐 다시 보내면 멱등 키가 달라진다', async () => {
    const failing = failingFetch();
    const { user } = await renderScreen({ fetch: failing.fetch });

    await fillDraft(user);
    await user.click(submitButton());

    await screen.findByText(t.banner.networkUnconfirmed);

    await user.clear(newBox());
    await user.clear(confirmBox());
    await user.type(newBox(), 'SYN-NEXT-0009');
    await user.type(confirmBox(), 'SYN-NEXT-0009');
    await user.click(submitButton());

    await waitFor(() => {
      expect(failing.count()).toBe(2);
    });

    expect(failing.keys()[1]).not.toBe(failing.keys()[0]);
  });
});
