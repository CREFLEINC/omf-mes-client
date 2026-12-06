import { messages } from '@omf-mes/i18n';
import { act, createEvent, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation, useNavigate } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import {
  errorResponseBody,
  fieldErrorResponseBody,
  loginFailureBody,
  sessionBody,
} from './fixtures';
import { GuestOnly, SessionProvider, useSession, type Session } from '../../patterns/session';
import { LOGIN_ID_MAX_LENGTH } from './login-draft';
import { LoginScreen } from './screen';

const t = messages.login;

/**
 * 세션 담기를 **실패시키는 스위치**. `null`이면 진짜 컨텍스트가 그대로 돈다.
 *
 * ⭐ 이 자리가 필요한 이유: 담기와 넘어가기의 **순서**는 정상 경로에서는 잴 수 없다(둘이 같은
 * 틱에 묶여 결과가 같다). 그런데 **담기가 던지는 경로**에서는 갈린다 — 먼저 넘어가면 이미 셸
 * 안으로 들어간 뒤에 실패가 오고, 그것이 주석이 근거로 든 「로그인은 됐는데 누구인지 모르는
 * 화면」이다. 그 경로가 실재함은 앞 회차가 확인했다.
 */
let signInFailure: Error | null = null;

/**
 * 진짜 컨텍스트를 그대로 쓰되 `signIn`만 감싼다 — 다른 시험은 실제 동작을 그대로 본다.
 * 모듈을 통째로 흉내 내면 「세션이 실제로 담겼는가」를 재는 시험들이 함께 거짓이 된다.
 */
vi.mock('../../patterns/session', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../patterns/session')>();

  return {
    ...actual,
    useSession: () => {
      const value = actual.useSession();

      return {
        ...value,
        signIn: (session: Parameters<typeof value.signIn>[0]) => {
          if (signInFailure !== null) throw signInFailure;

          value.signIn(session);
        },
      };
    },
  };
});

afterEach(() => {
  signInFailure = null;
});

/** 합성값이다. 그럴듯한 자격이 되지 않게 대역을 드러내는 글자만 쓴다(공개 저장소 경계). */
const SYNTHETIC_LOGIN_ID = 'SYN-LOGIN-01';
const SYNTHETIC_PASSWORD = 'SYN-PW-VALUE-01';

const SESSIONS_PATH = '/app/sessions';
/** 로그인 화면이 서 있는 주소와, 성공했을 때 가야 할 곳. */
const LOGIN_ROUTE = '/login';
const HOME_ROUTE = '/';

const sessionsRoute = (respond: (request: Request) => Response): StubRoute => ({
  match: (request) => new URL(request.url).pathname === SESSIONS_PATH,
  respond,
});

/** 주소가 실제로 어떻게 바뀌는지 본다 — 이동 규칙을 판정할 유일한 근거다. */
const LocationProbe = () => {
  const location = useLocation();

  return <output data-testid="location">{location.pathname}</output>;
};

/** 한 칸 뒤로 간다. **히스토리가 몇 칸 늘었는지를 판정하는 유일한 수단**이다. */
const BackProbe = () => {
  const navigate = useNavigate();

  return (
    <button
      type="button"
      onClick={() => {
        void navigate(-1);
      }}
    >
      뒤로
    </button>
  );
};

/** 화면이 담은 세션을 그대로 보인다 — 무엇이 담겼는지 판정할 유일한 근거다. */
const SessionProbe = () => {
  const { session } = useSession();

  return (
    <output data-testid="stored-session">
      {session === null ? '없음' : JSON.stringify(session)}
    </output>
  );
};

const storedSession = (): Session | null => {
  const text = screen.getByTestId('stored-session').textContent ?? '';

  return text === '없음' ? null : (JSON.parse(text) as Session);
};

interface RenderOptions {
  /** 주지 않으면 하네스가 **모든 요청에 던진다** — 「이 갈래는 서버를 부르지 않는다」가 그대로 잰다. */
  fetch?: StubFetch;
  /** 주소 이동을 재는 시험에서만 켠다 — 다른 시험의 DOM을 넓히지 않는다. */
  probes?: boolean;
}

/**
 * **이 회차부터 하네스를 끼운다.** 앞 회차의 이 자리에는 「프로바이더 없이 렌더한다 —
 * 여기서 하네스가 필요해지는 순간이 곧 폼이 자기 힘으로 서지 못하게 됐다는 신호다」가
 * 적혀 있었다. 그 순간이 이 회차다: 화면이 서버를 부르고 주소를 옮긴다.
 *
 * **기본값은 스텁 없는 하네스다.** 요청이 나가면 하네스가 던지므로, 서버를 부르지 않아야 할
 * 갈래(폼 렌더·활성 조건)에서는 「부르지 않았다」가 저절로 측정된다.
 */
const renderScreen = (options: RenderOptions = {}) => {
  const user = userEvent.setup();
  const result = renderWithProviders(
    <SessionProvider>
      <LoginScreen />
      {options.probes === true && (
        <>
          <LocationProbe />
          <BackProbe />
        </>
      )}
      <SessionProbe />
    </SessionProvider>,
    /*
     * ⭐ **로그인하지 않은 상태를 심는다.** 세션은 이제 서버에 물어봐야 아는 값이지만(#1019),
     * 이 화면이 재는 것은 로그인 «시도»다 — 판정을 조회로 받으면 회차마다 그 스텁이 필요하고
     * 첫 렌더도 한 틱 늦어진다.
     */
    { fetch: options.fetch, route: LOGIN_ROUTE, session: null },
  );

  return { user, ...result };
};

const loginIdBox = (): HTMLElement => screen.getByLabelText(t.fields.loginId);
const passwordBox = (): HTMLElement => screen.getByLabelText(t.fields.password);
const submitButton = (): HTMLElement => screen.getByRole('button', { name: t.actions.submit });
const currentPath = (): string => screen.getByTestId('location').textContent ?? '';

/** 두 칸을 채워 로그인 버튼을 연다. 보내는 갈래의 시험은 전부 여기서 시작한다. */
const fillCredentials = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.type(loginIdBox(), SYNTHETIC_LOGIN_ID);
  await user.type(passwordBox(), SYNTHETIC_PASSWORD);
};

describe('LoginScreen — 셸 밖에 선다', () => {
  /**
   * 이 화면은 관리웹에서 **`AppShell`을 쓰지 않는 유일한 화면**이다(스펙 근거: omf-mes#155).
   * 아직 로그인하지 않은 사람에게 사이드바를 보이면 누를 수 없는 항목만 늘어선 화면이 된다.
   */
  it('자기 본문을 렌더하고 사이드바를 두지 않는다', () => {
    renderScreen();

    /* 양성 먼저 — 화면이 실제로 섰음을 잡은 **뒤에** 없음을 잰다. */
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(submitButton()).toBeInTheDocument();

    expect(screen.queryByRole('navigation')).toBeNull();
  });

  /**
   * 셸이 없어 이 표제가 **화면의 유일한 이름**이다. 셸이 있는 화면은 `AppShell`이 본문 이름을
   * 주지만(`mainLabel`) 여기에는 줄 사람이 없어 표제가 그 자리를 맡는다 — 표제를 지우면
   * 본문이 이름 없는 랜드마크로 남는다. 그 둘을 **한 시점에** 잰다.
   */
  it('표제가 서고 그것이 본문의 이름이 된다', () => {
    renderScreen();

    expect(screen.getByRole('heading', { level: 1, name: t.title })).toBeInTheDocument();
    expect(screen.getByRole('main', { name: t.title })).toBeInTheDocument();
  });
});

/**
 * **언어를 고르는 자리**(#1126).
 *
 * ⭐ **이 화면에만 이 칸이 따로 필요하다.** 다른 70화면은 셸의 상단 바가 대신 세워 주지만
 * (`app/layout.tsx`) 이 화면은 셸 밖이라 세워 줄 사람이 없다 — 공용 PC 에 처음 앉은 사람은
 * **여기서 바꾸지 못하면 바꿀 자리가 없다.**
 *
 * ⚠ **고르는 동작은 여기서 재지 않는다** — 새로고침까지가 한 동작이라
 * `patterns/locale-select.test.tsx` 가 갈아 끼운 새로고침으로 잰다(셸 시험도 같은 분할이다).
 * 여기서 재는 것은 **자리**다.
 */
describe('LoginScreen — 언어 선택', () => {
  /**
   * ⭐ **카드보다 앞에 선다.** 고르면 새로고침하므로 칸을 치기 전에 만나는 자리여야 한다 —
   * 화면 읽기 차례(문서 차례)로 표제보다 먼저 온다.
   */
  it('언어 칸이 로그인 카드보다 앞에 선다', () => {
    renderScreen();

    /* 양성 먼저 — 화면이 실제로 섰음을 잡은 뒤에 자리를 잰다. */
    const heading = screen.getByRole('heading', { level: 1, name: t.title });
    const localeBox = screen.getByRole('combobox', { name: '언어' });

    expect(localeBox.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  /**
   * ⛔ **폼 안에 두지 않는다.** 이 화면의 폼은 제출 경로가 여럿이고(엔터 · 프로그램적 제출)
   * 그 길로 나가는 것은 자격뿐이어야 한다 — 언어 칸이 폼 안에 서면 고르는 동작이 제출과
   * 같은 묶음에 들어가고, `name` 을 갖는 날에는 요청에까지 실린다.
   */
  it('언어 칸이 폼 안에 서지 않는다', () => {
    renderScreen();

    const form = loginIdBox().closest('form');

    if (form === null) throw new Error('로그인 폼을 찾지 못했습니다');

    expect(within(form).queryByRole('combobox')).toBeNull();
  });
});

describe('LoginScreen — 입력 칸', () => {
  it('아이디와 비밀번호 칸을 각각 이름으로 찾을 수 있다', () => {
    renderScreen();

    expect(loginIdBox()).toBeInTheDocument();
    expect(passwordBox()).toBeInTheDocument();
  });

  it('비밀번호 칸은 친 값을 가린다', () => {
    renderScreen();

    expect(passwordBox()).toHaveAttribute('type', 'password');
  });

  /** 계약이 정한 상한을 칸이 직접 막는다 — 넘겨 친 값이 요청에 실릴 자리를 만들지 않는다. */
  it('아이디 칸에 계약 상한이 걸려 있다', () => {
    renderScreen();

    expect(loginIdBox()).toHaveAttribute('maxlength', String(LOGIN_ID_MAX_LENGTH));
  });

  /**
   * **친 값을 다듬지 않는다 — 두 칸 다.** 앞뒤 공백은 비밀번호에서 값의 일부일 수 있어,
   * 화면이 걷어내면 사용자가 친 것과 다른 값이 서버로 간다. 공백만 있는지는 **판정할 때만**
   * 걷어내고 본다.
   *
   * ⚠ **비밀번호 칸을 반드시 함께 잰다.** 이 규칙의 근거가 비밀번호인데 아이디만 재면,
   * 비밀번호 쪽에 `.trim()`이 들어가도 아무 감지기가 울리지 않는다. 그러고도 이 화면은
   * 실패를 「아이디 또는 비밀번호가 맞지 않습니다」로만 뭉뚱그리므로(계정 열거 방지) 값이
   * 왜곡된 사실이 사용자에게도 화면에도 드러나지 않는다.
   */
  it('앞뒤 공백을 친 그대로 둔다', async () => {
    const { user } = renderScreen();

    await user.type(loginIdBox(), `  ${SYNTHETIC_LOGIN_ID}  `);
    await user.type(passwordBox(), `  ${SYNTHETIC_PASSWORD}  `);

    expect(loginIdBox()).toHaveValue(`  ${SYNTHETIC_LOGIN_ID}  `);
    expect(passwordBox()).toHaveValue(`  ${SYNTHETIC_PASSWORD}  `);
  });

  /**
   * `<form>` + `autocomplete`는 브라우저·비밀번호 관리자가 **자격 입력임을 알아보는 표준 짝**이다.
   * 값이 빠져도 화면에는 아무 표시가 나지 않는다 — 저장된 자격을 못 쓰게 되는 것만 조용히 남는다.
   */
  it('자격 입력임을 브라우저에 알린다', () => {
    renderScreen();

    expect(loginIdBox()).toHaveAttribute('autocomplete', 'username');
    expect(passwordBox()).toHaveAttribute('autocomplete', 'current-password');
  });
});

/**
 * **빈 칸이어도 버튼을 잠그지 않는다**(2026-11-27 시안 A).
 *
 * 잠긴 회색 버튼과 늘 붙은 사유 문장 대신, 누르면 **요청 없이 빈 칸으로 커서만 옮긴다.**
 * 빈 자격이 나가면 치지도 않은 값으로 「로그인 정보 오류」를 보게 되므로 「나가지 않았다」를
 * 함께 잰다.
 */
describe('LoginScreen — 빈 칸이면 커서를 옮긴다', () => {
  /** 보낸 요청을 적는 스텁 — 「나가지 않았다」를 잴 근거다. */
  const recordingFetch =
    (requests: string[]): StubFetch =>
    (request) => {
      requests.push(new URL(request.url).pathname);

      return Promise.resolve(jsonResponse(sessionBody()));
    };

  it('들어오면 아이디 칸에 커서가 있다', () => {
    renderScreen();

    expect(loginIdBox()).toHaveFocus();
  });

  it('아무것도 치지 않아도 버튼이 열려 있고 사유 문장이 없다', () => {
    renderScreen();

    expect(submitButton()).toBeEnabled();
    expect(submitButton()).not.toHaveAttribute('aria-describedby');
  });

  it('빈 채로 누르면 요청 없이 아이디 칸으로 커서가 간다', async () => {
    const requests: string[] = [];
    const { user } = renderScreen({ fetch: recordingFetch(requests) });

    await user.click(submitButton());

    expect(loginIdBox()).toHaveFocus();
    expect(requests).toEqual([]);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('아이디만 치고 누르면 요청 없이 비밀번호 칸으로 커서가 간다', async () => {
    const requests: string[] = [];
    const { user } = renderScreen({ fetch: recordingFetch(requests) });

    await user.type(loginIdBox(), SYNTHETIC_LOGIN_ID);
    await user.click(submitButton());

    expect(passwordBox()).toHaveFocus();
    expect(requests).toEqual([]);
  });

  /** 공백만 친 아이디는 사용자 눈에도 빈 칸이다 — 비밀번호를 채웠어도 아이디 칸으로 간다. */
  it('아이디가 공백뿐이면 비밀번호를 채웠어도 아이디 칸으로 간다', async () => {
    const requests: string[] = [];
    const { user } = renderScreen({ fetch: recordingFetch(requests) });

    await user.type(loginIdBox(), '   ');
    await user.type(passwordBox(), SYNTHETIC_PASSWORD);
    await user.click(submitButton());

    expect(loginIdBox()).toHaveFocus();
    expect(requests).toEqual([]);
  });

  /** 양성 대조 — 둘 다 채우면 같은 단추로 요청이 나가야 앞의 「나가지 않았다」가 뜻을 갖는다. */
  it('둘 다 채우고 누르면 요청이 나간다', async () => {
    const requests: string[] = [];
    const { user } = renderScreen({ fetch: recordingFetch(requests) });

    await fillCredentials(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(requests).toEqual([SESSIONS_PATH]);
    });
  });
});

describe('LoginScreen — 비밀번호 칸을 돕는 것', () => {
  it('눈 단추를 누르면 친 값이 보이고 다시 누르면 가려진다', async () => {
    const { user } = renderScreen();

    await user.type(passwordBox(), SYNTHETIC_PASSWORD);
    await user.click(screen.getByRole('button', { name: t.actions.showPassword }));

    expect(passwordBox()).toHaveAttribute('type', 'text');
    expect(passwordBox()).toHaveValue(SYNTHETIC_PASSWORD);

    await user.click(screen.getByRole('button', { name: t.actions.hidePassword }));

    expect(passwordBox()).toHaveAttribute('type', 'password');
  });

  /** 눈 단추는 폼 안에 있지만 제출 단추가 아니다 — 누른다고 요청이 나가면 안 된다. */
  it('눈 단추는 폼을 보내지 않는다', async () => {
    const requests: string[] = [];
    const { user } = renderScreen({
      fetch: (request) => {
        requests.push(new URL(request.url).pathname);

        return Promise.resolve(jsonResponse(sessionBody()));
      },
    });

    await fillCredentials(user);
    await user.click(screen.getByRole('button', { name: t.actions.showPassword }));

    expect(requests).toEqual([]);
  });

  /**
   * Caps Lock 안내는 **켜진 동안만** 서고 비밀번호 칸에 이어진다(`aria-describedby`). 실패가 아니라
   * 지금 상태라 배너(`alert`)로 서지 않는다.
   */
  it('Caps Lock 이 켜진 채 치면 안내가 서고, 꺼지면 사라진다', () => {
    renderScreen();

    expect(screen.queryByText(t.hints.capsLock)).toBeNull();

    fireEvent.keyDown(passwordBox(), { key: 'A', modifierCapsLock: true });

    const hint = screen.getByText(t.hints.capsLock);
    const describedBy = passwordBox().getAttribute('aria-describedby') ?? '';
    const hintHolder = hint.closest('[id]');

    expect(hintHolder).not.toBeNull();
    expect(describedBy.split(' ')).toContain(hintHolder?.id);
    expect(screen.queryByRole('alert')).toBeNull();

    fireEvent.keyUp(passwordBox(), { key: 'a', modifierCapsLock: false });

    expect(screen.queryByText(t.hints.capsLock)).toBeNull();
  });
});

/**
 * 셸 밖이라 상단 바의 이름이 서지 않는다 — **카드가 무슨 시스템인지 말한다.** 버전은 카드 아래에
 * 선다(시험 빌드에는 릴리스 태그가 없어 「개발 빌드」다).
 */
describe('LoginScreen — 제품 이름과 버전', () => {
  it('카드 머리에 제품 이름이 선다', () => {
    renderScreen();

    expect(screen.getByText('SAMJINLND VINA MES')).toBeInTheDocument();
    expect(screen.getByText('관리웹')).toBeInTheDocument();
  });

  it('카드 아래에 버전이 선다', () => {
    renderScreen();

    expect(screen.getByText(messages.shellNav.version.dev)).toBeInTheDocument();
  });
});

describe('LoginScreen — 두지 않은 것', () => {
  /**
   * 「로그인 상태 유지」와 초기 비밀번호 안내는 **두지 않기로 한 것**이다(착수 이슈 omf-mes#155).
   * 없음을 재는 단언이므로 **양성 단언이 화면을 잡은 뒤**에 잰다 — 렌더 전에 재면
   * 아직 아무것도 없는 화면에서 언제나 통과하는 무의미한 단언이 된다(사본 체크리스트).
   */
  it('「로그인 상태 유지」 컨트롤을 두지 않는다', () => {
    renderScreen();

    expect(loginIdBox()).toBeInTheDocument();
    expect(passwordBox()).toBeInTheDocument();

    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByText(/로그인 상태 유지/)).toBeNull();
  });

  it('초기 비밀번호 안내를 두지 않는다', () => {
    renderScreen();

    expect(loginIdBox()).toBeInTheDocument();
    expect(passwordBox()).toBeInTheDocument();

    expect(screen.queryByText(/초기 비밀번호/)).toBeNull();
  });

  /** 칸은 둘뿐이다 — 비밀번호 칸은 `textbox` 역할을 갖지 않으므로 남는 것은 아이디 하나다. */
  it('입력 칸을 더 두지 않는다', () => {
    renderScreen();

    expect(loginIdBox()).toBeInTheDocument();

    expect(screen.queryAllByRole('textbox')).toHaveLength(1);
  });
});

describe('LoginScreen — 폼의 기본 제출', () => {
  /**
   * ⛔ **기본 제출을 막지 않으면 비밀번호가 주소에 실린다.** `<form>`은 기본이 GET 제출이라
   * Enter 한 번에 값이 질의 문자열로 올라가고, 그 주소는 방문 기록·전달 경로에 그대로 남는다.
   * 이 저장소는 공개이고 그 노출은 되돌릴 수 없다 — 보내는 경로가 붙기 **전인 지금부터** 막는다.
   */
  it('기본 제출을 막는다', () => {
    renderScreen();

    const form = submitButton().closest('form');

    if (!(form instanceof HTMLFormElement)) {
      throw new Error('로그인 폼을 찾지 못했습니다');
    }

    const submitEvent = createEvent.submit(form);

    fireEvent(form, submitEvent);

    expect(submitEvent.defaultPrevented).toBe(true);
  });

  /** Enter로 보내는 길이 로그인의 기본 조작이라, 버튼은 폼의 제출 버튼이어야 한다. */
  it('로그인 버튼이 폼의 제출 버튼이다', () => {
    renderScreen();

    expect(submitButton()).toHaveAttribute('type', 'submit');
  });

  /**
   * ⛔ **버튼을 지나지 않는 제출 경로가 실재한다** — Enter와 프로그램적 제출이 그것이다.
   * 버튼 잠금은 그 길을 막지 못하므로 제출 자리에 겹이 하나 더 있다.
   *
   * 그 겹이 없으면 빈 자격이 그대로 나가고, 사용자는 아무것도 치지 않았는데 「로그인 정보
   * 오류」를 본다.
   *
   * **양성 대조를 같은 시험에 둔다.** 채운 뒤 같은 경로로 제출하면 요청이 나가야, 앞의
   * 「나가지 않았다」가 **감지기가 죽어서 생긴 결과가 아님**이 증명된다.
   *
   * ⚠ **음성을 `waitFor` 안에 접지 않는다.** `waitFor`는 콜백을 **즉시 한 번** 부르는데, 그
   * 시점에는 둘째 제출의 요청이 아직 큐에만 있다. 음성과 양성을 「총량 1」이라는 한 검사에
   * 접으면 **가드를 지워도 첫 폴이 곧바로 만족돼 헛통과한다.** 음성은 값이 정착한 시점에서
   * 따로 재고 양성은 그 뒤에 둔다(사본 체크리스트 9번).
   */
  it('빈 초안으로 폼을 제출하면 요청이 나가지 않고, 채운 뒤에는 나간다', async () => {
    const requests: string[] = [];
    const { user } = renderScreen({
      fetch: (request) => {
        requests.push(new URL(request.url).pathname);

        return Promise.resolve(jsonResponse(sessionBody()));
      },
    });

    const form = submitButton().closest('form');

    if (!(form instanceof HTMLFormElement)) {
      throw new Error('로그인 폼을 찾지 못했습니다');
    }

    /* 빈 초안으로 한 번 — 나가면 안 된다. */
    fireEvent.submit(form);

    /* 채우는 동안 마이크로태스크가 여러 번 빈다 — 나갔다면 여기서 이미 기록돼 있다. */
    await fillCredentials(user);

    expect(requests).toEqual([]);

    /* 양성 대조 — 같은 경로로 제출하면 나가야 한다. */
    fireEvent.submit(form);

    await waitFor(() => {
      expect(requests).toEqual([SESSIONS_PATH]);
    });
  });
});

describe('LoginScreen — 성공하면 관리웹으로 넘어간다', () => {
  /**
   * **`replace`로 넘긴다**(완료 조건 T2-4). 밀어 넣으면 로그인 화면이 히스토리에 남아
   * 뒤로가기 한 번에 **이미 로그인한 사람이 로그인 화면**으로 되돌아간다. 그 화면은 자기가
   * 로그인된 줄 모르므로 사용자는 자격을 한 번 더 친다.
   *
   * 뒤로가기를 **실제로 눌러** 잰다 — 히스토리가 늘었는지는 그 방법으로만 알 수 있다.
   */
  it('200이면 관리웹 첫 화면으로 넘어가고 뒤로가기가 로그인으로 돌아오지 않는다', async () => {
    const { user } = renderScreen({
      fetch: createStubFetch([sessionsRoute(() => jsonResponse(sessionBody()))]),
      probes: true,
    });

    expect(currentPath()).toBe(LOGIN_ROUTE);

    await fillCredentials(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(currentPath()).toBe(HOME_ROUTE);
    });

    await user.click(screen.getByRole('button', { name: '뒤로' }));

    expect(currentPath()).not.toBe(LOGIN_ROUTE);
  });
});

/**
 * **임시 비밀번호로 들어온 사람은 비밀번호 변경(W-CO-10)으로 보낸다**(#1903).
 *
 * 계약 `Session.mustChangePassword` 가 「true면 화면은 곧바로 비밀번호 변경으로 보낸다」로 정했다.
 * 이동만 잰다 — 다른 화면을 막는 겹은 이 화면의 일이 아니다.
 */
describe('LoginScreen — 비밀번호를 바꿔야 하면 변경 화면으로 보낸다', () => {
  const PASSWORD_CHANGE_ROUTE = '/system/password-change';

  it('mustChangePassword 가 true 면 비밀번호 변경으로 넘어가고 뒤로가기가 로그인으로 돌아오지 않는다', async () => {
    const { user } = renderScreen({
      fetch: createStubFetch([
        sessionsRoute(() => jsonResponse(sessionBody({ mustChangePassword: true }))),
      ]),
      probes: true,
    });

    await fillCredentials(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(currentPath()).toBe(PASSWORD_CHANGE_ROUTE);
    });
    expect(storedSession()?.mustChangePassword).toBe(true);

    await user.click(screen.getByRole('button', { name: '뒤로' }));

    expect(currentPath()).not.toBe(LOGIN_ROUTE);
  });

  it('mustChangePassword 가 false 면 비밀번호 변경으로 보내지 않는다', async () => {
    const { user } = renderScreen({
      fetch: createStubFetch([
        sessionsRoute(() => jsonResponse(sessionBody({ mustChangePassword: false }))),
      ]),
      probes: true,
    });

    await fillCredentials(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(currentPath()).toBe(HOME_ROUTE);
    });
  });

  it('만료 뒤 돌아갈 주소가 있어도 비밀번호 변경이 먼저다', async () => {
    const user = userEvent.setup();
    const { router } = renderWithProviders(
      <SessionProvider>
        <LoginScreen />
        <LocationProbe />
      </SessionProvider>,
      {
        fetch: createStubFetch([
          sessionsRoute(() => jsonResponse(sessionBody({ mustChangePassword: true }))),
        ]),
        route: LOGIN_ROUTE,
        session: null,
        dataRouter: true,
      },
    );

    await act(async () => {
      await router?.navigate(LOGIN_ROUTE, {
        replace: true,
        state: { from: '/system/users-roles', userId: sessionBody().userId },
      });
    });

    await fillCredentials(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(currentPath()).toBe(PASSWORD_CHANGE_ROUTE);
    });
  });

  /**
   * **앱처럼 `GuestOnly` 아래에 세운 회차**(#1903 재발). 화면만 띄운 시험은 가드를 지나지 않아
   * 실제 앱에서 가드가 이동을 덮어쓴 것을 보지 못했다.
   *
   * ⚠ **이 회차만으로는 그 경합이 재현되지 않는다** — 시험 환경은 위치 갱신과 세션 갱신을 한 번에
   * 그려, 가드가 `/login` 에서 로그인된 세션을 보는 순간이 생기지 않는다(수정 전에도 통과했다).
   * 경합 자리의 감지기는 `session-guards.test.tsx` 의 GuestOnly 회차(`/login` 에 로그인한 채 선
   * 순간)이고, 여기서는 둘을 겹쳐도 갈 곳이 같다는 것만 잰다.
   */
  const renderGuardedLogin = (mustChangePassword: boolean, routeState?: unknown) =>
    renderWithProviders(
      <SessionProvider>
        <Routes>
          <Route
            path={LOGIN_ROUTE}
            element={
              <GuestOnly>
                <LoginScreen />
              </GuestOnly>
            }
          />
          <Route path="*" element={null} />
        </Routes>
        <LocationProbe />
      </SessionProvider>,
      {
        fetch: createStubFetch([
          sessionsRoute(() => jsonResponse(sessionBody({ mustChangePassword }))),
        ]),
        route: LOGIN_ROUTE,
        routeState,
        session: null,
        dataRouter: true,
      },
    );

  it('로그인 라우트 가드(GuestOnly) 아래에서도 true 면 비밀번호 변경에 머문다', async () => {
    const user = userEvent.setup();

    renderGuardedLogin(true);

    await fillCredentials(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(currentPath()).toBe(PASSWORD_CHANGE_ROUTE);
    });
    /* 가드가 한 틱 늦게 덮어쓰는지 — 잠깐 맞았다가 첫 화면으로 가면 여기서 걸린다. */
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(currentPath()).toBe(PASSWORD_CHANGE_ROUTE);
  });

  it('로그인 라우트 가드(GuestOnly) 아래에서 false 면 지금처럼 첫 화면으로 간다', async () => {
    const user = userEvent.setup();

    renderGuardedLogin(false);

    await fillCredentials(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(currentPath()).toBe(HOME_ROUTE);
    });
  });
});

/**
 * **세션이 만료돼 로그인 화면에 왔을 때 어디로 돌아가는가**(omf-all-around#188).
 *
 * 가드는 막힌 주소와 함께 그 주소를 보던 사람을 들려 보낸다. 같은 사람이면 하던 화면으로,
 * 다른 사람이면 첫 화면으로 간다 — 다른 사람이 앞사람의 화면으로 들어가면 권한이 다를 때
 * 오류만 남는다.
 */
describe('LoginScreen — 만료 뒤 누가 로그인하는가', () => {
  const BLOCKED_ROUTE = '/system/users-roles';

  const signInAfterExpiry = async (previousUserId: number | undefined) => {
    const user = userEvent.setup();
    /* 이동 상태를 심으려면 라우터를 쥐어야 한다 — 데이터 라우터로 감싼다. */
    const { router } = renderWithProviders(
      <SessionProvider>
        <LoginScreen />
        <LocationProbe />
      </SessionProvider>,
      {
        fetch: createStubFetch([sessionsRoute(() => jsonResponse(sessionBody()))]),
        route: LOGIN_ROUTE,
        session: null,
        dataRouter: true,
      },
    );

    await act(async () => {
      await router?.navigate(LOGIN_ROUTE, {
        replace: true,
        state: {
          from: BLOCKED_ROUTE,
          ...(previousUserId === undefined ? {} : { userId: previousUserId }),
        },
      });
    });

    await fillCredentials(user);
    await user.click(submitButton());
  };

  it('같은 사람이 로그인하면 하던 화면으로 돌아간다', async () => {
    await signInAfterExpiry(sessionBody().userId);

    await waitFor(() => {
      expect(currentPath()).toBe(BLOCKED_ROUTE);
    });
  });

  it('다른 사람이 로그인하면 첫 화면으로 간다', async () => {
    await signInAfterExpiry(sessionBody().userId + 1);

    await waitFor(() => {
      expect(currentPath()).toBe(HOME_ROUTE);
    });
  });

  it('보던 사람을 모르면 막힌 주소로 간다 — 즐겨찾기로 처음 연 경우다', async () => {
    await signInAfterExpiry(undefined);

    await waitFor(() => {
      expect(currentPath()).toBe(BLOCKED_ROUTE);
    });
  });
});

describe('LoginScreen — 실패를 어떻게 알리는가', () => {
  const failing = (status: number, body: unknown): StubFetch =>
    createStubFetch([sessionsRoute(() => jsonResponse(body, { status }))]);

  /**
   * ⛔ **어느 칸이 틀렸는지 말하지 않는다**(공유계약 F-7). 「없는 아이디입니다」류의 문구는
   * 계정이 있는지를 흘려, 아이디 목록을 만드는 사람에게 그대로 답이 된다.
   */
  it('401이면 로그인 정보 오류가 화면 수준 배너로 뜬다', async () => {
    const { user } = renderScreen({ fetch: failing(401, loginFailureBody()) });

    await fillCredentials(user);
    await user.click(submitButton());

    const banner = await screen.findByRole('alert');

    /* 제목과 본문이 **둘 다** 화면의 문구다 — 어느 한쪽이 빠져도 여기서 걸린다. */
    expect(banner).toHaveTextContent(t.banner.credentialsTitle);
    expect(banner).toHaveTextContent(t.banner.credentials);
  });

  /**
   * ⛔ **서버가 준 실패 본문을 그대로 내지 않는다.** 401 본문의 `message`는 서버의 말이고,
   * 화면이 낼 문장은 이 저장소가 정한 문구다. 서버 문구를 흘려보내면 ⓐ 서버가 문구만 바꿔도
   * 화면의 규율(어느 칸도 지목하지 않는다)이 깨지고 ⓑ 한국어가 아닌 문구가 그대로 뜬다.
   */
  it('401 본문의 서버 문구가 화면에 흘러나오지 않는다', async () => {
    const body = loginFailureBody();
    const { user } = renderScreen({ fetch: failing(401, body) });

    await fillCredentials(user);
    await user.click(submitButton());

    const banner = await screen.findByRole('alert');

    expect(banner).toHaveTextContent(t.banner.credentials);
    expect(screen.queryByText(body.message)).toBeNull();
  });

  /**
   * **인라인으로 내리지 않는다**(공유계약 G-1 · F-7). 칸 옆에 붙은 오류는 그 자체로 어느 칸이
   * 문제인지 가리키므로, 문구를 아무리 뭉뚱그려도 **붙은 자리가 답을 말한다.**
   *
   * 음성 단언이라 **배너를 잡은 뒤**에 잰다.
   */
  it('401에 아이디·비밀번호 칸의 인라인 오류가 붙지 않는다', async () => {
    const { user } = renderScreen({ fetch: failing(401, loginFailureBody()) });

    await fillCredentials(user);
    await user.click(submitButton());

    await screen.findByRole('alert');

    expect(loginIdBox()).not.toHaveAttribute('aria-invalid');
    expect(passwordBox()).not.toHaveAttribute('aria-invalid');
    expect(loginIdBox()).not.toHaveAccessibleDescription(t.banner.credentials);
    expect(passwordBox()).not.toHaveAccessibleDescription(t.banner.credentials);
  });

  /**
   * 값을 고치면 앞 시도의 실패는 그 값에 대한 진술이 아니게 된다.
   *
   * **두 칸을 다 잰다** — 규칙이 두 칸인데 한 칸만 재면, 한쪽 `onChange`가 되돌리는 통로를
   * 지나지 않게 바뀌어도 아무 감지기가 울리지 않는다.
   */
  it.each([
    ['아이디', (): HTMLElement => loginIdBox()],
    ['비밀번호', (): HTMLElement => passwordBox()],
  ])('%s를 고치면 실패 배너가 걷힌다', async (_label, box) => {
    const { user } = renderScreen({ fetch: failing(401, loginFailureBody()) });

    await fillCredentials(user);
    await user.click(submitButton());
    await screen.findByRole('alert');

    await user.type(box(), 'X');

    expect(screen.queryByText(t.banner.credentials)).toBeNull();
  });
});

describe('LoginScreen — 보내는 동안과 그 뒤', () => {
  /**
   * ⭐ **두 스텁 형태 — 호출 횟수에 따라 내용이 달라진다**(사본 체크리스트).
   *
   * 같은 응답을 되돌리는 스텁으로는 「다시 시도가 실제로 나갔다」를 잴 수 없다.
   * 1회차 401 → 2회차 200이라야 두 번째 요청이 정말 새로 나갔고 그 답이 화면을 옮겼음이 잡힌다.
   */
  it('실패한 뒤 다시 눌러 성공할 수 있다', async () => {
    let calls = 0;
    const { user } = renderScreen({
      fetch: createStubFetch([
        sessionsRoute(() => {
          calls += 1;

          return calls === 1
            ? jsonResponse(loginFailureBody(), { status: 401 })
            : jsonResponse(sessionBody());
        }),
      ]),
      probes: true,
    });

    await fillCredentials(user);
    await user.click(submitButton());
    await screen.findByRole('alert');

    await waitFor(() => {
      expect(submitButton()).toBeEnabled();
    });

    await user.click(submitButton());

    await waitFor(() => {
      expect(currentPath()).toBe(HOME_ROUTE);
    });

    expect(calls).toBe(2);
    expect(screen.queryByText(t.banner.credentials)).toBeNull();
  });

  /**
   * 나가는 동안 버튼을 잠근다 — 연타가 그대로 요청 두 벌이 되고, 시도마다 새 멱등 키를 만들므로
   * 서버에는 서로 다른 시도로 보인다. **잠갔으면 사유가 함께 선다**(배치 규범 4).
   */
  it('나가는 동안 버튼이 잠기고 그 사유가 보인다', async () => {
    let release = (): void => {
      /* 아래 Promise 생성자가 곧바로 채운다. */
    };
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const stub = createStubFetch([sessionsRoute(() => jsonResponse(sessionBody()))]);
    const { user } = renderScreen({
      fetch: async (request) => {
        await gate;

        return stub(request);
      },
      probes: true,
    });

    await fillCredentials(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(submitButton()).toBeDisabled();
    });

    const reason = screen.getByText(t.actionReasons.submitting);

    expect(submitButton()).toHaveAttribute('aria-describedby', reason.id);

    release();

    await waitFor(() => {
      expect(currentPath()).toBe(HOME_ROUTE);
    });
  });

  /**
   * ⭐ **나가는 중에 값을 고쳐도 되먹임이 끊기지 않는다**(사본 체크리스트 `resetIfIdle` ·
   * `omf-mes#96`).
   *
   * 값을 고칠 때 실패 배너를 걷는데, 그 자리가 진행 중 요청까지 되돌리면 **세션은 만들어졌는데
   * 로그인되지 않은 화면**이 남는다. 요청은 이미 서버에 갔고 화면만 없던 일로 친 상태다.
   */
  it('나가는 중에 값을 고쳐도 성공 이동이 그대로 일어난다', async () => {
    let release = (): void => {
      /* 아래 Promise 생성자가 곧바로 채운다. */
    };
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const stub = createStubFetch([sessionsRoute(() => jsonResponse(sessionBody()))]);
    const { user } = renderScreen({
      fetch: async (request) => {
        await gate;

        return stub(request);
      },
      probes: true,
    });

    await fillCredentials(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(submitButton()).toBeDisabled();
    });

    /* 나가는 중에 값을 고친다 — 되돌리는 자리를 지나지만 요청을 끊어서는 안 된다. */
    await user.type(loginIdBox(), 'X');

    release();

    await waitFor(() => {
      expect(currentPath()).toBe(HOME_ROUTE);
    });
  });

  /**
   * ⭐ **「값이 바뀌면 배너를 걷는다」의 유일한 반례를 못 박는다.**
   *
   * 나가는 중에 값을 고치면 되돌릴 것이 없으므로(`resetIfIdle`가 그대로 되돌아온다) 뒤늦게
   * 도착한 401의 배너가 **이미 고친 값 위에** 선다. **일부러 이렇게 둔다** — 그 시도는 실제로
   * 실패했고, 화면이 아는 사실은 그것뿐이다.
   *
   * 감춘 쪽의 대가가 더 크다: 보낸 초안과 견줘 배너를 세우지 않으면 **보낸 적이 있는데 아무
   * 말도 없는 화면**이 되고, 사용자는 자기 시도가 어떻게 됐는지 영영 알 수 없다.
   *
   * 실패 갈래가 늘어나는 뒤 회차가 이 자리 위에 배너를 더 얹으므로 **지금 고정해 둔다.**
   */
  it('나가는 중에 값을 고쳐도 도착한 401의 배너는 선다', async () => {
    /* 아래 본문은 T2에서 세운 그대로다 — 이 회차가 배너 갈래를 넓혀도 이 경로는 변하지 않는다. */
    let release = (): void => {
      /* 아래 Promise 생성자가 곧바로 채운다. */
    };
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const stub = createStubFetch([
      sessionsRoute(() => jsonResponse(loginFailureBody(), { status: 401 })),
    ]);
    const { user } = renderScreen({
      fetch: async (request) => {
        await gate;

        return stub(request);
      },
    });

    await fillCredentials(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(submitButton()).toBeDisabled();
    });

    await user.type(passwordBox(), 'X');

    /* 나가는 중이라 되돌릴 것이 없다 — 진행 잠금이 그대로 서 있는 것이 그 증거다. */
    expect(submitButton()).toBeDisabled();

    release();

    const banner = await screen.findByRole('alert');

    expect(banner).toHaveTextContent(t.banner.credentials);
  });
});

/**
 * 평문 HTTP 배포본에서 **로그인이 아예 나가지 못했던** 자리의 감지기(#1034).
 *
 * `crypto.randomUUID()` 는 보안 컨텍스트(HTTPS · localhost)에만 있다. 이 제품의 현장 서버는
 * LAN IP 와 평문 HTTP 포트로 서비스되므로 브라우저에서 그 자리가 비어 있고, 없는 함수를
 * 부르면 **요청 인자를 만드는 자리에서 동기적으로 던진다.** 그러면 `mutate` 에 닿지 못해
 * 되먹임도 돌지 않는다 — 눌렀는데 요청도 배너도 없는 화면이 된다.
 *
 * 실측(배포본 `web-v0.1.2` · `http://192.168.1.72:3180/login`):
 * `Uncaught TypeError: crypto.randomUUID is not a function` · `[role=alert]` 없음 · 요청 0건.
 */
describe('LoginScreen — 보안 컨텍스트가 아니어도 로그인이 나간다', () => {
  /**
   * ⭐ **`getRandomValues` 는 남긴다.** 브라우저가 실제로 그렇다 — 평문 HTTP 에서 없어지는
   * 것은 `randomUUID` 와 `subtle` 뿐이다. 둘 다 지우면 시험이 재는 것이 현실과 달라진다.
   */
  const withoutRandomUuid = (): void => {
    vi.spyOn(crypto, 'randomUUID').mockReturnValue(
      undefined as unknown as ReturnType<Crypto['randomUUID']>,
    );
    Reflect.set(crypto, 'randomUUID', undefined);
  };

  /**
   * ⚠ **되돌리지 않으면 이 파일의 뒤 시험들이 함께 평문 컨텍스트가 된다.** 이 설정에는
   * `restoreMocks` 가 없어(`apps/web/vitest.config.ts`) 되돌리는 일이 자동으로 일어나지 않는다.
   */
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('crypto.randomUUID가 없어도 요청이 나가고 성공하면 넘어간다', async () => {
    withoutRandomUuid();

    const sent: string[] = [];
    const stub = createStubFetch([
      {
        match: (request) => new URL(request.url).pathname === SESSIONS_PATH,
        respond: (request) => {
          sent.push(request.headers.get('Idempotency-Key') ?? '');

          return jsonResponse(sessionBody());
        },
      },
    ]);
    const { user } = renderScreen({ fetch: stub, probes: true });

    await fillCredentials(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(currentPath()).toBe(HOME_ROUTE);
    });

    /* 키가 **비어 있지 않다** — 헤더 자리만 채우고 값이 빈 것도 이 결함의 한 모양이다. */
    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toBe('');
  });

  /**
   * **실패 쪽도 함께 잰다.** 사용자가 실제로 부딪힌 것은 이쪽이다 — 자격이 틀렸는데 아무 말도
   * 없는 화면. 성공 경로만 재면 이 결함의 절반만 고정된다.
   */
  it('crypto.randomUUID가 없어도 401이면 로그인 정보 오류가 뜬다', async () => {
    withoutRandomUuid();

    const { user } = renderScreen({
      fetch: createStubFetch([
        sessionsRoute(() => jsonResponse(loginFailureBody(), { status: 401 })),
      ]),
    });

    await fillCredentials(user);
    await user.click(submitButton());

    const banner = await screen.findByRole('alert');

    expect(banner).toHaveTextContent(t.banner.credentials);
  });
});

describe('LoginScreen — 실패를 세 갈래로만 말한다', () => {
  const failing = (status: number, body: unknown): StubFetch =>
    createStubFetch([sessionsRoute(() => jsonResponse(body, { status }))]);

  /** 갈래마다 「시도가 끝났다」를 같은 방법으로 잡는다 — 음성 단언을 그 뒤에 두기 위한 시점이다. */
  const attemptSettled = async (): Promise<void> => {
    await waitFor(() => {
      expect(submitButton()).toBeEnabled();
    });
  };

  /**
   * ⭐ **401 말고는 어느 것도 「로그인 정보 오류」가 되지 않는다**(#1034).
   *
   * 실패를 뭉뚱그리는 화면이 저지르기 쉬운 실수가 「응답이 실패면 무조건 자격 문구」인데,
   * 서버 장애에 그 말을 하면 사용자는 맞는 자격을 의심하며 되풀이 시도한다.
   * 갈래가 둘로 줄어도 **이 판단은 줄지 않는다** — 목록이 그것을 갈래마다 건다.
   */
  it.each([
    ['검증 실패', 400, fieldErrorResponseBody()],
    /* 계약에서 빠진 코드다(서버 #1165) — 예전 서버가 주더라도 따로 가르지 않는다. */
    ['없어진 잠김 응답', 423, errorResponseBody()],
    ['서버 장애', 500, null],
  ])('%s는 서버 오류로 말한다', async (_label, status, body) => {
    const { user } = renderScreen({ fetch: failing(status, body) });

    await fillCredentials(user);
    await user.click(submitButton());

    const banner = await screen.findByRole('alert');

    expect(banner).toHaveTextContent(t.banner.serverTitle);
    expect(banner).toHaveTextContent(t.banner.server);

    expect(screen.queryByText(t.banner.credentials)).toBeNull();
  });

  /**
   * ⛔ **상태 코드를 그리지 않는다.** 사용자가 쓰지 않는 말이고, 서버 내부 사정을 화면에
   * 옮기는 첫 걸음이다.
   */
  it('서버 오류 배너에 상태 코드가 새지 않는다', async () => {
    const { user } = renderScreen({ fetch: failing(500, null) });

    await fillCredentials(user);
    await user.click(submitButton());

    const banner = await screen.findByRole('alert');

    expect(banner).toHaveTextContent(t.banner.server);
    expect(banner.textContent).not.toContain('500');
  });

  /**
   * ⛔ **서버가 준 문구를 그대로 내지 않는다**(#1034에서 바뀐 자리).
   *
   * 앞 회차는 400 본문의 오류 목록을 배너에 그대로 옮겼다. 실패가 둘로 줄며 그 통로가
   * 없어졌고, **없어진 채로 두는 것**이 규율이다 — 서버 문구가 흘러나오면 ⓐ 서버가 문구만
   * 바꿔도 화면의 규율(어느 칸도 지목하지 않는다)이 깨지고 ⓑ 한국어가 아닌 문구가 그대로 뜬다.
   */
  it('400 본문의 서버 문구가 화면에 흘러나오지 않는다', async () => {
    const body = fieldErrorResponseBody('password');
    const { user } = renderScreen({ fetch: failing(400, body) });

    await fillCredentials(user);
    await user.click(submitButton());

    const banner = await screen.findByRole('alert');

    expect(banner).toHaveTextContent(t.banner.server);
    expect(screen.queryByText(body.errors[0]?.message ?? '')).toBeNull();
  });

  /** 400이 칸을 지목해도 그 칸에 인라인 오류가 붙지 않는다(공유계약 G-1 · F-7). */
  it('400이 칸을 지목해도 그 칸에 인라인 오류가 붙지 않는다', async () => {
    const { user } = renderScreen({ fetch: failing(400, fieldErrorResponseBody('password')) });

    await fillCredentials(user);
    await user.click(submitButton());

    await screen.findByRole('alert');

    expect(passwordBox()).not.toHaveAttribute('aria-invalid');
    expect(loginIdBox()).not.toHaveAttribute('aria-invalid');
  });

  /**
   * ⭐ **「다시 시도」는 서버 오류에만 선다**(공유계약 G-23). 로그인 정보 오류는 **값을 고쳐야**
   * 풀리므로 그 자리에 버튼을 두면 사용자를 헛돌게 한다.
   *
   * 음성 단언이라 배너를 잡은 뒤에 잰다.
   */
  it('401에는 「다시 시도」가 서지 않는다', async () => {
    const { user } = renderScreen({ fetch: failing(401, loginFailureBody()) });

    await fillCredentials(user);
    await user.click(submitButton());

    await screen.findByRole('alert');

    expect(screen.queryByRole('button', { name: messages.common.retry })).toBeNull();
  });

  /**
   * ⭐ **응답이 없어도 서버 오류로 말하고, 「다시 시도」가 실제로 다시 보낸다.**
   *
   * **두 스텁 형태** — 1회차는 던지고 2회차는 200을 준다. 같은 응답을 되돌리는 스텁으로는
   * 「다시 시도가 실제로 나갔다」를 잴 수 없다.
   */
  it('응답이 없으면 서버 오류 배너가 뜨고, 「다시 시도」를 누르면 요청이 다시 나간다', async () => {
    let calls = 0;
    const stub = createStubFetch([sessionsRoute(() => jsonResponse(sessionBody()))]);
    const { user } = renderScreen({
      fetch: (request) => {
        calls += 1;

        return calls === 1 ? Promise.reject(new Error('연결할 수 없습니다')) : stub(request);
      },
      probes: true,
    });

    await fillCredentials(user);
    await user.click(submitButton());

    const banner = await screen.findByRole('alert');

    expect(banner).toHaveTextContent(t.banner.server);

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(currentPath()).toBe(HOME_ROUTE);
    });

    expect(calls).toBe(2);
  });

  /**
   * **값을 고치면 앞 시도의 실패가 걷힌다** — **갈래마다 그대로**여야 한다.
   */
  it.each([
    ['로그인 정보 오류', 401, loginFailureBody()],
    ['서버 오류', 500, null],
  ])('%s 배너도 값을 고치면 걷힌다', async (_label, status, body) => {
    const { user } = renderScreen({ fetch: failing(status, body) });

    await fillCredentials(user);
    await user.click(submitButton());
    await screen.findByRole('alert');

    await user.type(passwordBox(), 'X');

    expect(screen.queryByRole('alert')).toBeNull();
  });

  /** 배너는 **한 자리에만** 선다 — 두 자리에 두면 사용자가 둘을 견준다. */
  it('배너가 한 자리에만 선다', async () => {
    const { user } = renderScreen({ fetch: failing(401, loginFailureBody()) });

    await fillCredentials(user);
    await user.click(submitButton());
    await screen.findByRole('alert');

    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  /** 실패한 뒤에도 다시 보낼 수 있어야 한다 — 화면이 폼을 막지 않는다. */
  it('실패한 뒤 버튼이 다시 열린다', async () => {
    const { user } = renderScreen({ fetch: failing(400, errorResponseBody()) });

    await fillCredentials(user);
    await user.click(submitButton());
    await screen.findByRole('alert');

    await attemptSettled();
  });
});

describe('LoginScreen — 성공하면 세션을 담는다', () => {
  const succeeding = (session = sessionBody()): StubFetch =>
    createStubFetch([sessionsRoute(() => jsonResponse(session))]);

  /**
   * ⭐ **응답을 깎지 않고 그대로 담는다**(완료 조건 T4-2). 지금 그리는 것은 이름 하나뿐이지만,
   * 뒤따르는 화면들이 권한 범위를 읽는다 — 여기서 필요한 것만 골라 담으면 그 화면들이
   * 다시 로그인을 시켜야 한다.
   */
  it('200이면 응답의 세션이 그대로 담긴다', async () => {
    const session = sessionBody();
    const { user } = renderScreen({ fetch: succeeding(session), probes: true });

    /* 짝 양성 — 담기 전에는 비어 있다. */
    expect(storedSession()).toBeNull();

    await fillCredentials(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(currentPath()).toBe(HOME_ROUTE);
    });

    expect(storedSession()).toEqual(session);
  });

  /**
   * ⭐ **권한 범위의 축은 사업부·공장 둘뿐이다** — 법인 축을 두지 않는다.
   * 축이 늘면 이 시험이 먼저 깨져, 계약이 바뀐 사실을 화면보다 앞서 알린다.
   */
  it('담긴 권한 범위에 사업부·공장 말고 다른 축이 없다', async () => {
    const { user } = renderScreen({ fetch: succeeding(), probes: true });

    await fillCredentials(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(storedSession()).not.toBeNull();
    });

    const scopes = storedSession()?.scopes ?? [];

    expect(scopes.length).toBeGreaterThan(0);

    for (const scope of scopes) {
      expect(Object.keys(scope).sort()).toEqual(['businessUnitId', 'plantId']);
      expect(scope).not.toHaveProperty('corporationId');
      expect(scope).not.toHaveProperty('legalEntityId');
    }
  });

  /** 실패하면 담지 않는다 — 담을 것이 없다. */
  it('401이면 세션을 담지 않는다', async () => {
    const { user } = renderScreen({
      fetch: createStubFetch([
        sessionsRoute(() => jsonResponse(loginFailureBody(), { status: 401 })),
      ]),
      probes: true,
    });

    await fillCredentials(user);
    await user.click(submitButton());
    await screen.findByRole('alert');

    expect(storedSession()).toBeNull();
    expect(currentPath()).toBe(LOGIN_ROUTE);
  });
});

describe('LoginScreen — 담고 나서 넘어간다', () => {
  /**
   * ⭐ **순서가 뜻을 정한다 — 담기가 실패하는 경로에서 드러난다.**
   *
   * 먼저 넘어가면 **이미 셸 안으로 들어간 뒤에** 실패가 온다: 로그인은 됐는데 누구인지 모르는
   * 화면이 남고, 사용자는 자기가 어디에 있는지도 무엇이 잘못됐는지도 알 수 없다.
   * 담고 나서 넘어가면 실패가 **로그인 화면 위에** 서고 그 자리에서 다시 시도할 수 있다.
   *
   * ⚠ 이 규율은 **정상 경로에서는 잴 수 없다**(둘이 같은 틱에 묶인다). 그래서 실패 경로가
   * 이 규율의 유일한 잣대다 — 주석에만 두지 않고 여기서 못 박는다.
   */
  it('세션 담기가 실패하면 넘어가지 않고 실패가 그 자리에 선다', async () => {
    signInFailure = new Error('세션을 담지 못했습니다');

    const { user } = renderScreen({
      fetch: createStubFetch([sessionsRoute(() => jsonResponse(sessionBody()))]),
      probes: true,
    });

    await fillCredentials(user);
    await user.click(submitButton());

    /* 실패가 화면에 섰다 — 침묵하지 않는다. */
    expect(await screen.findByRole('alert')).toBeInTheDocument();

    /* ⭐ 본론 — 셸 안으로 들어가지 않았다. */
    expect(currentPath()).toBe(LOGIN_ROUTE);
    expect(storedSession()).toBeNull();
  });
});
