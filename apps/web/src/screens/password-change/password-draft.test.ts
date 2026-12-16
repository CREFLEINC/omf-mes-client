import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { passwordDraftFixture } from './fixtures';
import {
  ALL_ERRORS_REVEALED,
  MIN_NEW_PASSWORD_LENGTH,
  NO_ERRORS_REVEALED,
  emptyPasswordDraft,
  firstInvalidField,
  hideResolved,
  revealOnBlur,
  validatePasswordDraft,
} from './password-draft';

const t = messages.passwordChange;

const TOO_SHORT = 'S'.repeat(MIN_NEW_PASSWORD_LENGTH - 1);
const EXACTLY_MIN = 'S'.repeat(MIN_NEW_PASSWORD_LENGTH);

describe('MIN_NEW_PASSWORD_LENGTH', () => {
  it('계약이 정한 8이다', () => {
    expect(MIN_NEW_PASSWORD_LENGTH).toBe(8);
  });

  it('길이 오류와 규칙 안내가 그 상수를 주입받는다', () => {
    expect(t.validation.tooShort(MIN_NEW_PASSWORD_LENGTH)).toContain(
      String(MIN_NEW_PASSWORD_LENGTH),
    );
    expect(t.notice(MIN_NEW_PASSWORD_LENGTH)).toContain(String(MIN_NEW_PASSWORD_LENGTH));
  });
});

describe('validatePasswordDraft', () => {
  it('세 칸이 규칙을 만족하면 오류가 없다', () => {
    expect(validatePasswordDraft(passwordDraftFixture())).toEqual({});
  });

  it('빈 칸마다 입력을 요청한다', () => {
    expect(validatePasswordDraft(emptyPasswordDraft)).toEqual({
      currentPassword: t.validation.currentRequired,
      newPassword: t.validation.newRequired,
      confirmPassword: t.validation.confirmRequired,
    });
  });

  it('공백만 쳐도 빈 칸으로 보지 않는다', () => {
    const blank = ' '.repeat(MIN_NEW_PASSWORD_LENGTH);

    expect(
      validatePasswordDraft({ currentPassword: ' ', newPassword: blank, confirmPassword: blank }),
    ).toEqual({});
  });

  it('새 비밀번호가 최소 길이보다 짧으면 그 칸에 길이 오류가 붙는다', () => {
    const errors = validatePasswordDraft(
      passwordDraftFixture({ newPassword: TOO_SHORT, confirmPassword: TOO_SHORT }),
    );

    expect(errors).toEqual({ newPassword: t.validation.tooShort(MIN_NEW_PASSWORD_LENGTH) });
  });

  it('최소 길이를 딱 채우면 길이 오류가 없다', () => {
    const errors = validatePasswordDraft(
      passwordDraftFixture({ newPassword: EXACTLY_MIN, confirmPassword: EXACTLY_MIN }),
    );

    expect(errors.newPassword).toBeUndefined();
  });

  it('새 비밀번호가 현재 비밀번호와 같으면 그 칸에 오류가 붙는다', () => {
    const draft = passwordDraftFixture();
    const errors = validatePasswordDraft({
      ...draft,
      newPassword: draft.currentPassword,
      confirmPassword: draft.currentPassword,
    });

    expect(errors).toEqual({ newPassword: t.validation.sameAsCurrent });
  });

  it('확인 값이 다르면 확인 칸에만 오류가 붙는다', () => {
    const errors = validatePasswordDraft(
      passwordDraftFixture({ confirmPassword: 'SYN-OTHER-0001' }),
    );

    expect(errors).toEqual({ confirmPassword: t.validation.confirmMismatch });
  });
});

describe('firstInvalidField', () => {
  it('위에서부터 처음 틀린 칸을 가리킨다', () => {
    expect(firstInvalidField(validatePasswordDraft(emptyPasswordDraft))).toBe('currentPassword');
    expect(
      firstInvalidField(validatePasswordDraft(passwordDraftFixture({ confirmPassword: '' }))),
    ).toBe('confirmPassword');
  });

  it('틀린 칸이 없으면 가리키지 않는다', () => {
    expect(firstInvalidField({})).toBeUndefined();
  });
});

describe('revealOnBlur', () => {
  it('값이 있는 칸을 벗어나면 그 칸의 오류를 보인다', () => {
    const draft = { ...emptyPasswordDraft, newPassword: TOO_SHORT };

    expect(revealOnBlur(NO_ERRORS_REVEALED, draft, 'newPassword')).toEqual({
      ...NO_ERRORS_REVEALED,
      newPassword: true,
    });
  });

  it('빈 칸을 벗어나면 아무것도 보이지 않는다', () => {
    expect(revealOnBlur(NO_ERRORS_REVEALED, emptyPasswordDraft, 'currentPassword')).toEqual(
      NO_ERRORS_REVEALED,
    );
  });

  it('확인 값을 넣은 뒤 새 비밀번호 칸을 벗어나면 확인 칸의 오류도 보인다', () => {
    const draft = passwordDraftFixture();

    expect(revealOnBlur(NO_ERRORS_REVEALED, draft, 'newPassword')).toEqual({
      currentPassword: false,
      newPassword: true,
      confirmPassword: true,
    });
  });

  it('이미 보이던 오류는 그대로 둔다', () => {
    expect(revealOnBlur(ALL_ERRORS_REVEALED, emptyPasswordDraft, 'currentPassword')).toEqual(
      ALL_ERRORS_REVEALED,
    );
  });
});

describe('hideResolved', () => {
  it('고쳐서 맞은 칸의 오류만 감춘다', () => {
    const draft = passwordDraftFixture({ confirmPassword: '' });

    expect(hideResolved(ALL_ERRORS_REVEALED, draft)).toEqual({
      currentPassword: false,
      newPassword: false,
      confirmPassword: true,
    });
  });

  it('보이지 않던 오류를 새로 보이지 않는다', () => {
    expect(hideResolved(NO_ERRORS_REVEALED, emptyPasswordDraft)).toEqual(NO_ERRORS_REVEALED);
  });
});
