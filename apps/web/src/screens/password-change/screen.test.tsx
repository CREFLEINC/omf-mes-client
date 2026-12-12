import { messages } from '@omf-mes/i18n';
import { createEvent, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation, useNavigate } from 'react-router';
import { describe, expect, it } from 'vitest';

import { SessionProvider, useSession, type Session } from '../../patterns/session';
import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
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

const TOO_SHORT = 'S'.repeat(MIN_NEW_PASSWORD_LENGTH - 1);

const blockTexts = (block: Record<string, unknown>): string[] =>
  Object.values(block).flatMap((value): string[] => {
    if (typeof value === 'string') return [value];

    if (typeof value === 'function') {
      expect(value).toHaveLength(1);

      return [String((value as (argument: number) => string)(MIN_NEW_PASSWORD_LENGTH))];
    }

    if (typeof value === 'object' && value !== null) {
      return blockTexts(value as Record<string, unknown>);
    }

    return [];
  });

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

const CHANGE_PASSWORD_PATH = '/app/users/me:change-password';

const noContentResponse = (): Response => new Response(null, { status: 204 });

const changeRoute = (respond: (request: Request) => Response): StubRoute => ({
  match: (request) => new URL(request.url).pathname === CHANGE_PASSWORD_PATH,
  respond,
});

const createCountingFetch = (
  routes: StubRoute[],
  hold = false,
): { fetch: StubFetch; count: () => number; bodies: () => unknown[]; release: () => void } => {
  const stub = createStubFetch(routes);
  const sent: unknown[] = [];
  let release = (): void => {
  };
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

const SYNTHETIC_SESSION: Session = {
  userId: 8101,
  loginId: 'SYN-LOGIN-01',
  userName: '합성 사용자 가',
  departmentId: 8201,
  lastLoginAt: '2026-08-17T09:12:00+09:00',
  scopes: [{ businessUnitId: 8301, plantId: 8401 }],
  mustChangePassword: false,
  roles: ['SYN_ROLE_A'],
};

const SessionProbe = () => {
  const { session, signIn } = useSession();

  return (
    <>
      <button
        type="button"
        onClick={() => {
          signIn(SYNTHETIC_SESSION);
        }}
      >
        세션 담기
      </button>
      <output data-testid="stored-session">
        {session === null ? '없음' : JSON.stringify(session)}
      </output>
    </>
  );
};

const storedSession = (): string => screen.getByTestId('stored-session').textContent ?? '';

interface RenderOptions {
  fetch?: StubFetch;
  session?: boolean;
}

const renderScreen = (options: RenderOptions = {}) => {
  const user = userEvent.setup();
  const result = renderWithProviders(
    <SessionProvider>
      <PasswordChangeScreen />
      <LocationProbe />
      {options.session === true && <SessionProbe />}
    </SessionProvider>,
    { route: PASSWORD_CHANGE_ROUTE, fetch: options.fetch, session: null },
  );

  return { user, ...result };
};

const renderAfterNavigation = async () => {
  const user = userEvent.setup();
  const result = renderWithProviders(
    <>
      <Routes>
        <Route path={PREVIOUS_ROUTE} element={<PreviousScreenStub />} />
        <Route path={PASSWORD_CHANGE_ROUTE} element={<PasswordChangeScreen />} />
      </Routes>
      <LocationProbe />
    </>,
    { route: PREVIOUS_ROUTE },
  );

  await user.click(screen.getByRole('button', { name: '앞 화면에서 이동' }));

  return { user, ...result };
};

const currentBox = (): HTMLElement => screen.getByLabelText(t.fields.currentPassword);
const newBox = (): HTMLElement => screen.getByLabelText(t.fields.newPassword);
const confirmBox = (): HTMLElement => screen.getByLabelText(t.fields.confirmPassword);
const submitButton = (): HTMLElement => screen.getByRole('button', { name: t.actions.submit });
const cancelButton = (): HTMLElement =>
  screen.getByRole('button', { name: messages.common.cancel });
const currentPath = (): string => screen.getByTestId('location').textContent ?? '';

const errorTextFor = (box: HTMLElement): string =>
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

describe('PasswordChangeScreen — 셸 안에 선다', () => {
  it('제목과 경로가 선다', () => {
    renderScreen();

    expect(screen.getByRole('heading', { name: t.title })).toBeInTheDocument();

    const breadcrumb = screen.getByRole('navigation');

    expect(breadcrumb).toHaveTextContent(t.title);
    expect(within(breadcrumb).getAllByRole('listitem')).toHaveLength(1);
  });

  it('세 칸이 접근 가능한 이름으로 서고 전부 가려진 칸이다', () => {
    renderScreen();

    for (const box of [currentBox(), newBox(), confirmBox()]) {
      expect(box).toHaveAttribute('type', 'password');
    }
  });

  it('칸마다 자동완성 힌트가 제 몫으로 다르다', () => {
    renderScreen();

    expect(currentBox()).toHaveAttribute('autocomplete', 'current-password');
    expect(newBox()).toHaveAttribute('autocomplete', 'new-password');
    expect(confirmBox()).toHaveAttribute('autocomplete', 'new-password');
  });

  it('안내 문구가 최소 길이 상수를 주입받는다', () => {
    renderScreen();

    expect(
      screen.getByRole('button', { name: t.notice(MIN_NEW_PASSWORD_LENGTH) }),
    ).toBeInTheDocument();

    expect(t.notice(MIN_NEW_PASSWORD_LENGTH + 1)).not.toBe(t.notice(MIN_NEW_PASSWORD_LENGTH));
    expect(t.notice(MIN_NEW_PASSWORD_LENGTH)).toContain(String(MIN_NEW_PASSWORD_LENGTH));
  });

  it('안내 문구가 화면이 막는 규칙을 둘 다 말한다', () => {
    renderScreen();

    const notice = t.notice(MIN_NEW_PASSWORD_LENGTH);

    expect(screen.getByRole('button', { name: notice })).toBeInTheDocument();
    expect(notice).toContain(String(MIN_NEW_PASSWORD_LENGTH));
    expect(notice).toContain(t.fields.currentPassword);
  });
});

describe('PasswordChangeScreen — 인라인 오류', () => {
  it('새 비밀번호가 최소 길이보다 짧으면 그 칸에 오류가 붙는다', async () => {
    const { user } = renderScreen();

    await user.type(newBox(), TOO_SHORT);

    expect(newBox()).toBeInvalid();
    expect(errorTextFor(newBox())).toContain(t.validation.tooShort(MIN_NEW_PASSWORD_LENGTH));
  });

  it('최소 길이를 채우면 그 오류가 사라진다', async () => {
    const { user } = renderScreen();

    await user.type(newBox(), TOO_SHORT);

    expect(newBox()).toBeInvalid();

    await user.type(newBox(), 'S');

    expect(newBox()).toBeValid();
    expect(screen.queryByText(t.validation.tooShort(MIN_NEW_PASSWORD_LENGTH))).toBeNull();
  });

  it('새 비밀번호와 확인 값이 다르면 두 칸 모두에 오류가 붙는다', async () => {
    const { user } = renderScreen();

    await fillDraft(user, { confirmPassword: 'SYN-NEXT-0002' });

    expect(newBox()).toBeInvalid();
    expect(confirmBox()).toBeInvalid();
    expect(errorTextFor(newBox())).toContain(t.validation.confirmMismatch);
    expect(errorTextFor(confirmBox())).toContain(t.validation.confirmMismatch);
  });

  it('길이도 모자라고 확인 값도 다르면 두 칸에 각자의 문장이 붙는다', async () => {
    const { user } = renderScreen();

    await fillDraft(user, { newPassword: TOO_SHORT, confirmPassword: `${TOO_SHORT}-X` });

    expect(errorTextFor(newBox())).toContain(t.validation.tooShort(MIN_NEW_PASSWORD_LENGTH));
    expect(errorTextFor(confirmBox())).toContain(t.validation.confirmMismatch);
    expect(newBox()).toBeInvalid();
    expect(confirmBox()).toBeInvalid();
  });

  it('새 비밀번호가 현재 비밀번호와 같으면 그 칸에 오류가 붙는다', async () => {
    const { user } = renderScreen();

    const same = 'SYN-CURRENT-0001';

    await fillDraft(user, { currentPassword: same, newPassword: same, confirmPassword: same });

    expect(errorTextFor(newBox())).toContain(t.validation.sameAsCurrent);
  });

  it('빈 칸에는 오류를 그리지 않는다', async () => {
    const { user } = renderScreen();

    await user.type(newBox(), TOO_SHORT);

    expect(newBox()).toBeInvalid();

    expect(currentBox()).toBeValid();
    expect(confirmBox()).toBeValid();
  });
});

describe('PasswordChangeScreen — 「변경」의 활성 조건', () => {
  it('아무것도 치지 않았으면 잠겨 있고 사유가 붙어 있다', () => {
    renderScreen();

    expect(submitButton()).toBeDisabled();

    const reason = screen.getByText(t.actionReasons.incomplete);

    expect(reason.id).not.toBe('');
    expect(submitButton()).toHaveAttribute('aria-describedby', reason.id);
  });

  it('사유가 「변경」과 같은 세로 묶음(.field-cell) 안에 선다', () => {
    renderScreen();

    const reason = screen.getByText(t.actionReasons.incomplete);
    const cell = submitButton().closest('.field-cell');

    expect(cell).not.toBeNull();
    expect(cell).toContainElement(reason);
  });

  it('칸 열과 액션 줄이 같은 폭 상한 컨테이너 안에 선다', () => {
    const { container } = renderScreen();

    const fields = container.querySelector('.password-fields');
    const actions = container.querySelector('.form-actions');
    const capped = fields?.closest('.password-form');

    expect(capped).not.toBeNull();
    expect(actions?.closest('.password-form')).toBe(capped);
  });

  it('칸은 다 찼지만 규칙이 깨졌으면 잠기고 사유가 칸의 오류를 가리킨다', async () => {
    const { user } = renderScreen();

    await fillDraft(user, { newPassword: TOO_SHORT, confirmPassword: TOO_SHORT });

    expect(submitButton()).toBeDisabled();
    expect(screen.getByText(t.actionReasons.invalid)).toBeInTheDocument();
  });

  it('세 칸에 공백만 쳐도 「변경」이 열린다', async () => {
    const { user } = renderScreen();

    const spaces = ' '.repeat(MIN_NEW_PASSWORD_LENGTH);

    await user.type(currentBox(), 'SYN-CURRENT-0002');
    await user.type(newBox(), spaces);
    await user.type(confirmBox(), spaces);

    expect(submitButton()).toBeEnabled();
    expect(screen.queryByText(t.actionReasons.incomplete)).toBeNull();
  });

  it('세 칸이 규칙을 만족하면 열리고 사유가 사라진다', async () => {
    const { user } = renderScreen();

    await fillDraft(user);

    expect(submitButton()).toBeEnabled();

    expect(screen.queryByText(t.actionReasons.incomplete)).toBeNull();
    expect(screen.queryByText(t.actionReasons.invalid)).toBeNull();
    expect(submitButton()).not.toHaveAttribute('aria-describedby');
  });

  it('기본 제출을 막는다', async () => {
    const { user } = renderScreen();

    await fillDraft(user);

    const form = submitButton().closest('form');

    if (!(form instanceof HTMLFormElement)) {
      throw new Error('비밀번호 변경 폼을 찾지 못했습니다');
    }

    const submitEvent = createEvent.submit(form);

    fireEvent(form, submitEvent);

    expect(submitEvent.defaultPrevented).toBe(true);
  });
});

describe('PasswordChangeScreen — 취소', () => {
  it('직접 진입이면 관리웹 첫 화면으로 간다', async () => {
    const { user } = renderScreen();

    expect(currentPath()).toBe(PASSWORD_CHANGE_ROUTE);

    await user.click(cancelButton());

    expect(currentPath()).toBe(HOME_ROUTE);
  });

  it('앱 안에서 이동해 들어왔으면 앞 화면으로 돌아간다', async () => {
    const { user } = await renderAfterNavigation();

    expect(currentPath()).toBe(PASSWORD_CHANGE_ROUTE);

    await user.click(cancelButton());

    expect(currentPath()).toBe(PREVIOUS_ROUTE);
  });

  it('취소는 제출 버튼이 아니다', () => {
    renderScreen();

    expect(cancelButton()).toHaveAttribute('type', 'button');
  });
});

describe('PasswordChangeScreen — 두지 않은 것', () => {
  it('잠금·시도 횟수·강도·조합 규칙을 말하지 않는다', async () => {
    const { user } = renderScreen();

    await fillDraft(user, { newPassword: TOO_SHORT, confirmPassword: TOO_SHORT });

    expect(errorTextFor(newBox())).toContain(t.validation.tooShort(MIN_NEW_PASSWORD_LENGTH));

    const text = document.body.textContent ?? '';

    for (const phrase of FORBIDDEN_PHRASES) {
      expect(text).not.toContain(phrase);
    }

    expect(screen.queryByRole('meter')).toBeNull();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('401 본문에 남은 횟수가 실려 와도 화면에 나오지 않는다', async () => {
    const { user } = renderScreen({
      fetch: createStubFetch([
        changeRoute(() => jsonResponse(mismatchBodyWithAttemptsHint(), { status: 401 })),
      ]),
    });

    await fillDraft(user);
    await user.click(submitButton());

    expect(await screen.findByText(t.validation.currentMismatch)).toBeInTheDocument();

    const text = document.body.textContent ?? '';

    for (const phrase of FORBIDDEN_PHRASES) {
      expect(text).not.toContain(phrase);
    }

    expect(text).not.toContain('3회');
    expect(screen.queryByText('3')).toBeNull();
  });

  it('문구 블록에도 그 말들이 없다', () => {
    const texts = blockTexts(t);

    expect(texts).toContain(t.title);
    expect(texts).toContain(t.notice(MIN_NEW_PASSWORD_LENGTH));

    for (const phrase of FORBIDDEN_PHRASES) {
      for (const text of texts) {
        expect(text).not.toContain(phrase);
      }
    }
  });
});

describe('PasswordChangeScreen — 보내기와 성공', () => {
  it('204를 받으면 알림이 뜨고 세 칸이 전부 빈다', async () => {
    const { user } = renderScreen({
      fetch: createStubFetch([changeRoute(() => noContentResponse())]),
    });

    await fillDraft(user);
    await user.click(submitButton());

    expect(await screen.findByText(t.toast.changed)).toBeInTheDocument();

    expect(currentBox()).toHaveValue('');
    expect(newBox()).toHaveValue('');
    expect(confirmBox()).toHaveValue('');
  });

  it('성공 알림이 성공의 어조로 뜬다', async () => {
    const { user } = renderScreen({
      fetch: createStubFetch([changeRoute(() => noContentResponse())]),
    });

    await fillDraft(user);
    await user.click(submitButton());

    const notice = await screen.findByText(t.toast.changed);
    const live = notice.closest('[aria-live]');

    expect(live).not.toBeNull();
    expect(live?.getAttribute('aria-live')).toBe('polite');
  });

  it('204를 받아도 주소가 그대로다', async () => {
    const { user } = renderScreen({
      fetch: createStubFetch([changeRoute(() => noContentResponse())]),
    });

    await fillDraft(user);
    await user.click(submitButton());

    expect(await screen.findByText(t.toast.changed)).toBeInTheDocument();

    expect(currentPath()).toBe(PASSWORD_CHANGE_ROUTE);
  });

  it('204를 받아도 세션이 그대로다', async () => {
    const { user } = renderScreen({
      fetch: createStubFetch([changeRoute(() => noContentResponse())]),
      session: true,
    });

    await user.click(screen.getByRole('button', { name: '세션 담기' }));

    const before = storedSession();

    expect(before).toContain(SYNTHETIC_SESSION.loginId);

    await fillDraft(user);
    await user.click(submitButton());

    expect(await screen.findByText(t.toast.changed)).toBeInTheDocument();

    expect(storedSession()).toBe(before);
  });

  it('나가는 중에는 「변경」이 잠기고 사유가 그 사정을 말한다', async () => {
    const counting = createCountingFetch([changeRoute(() => noContentResponse())], true);
    const { user } = renderScreen({ fetch: counting.fetch });

    await fillDraft(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(submitButton()).toBeDisabled();
    });

    expect(screen.getByText(t.actionReasons.submitting)).toBeInTheDocument();

    counting.release();

    expect(await screen.findByText(t.toast.changed)).toBeInTheDocument();
  });

  it('나가는 중에 규칙을 깨뜨려도 사유는 기다리는 중임을 말한다', async () => {
    const counting = createCountingFetch([changeRoute(() => noContentResponse())], true);
    const { user } = renderScreen({ fetch: counting.fetch });

    await fillDraft(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(submitButton()).toBeDisabled();
    });

    await user.type(confirmBox(), 'X');

    expect(screen.getByText(t.actionReasons.submitting)).toBeInTheDocument();
    expect(screen.queryByText(t.actionReasons.invalid)).toBeNull();

    counting.release();

    expect(await screen.findByText(t.toast.changed)).toBeInTheDocument();
  });

  it('나가는 중에 값을 고쳐도 요청이 끊기지 않는다', async () => {
    const counting = createCountingFetch([changeRoute(() => noContentResponse())], true);
    const { user } = renderScreen({ fetch: counting.fetch });

    await fillDraft(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(submitButton()).toBeDisabled();
    });

    await user.type(currentBox(), 'X');

    counting.release();

    expect(await screen.findByText(t.toast.changed)).toBeInTheDocument();
    expect(counting.count()).toBe(1);
  });

  it('보낼 수 없는 상태에서는 Enter로도 폼 제출로도 요청이 나가지 않는다', async () => {
    const counting = createCountingFetch([changeRoute(() => noContentResponse())]);
    const { user } = renderScreen({ fetch: counting.fetch });

    await user.type(currentBox(), 'SYN-CURRENT-01');
    await user.type(newBox(), '{Enter}');

    expect(counting.count()).toBe(0);

    const form = submitButton().closest('form');

    if (!(form instanceof HTMLFormElement)) {
      throw new Error('비밀번호 변경 폼을 찾지 못했습니다');
    }

    fireEvent.submit(form);

    expect(counting.count()).toBe(0);

    const draft = passwordDraftFixture();

    await fillDraft(user, { currentPassword: '' });
    await user.click(submitButton());

    expect(await screen.findByText(t.toast.changed)).toBeInTheDocument();
    expect(counting.bodies()).toEqual([
      { currentPassword: 'SYN-CURRENT-01', newPassword: draft.newPassword },
    ]);
  });
});

describe('PasswordChangeScreen — 현재 비밀번호 불일치(401)', () => {
  const mismatchFetch = (): StubFetch =>
    createStubFetch([changeRoute(() => jsonResponse(currentMismatchBody(), { status: 401 }))]);

  it('401이면 현재 비밀번호 칸에 인라인 오류가 서고 배너는 서지 않는다', async () => {
    const { user } = renderScreen({ fetch: mismatchFetch() });

    await fillDraft(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(currentBox()).toBeInvalid();
    });

    expect(errorTextFor(currentBox())).toContain(t.validation.currentMismatch);
    expect(screen.queryByRole('alert')).toBeNull();

    const draft = passwordDraftFixture();

    expect(currentBox()).toHaveValue(draft.currentPassword);
    expect(newBox()).toHaveValue(draft.newPassword);
    expect(confirmBox()).toHaveValue(draft.confirmPassword);
  });

  it('401 인라인과 화면이 잡은 인라인이 함께 선다', async () => {
    const { user } = renderScreen({ fetch: mismatchFetch() });

    await fillDraft(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(currentBox()).toBeInvalid();
    });

    await user.clear(newBox());
    await user.type(newBox(), TOO_SHORT);

    expect(errorTextFor(currentBox())).toContain(t.validation.currentMismatch);
    expect(errorTextFor(newBox())).toContain(t.validation.tooShort(MIN_NEW_PASSWORD_LENGTH));
  });

  it('401 뒤 현재 비밀번호 칸을 고치면 그 오류가 걷힌다', async () => {
    const { user } = renderScreen({ fetch: mismatchFetch() });

    await fillDraft(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(currentBox()).toBeInvalid();
    });

    await user.type(currentBox(), 'X');

    expect(currentBox()).toBeValid();
    expect(screen.queryByText(t.validation.currentMismatch)).toBeNull();
  });

  it('401 뒤 다른 칸을 고치면 그 오류가 남아 있다', async () => {
    const { user } = renderScreen({ fetch: mismatchFetch() });

    await fillDraft(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(currentBox()).toBeInvalid();
    });

    await user.type(newBox(), 'X');

    expect(currentBox()).toBeInvalid();
    expect(errorTextFor(currentBox())).toContain(t.validation.currentMismatch);
  });
});

describe('PasswordChangeScreen — 서버가 준 검증 실패(400)', () => {
  const invalidFetch = (body: unknown): StubFetch =>
    createStubFetch([changeRoute(() => jsonResponse(body, { status: 400 }))]);

  it('입력칸이 있는 이름을 지목하면 그 칸에 인라인으로 서고 배너는 서지 않는다', async () => {
    const { user } = renderScreen({
      fetch: invalidFetch(fieldErrorBody('newPassword', '합성 칸 오류 문구입니다.')),
    });

    await fillDraft(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(newBox()).toBeInvalid();
    });

    expect(errorTextFor(newBox())).toContain('합성 칸 오류 문구입니다.');
    expect(screen.queryByText(t.banner.failureTitle)).toBeNull();
  });

  it('화면 수준 오류는 배너에 서고 인라인은 서지 않는다', async () => {
    const { user } = renderScreen({ fetch: invalidFetch(currentMismatchBody()) });

    await fillDraft(user);
    await user.click(submitButton());

    expect(await screen.findByText(t.banner.failureTitle)).toBeInTheDocument();
    expect(currentBox()).toBeValid();
    expect(newBox()).toBeValid();
  });

  it('모르는 이름을 지목하면 배너로 올라간다', async () => {
    const { user } = renderScreen({
      fetch: invalidFetch(fieldErrorBody('unknownField', '합성 모르는 칸 문구입니다.')),
    });

    await fillDraft(user);
    await user.click(submitButton());

    expect(await screen.findByText(/합성 모르는 칸 문구입니다\./)).toBeInTheDocument();
    expect(currentBox()).toBeValid();
    expect(newBox()).toBeValid();
  });

  it('확인 칸을 지목해도 그 칸에 인라인으로 서지 않는다', async () => {
    const { user } = renderScreen({
      fetch: invalidFetch(fieldErrorBody('confirmPassword', '합성 확인 칸 문구입니다.')),
    });

    await fillDraft(user);
    await user.click(submitButton());

    expect(await screen.findByText(/합성 확인 칸 문구입니다\./)).toBeInTheDocument();
    expect(confirmBox()).toBeValid();
  });

  it('빈 문구만 오면 공용 안내와 다시 시도가 선다', async () => {
    const { user } = renderScreen({
      fetch: invalidFetch(errorItemsBody([{ scope: 'screen', code: 'SYN_CODE_L', message: '  ' }])),
    });

    await fillDraft(user);
    await user.click(submitButton());

    expect(await screen.findByText(messages.httpError.description)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: messages.common.retry })).toBeInTheDocument();
  });
});

describe('PasswordChangeScreen — 통신 실패와 가를 근거 없음', () => {
  const failingFetch = (): { fetch: StubFetch; count: () => number; keys: () => string[] } => {
    const keys: string[] = [];
    const fetch: StubFetch = async (request) => {
      keys.push(request.headers.get('Idempotency-Key') ?? '');

      return Promise.reject(new Error('연결 실패(합성)'));
    };

    return { fetch, count: () => keys.length, keys: () => keys };
  };

  it('응답이 오지 않으면 이미 바뀌었을 수 있음을 배너가 알리고 다시 시도가 선다', async () => {
    const failing = failingFetch();
    const { user } = renderScreen({ fetch: failing.fetch });

    await fillDraft(user);
    await user.click(submitButton());

    expect(await screen.findByText(t.banner.networkUnconfirmed)).toBeInTheDocument();
    expect(screen.getByText(t.banner.networkUnconfirmed).textContent).toContain(
      '이미 바뀌었을 수 있습니다',
    );
    expect(screen.getByRole('button', { name: messages.common.retry })).toBeInTheDocument();
  });

  it('다시 시도로 나간 요청의 멱등 키가 첫 요청과 같다', async () => {
    const failing = failingFetch();
    const { user } = renderScreen({ fetch: failing.fetch });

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

  it('값을 고쳐 다시 보내면 멱등 키가 첫 요청과 다르다', async () => {
    const failing = failingFetch();
    const { user } = renderScreen({ fetch: failing.fetch });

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

  it('가를 근거 없는 응답 뒤 다시 시도도 같은 키로 나간다', async () => {
    const keys: string[] = [];
    const { user } = renderScreen({
      fetch: async (request) => {
        keys.push(request.headers.get('Idempotency-Key') ?? '');

        return jsonResponse({}, { status: 500 });
      },
    });

    await fillDraft(user);
    await user.click(submitButton());

    expect(await screen.findByText(messages.httpError.description)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(keys).toHaveLength(2);
    });

    expect(keys[1]).toBe(keys[0]);
  });

  it('가를 근거 없는 응답에 상태 코드가 화면에 없다', async () => {
    const { user } = renderScreen({
      fetch: createStubFetch([changeRoute(() => jsonResponse({}, { status: 500 }))]),
    });

    await fillDraft(user);
    await user.click(submitButton());

    expect(await screen.findByText(messages.httpError.description)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('500');
  });

  it('통신 실패 배너는 다른 칸을 고쳐도 걷힌다', async () => {
    const failing = failingFetch();
    const { user } = renderScreen({ fetch: failing.fetch });

    await fillDraft(user);
    await user.click(submitButton());

    expect(await screen.findByText(t.banner.networkUnconfirmed)).toBeInTheDocument();

    await user.type(newBox(), 'X');

    expect(screen.queryByText(t.banner.networkUnconfirmed)).toBeNull();
  });

  it('401 인라인은 다른 칸을 고쳐도 남고 그 칸을 고치면 걷힌다', async () => {
    const { user } = renderScreen({
      fetch: createStubFetch([
        changeRoute(() => jsonResponse(currentMismatchBody(), { status: 401 })),
      ]),
    });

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

  it('서버가 준 오류가 서 있어도 「변경」은 열려 있다', async () => {
    const { user } = renderScreen({
      fetch: createStubFetch([
        changeRoute(() => jsonResponse(currentMismatchBody(), { status: 401 })),
      ]),
    });

    await fillDraft(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(currentBox()).toBeInvalid();
    });

    expect(submitButton()).toBeEnabled();

    await user.clear(newBox());
    await user.type(newBox(), TOO_SHORT);

    expect(submitButton()).toBeDisabled();
  });
});

describe('PasswordChangeScreen — 나가는 중에 값을 고친 뒤 응답이 온다', () => {
  it('나가는 중 규칙을 깨뜨린 칸에 서버 문구가 도착하면 서버 문구가 선다', async () => {
    const counting = createCountingFetch(
      [
        changeRoute(() =>
          jsonResponse(fieldErrorBody('newPassword', '합성 서버 지적입니다.'), { status: 400 }),
        ),
      ],
      true,
    );
    const { user } = renderScreen({ fetch: counting.fetch });

    await fillDraft(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(submitButton()).toBeDisabled();
    });

    await user.clear(newBox());
    await user.type(newBox(), TOO_SHORT);

    expect(errorTextFor(newBox())).toContain(t.validation.tooShort(MIN_NEW_PASSWORD_LENGTH));

    counting.release();

    await waitFor(() => {
      expect(errorTextFor(newBox())).toContain('합성 서버 지적입니다.');
    });
  });

  it('나가는 중 값을 깨뜨린 뒤 통신 실패해도 다시 시도가 같은 키로 되보낸다', async () => {
    const keys: string[] = [];
    let release = (): void => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { user } = renderScreen({
      fetch: async (request) => {
        keys.push(request.headers.get('Idempotency-Key') ?? '');

        if (keys.length === 1) await gate;

        return Promise.reject(new Error('연결 실패(합성)'));
      },
    });

    await fillDraft(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(submitButton()).toBeDisabled();
    });

    await user.type(confirmBox(), 'X');

    release();

    expect(await screen.findByText(t.banner.networkUnconfirmed)).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(keys).toHaveLength(2);
    });

    expect(keys[1]).toBe(keys[0]);
  });

  it('400에 칸 오류와 화면 오류가 함께 오면 인라인과 배너가 함께 선다', async () => {
    const { user } = renderScreen({
      fetch: createStubFetch([
        changeRoute(() =>
          jsonResponse(
            errorItemsBody([
              {
                scope: 'field',
                field: 'currentPassword',
                code: 'SYN_CODE_M',
                message: '합성 칸 지적입니다.',
              },
              { scope: 'screen', code: 'SYN_CODE_N', message: '합성 화면 지적입니다.' },
            ]),
            { status: 400 },
          ),
        ),
      ]),
    });

    await fillDraft(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(currentBox()).toBeInvalid();
    });

    expect(errorTextFor(currentBox())).toContain('합성 칸 지적입니다.');
    expect(screen.getByText(/합성 화면 지적입니다\./)).toBeInTheDocument();
    expect(screen.getByText(t.banner.failureTitle)).toBeInTheDocument();
  });
});
