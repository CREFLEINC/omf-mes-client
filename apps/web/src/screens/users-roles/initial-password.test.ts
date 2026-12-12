import { messages } from '@omf-mes/i18n';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  defaultInitialPassword,
  FALLBACK_INITIAL_PASSWORD,
  INITIAL_PASSWORD_MIN_LENGTH,
  validateInitialPassword,
} from './initial-password';

const t = messages.usersRoles.user.validation;

describe('defaultInitialPassword', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('환경변수에 값이 있으면 그 값을 낸다', () => {
    vi.stubEnv('VITE_DEFAULT_INITIAL_PASSWORD', 'SYN-PW-0001a');

    expect(defaultInitialPassword()).toBe('SYN-PW-0001a');
  });

  it('환경변수가 빈 문자열이면 배포 기본값을 낸다 — 빈 문자열은 「설정 안 함」과 같다', () => {
    vi.stubEnv('VITE_DEFAULT_INITIAL_PASSWORD', '');

    expect(defaultInitialPassword()).toBe(FALLBACK_INITIAL_PASSWORD);
  });

  it('코드 기본값 자체가 초기 비밀번호 규칙을 통과한다', () => {
    expect(validateInitialPassword(FALLBACK_INITIAL_PASSWORD)).toBeUndefined();
  });
});

describe('validateInitialPassword', () => {
  it('빈 값은 필수 문구다', () => {
    expect(validateInitialPassword('')).toBe(t.required);
  });

  it('7자는 숫자와 알파벳을 다 채워도 규칙 미달이다 — 하한을 한 자 못 채운다', () => {
    expect(validateInitialPassword('abcdef1')).toBe(
      t.initialPasswordWeak(INITIAL_PASSWORD_MIN_LENGTH),
    );
  });

  it('정확히 8자 숫자+알파벳은 통과한다 — 이 길이는 상한이 아니라 하한이다', () => {
    expect(validateInitialPassword('abcdefg1')).toBeUndefined();
  });

  it('알파벳만 8자는 숫자가 없어 규칙 미달이다', () => {
    expect(validateInitialPassword('abcdefgh')).toBe(
      t.initialPasswordWeak(INITIAL_PASSWORD_MIN_LENGTH),
    );
  });

  it('숫자만 8자는 알파벳이 없어 규칙 미달이다', () => {
    expect(validateInitialPassword('12345678')).toBe(
      t.initialPasswordWeak(INITIAL_PASSWORD_MIN_LENGTH),
    );
  });

  it('특수문자를 섞은 8자 숫자+알파벳은 통과한다 — 특수문자는 금지가 아니다', () => {
    expect(validateInitialPassword('ab1@cd2!')).toBeUndefined();
  });

  it('앞뒤 공백을 포함해 8자를 채우면 통과한다 — 다듬으면 7자라 다듬지 않는다는 것을 알 수 있다', () => {
    const withTrailingSpace = 'ab12345 ';

    expect(withTrailingSpace.trim().length).toBe(7);
    expect(validateInitialPassword(withTrailingSpace)).toBeUndefined();
  });

  it('공백만 8자는 빈 칸이 아니라 규칙 미달이다', () => {
    const spacesOnly = ' '.repeat(INITIAL_PASSWORD_MIN_LENGTH);

    expect(validateInitialPassword(spacesOnly)).toBe(
      t.initialPasswordWeak(INITIAL_PASSWORD_MIN_LENGTH),
    );
    expect(validateInitialPassword(spacesOnly)).not.toBe(t.required);
  });

  it('한글만 + 숫자는 알파벳이 없어 규칙 미달이다', () => {
    expect(validateInitialPassword('비밀번호1234')).toBe(
      t.initialPasswordWeak(INITIAL_PASSWORD_MIN_LENGTH),
    );
  });

  it('한글 + 숫자 + 알파벳은 통과한다 — 한글을 금지하지 않는다', () => {
    expect(validateInitialPassword('비밀번호1234a')).toBeUndefined();
  });

  it('전각 숫자만 + 알파벳은 숫자가 없어 규칙 미달이다', () => {
    expect(validateInitialPassword('abcdefg１')).toBe(
      t.initialPasswordWeak(INITIAL_PASSWORD_MIN_LENGTH),
    );
  });

  it('서로게이트 쌍은 코드 단위로 세어져 코드포인트 하한에 못 미쳐도 통과한다', () => {
    const withEmoji = `ab1${'😀'.repeat(3)}`;

    expect([...withEmoji]).toHaveLength(6);
    expect(withEmoji.length).toBe(9);
    expect(validateInitialPassword(withEmoji)).toBeUndefined();
  });
});
