import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import {
  canSubmit,
  emptyLoginDraft,
  firstEmptyField,
  LOGIN_ID_MAX_LENGTH,
  type LoginDraft,
} from './login-draft';

const t = messages.login;

const SYNTHETIC_LOGIN_ID = 'SYN-LOGIN-01';
const SYNTHETIC_PASSWORD = 'SYN-PW-VALUE-01';

const draft = (overrides: Partial<LoginDraft> = {}): LoginDraft => ({
  ...emptyLoginDraft,
  ...overrides,
});

describe('emptyLoginDraft', () => {
  it('두 칸이 모두 빈 글자로 선다', () => {
    expect(emptyLoginDraft).toEqual({ loginId: '', password: '' });
  });
});

describe('LOGIN_ID_MAX_LENGTH', () => {
  it('계약이 정한 아이디 상한 100을 그대로 든다', () => {
    expect(LOGIN_ID_MAX_LENGTH).toBe(100);
  });
});

describe('canSubmit', () => {
  it('두 칸을 다 채우면 보낼 수 있다', () => {
    expect(canSubmit(draft({ loginId: SYNTHETIC_LOGIN_ID, password: SYNTHETIC_PASSWORD }))).toBe(
      true,
    );
  });

  it('아이디만 채우면 보낼 수 없다', () => {
    expect(canSubmit(draft({ loginId: SYNTHETIC_LOGIN_ID }))).toBe(false);
  });

  it('비밀번호만 채우면 보낼 수 없다', () => {
    expect(canSubmit(draft({ password: SYNTHETIC_PASSWORD }))).toBe(false);
  });

  it('아이디에 공백만 있으면 빈 값으로 본다', () => {
    expect(canSubmit(draft({ loginId: '   ', password: SYNTHETIC_PASSWORD }))).toBe(false);
    expect(canSubmit(draft({ loginId: '   ', password: '   ' }))).toBe(false);
  });

  it('비밀번호는 가려진 칸이라 공백도 값으로 본다', () => {
    expect(canSubmit(draft({ loginId: SYNTHETIC_LOGIN_ID, password: '   ' }))).toBe(true);
  });

  it('앞뒤 공백을 걷어낸 값이 남으면 보낼 수 있다', () => {
    expect(
      canSubmit(
        draft({ loginId: `  ${SYNTHETIC_LOGIN_ID}  `, password: `  ${SYNTHETIC_PASSWORD}` }),
      ),
    ).toBe(true);
  });

  it('비밀번호 길이를 재지 않는다', () => {
    expect(canSubmit(draft({ loginId: SYNTHETIC_LOGIN_ID, password: 'a' }))).toBe(true);
  });

  it('아이디 상한을 넘겨도 이 판정은 막지 않는다', () => {
    expect(
      canSubmit(
        draft({ loginId: 'A'.repeat(LOGIN_ID_MAX_LENGTH + 1), password: SYNTHETIC_PASSWORD }),
      ),
    ).toBe(true);
  });
});

describe('firstEmptyField', () => {
  it('두 칸을 다 채우면 옮길 칸이 없다', () => {
    expect(
      firstEmptyField(draft({ loginId: SYNTHETIC_LOGIN_ID, password: SYNTHETIC_PASSWORD })),
    ).toBeUndefined();
  });

  it('아이디가 비었으면 비밀번호가 있어도 아이디 칸이다', () => {
    expect(firstEmptyField(emptyLoginDraft)).toBe('loginId');
    expect(firstEmptyField(draft({ password: SYNTHETIC_PASSWORD }))).toBe('loginId');
  });

  it('공백뿐인 아이디는 빈 칸이다', () => {
    expect(firstEmptyField(draft({ loginId: '   ', password: SYNTHETIC_PASSWORD }))).toBe(
      'loginId',
    );
  });

  it('아이디만 채웠으면 비밀번호 칸이다', () => {
    expect(firstEmptyField(draft({ loginId: SYNTHETIC_LOGIN_ID }))).toBe('password');
  });

  it('공백뿐인 비밀번호는 채운 것이다', () => {
    expect(
      firstEmptyField(draft({ loginId: SYNTHETIC_LOGIN_ID, password: '   ' })),
    ).toBeUndefined();
  });

  it('옮길 칸이 없는 것과 보낼 수 있는 것이 언제나 같다', () => {
    const cases: LoginDraft[] = [
      emptyLoginDraft,
      draft({ loginId: SYNTHETIC_LOGIN_ID }),
      draft({ password: SYNTHETIC_PASSWORD }),
      draft({ loginId: '   ', password: '   ' }),
      draft({ loginId: SYNTHETIC_LOGIN_ID, password: SYNTHETIC_PASSWORD }),
      draft({ loginId: ` ${SYNTHETIC_LOGIN_ID} `, password: ` ${SYNTHETIC_PASSWORD} ` }),
    ];

    for (const candidate of cases) {
      expect(firstEmptyField(candidate) === undefined).toBe(canSubmit(candidate));
    }
  });
});

describe('login 블록의 문구 규율', () => {
  it('비활성 사유가 로그인 버튼 이름으로 시작하지 않는다', () => {
    const reasons = Object.values(t.actionReasons);

    expect(reasons.length).toBeGreaterThan(0);

    for (const reason of reasons) {
      expect(reason.startsWith(t.actions.submit)).toBe(false);
    }
  });

  it('사유와 실패 문구가 한쪽 칸만 지목하지 않는다', () => {
    const bannerValues: readonly unknown[] = Object.values(t.banner);
    const plain = bannerValues.filter((value): value is string => typeof value === 'string');

    expect(plain.length).toBe(bannerValues.length);

    const sentences = [...Object.values(t.actionReasons), ...Object.values(t.hints), ...plain];

    expect(sentences.length).toBeGreaterThan(0);

    for (const sentence of sentences) {
      const namesLoginId = sentence.includes(t.fields.loginId);
      const namesPassword = sentence.includes(t.fields.password);

      expect(namesLoginId).toBe(namesPassword);
    }
  });
});
