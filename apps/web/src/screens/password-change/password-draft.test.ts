import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { passwordDraftFixture } from './fixtures';
import {
  MIN_NEW_PASSWORD_LENGTH,
  canSubmit,
  emptyPasswordDraft,
  submitDisabledReason,
  validatePasswordDraft,
} from './password-draft';

const t = messages.passwordChange;

const SYNTHETIC_CURRENT = 'SYN-CURRENT-01';
const SYNTHETIC_NEXT = 'SYN-NEXT-0001';

const TOO_SHORT = 'S'.repeat(MIN_NEW_PASSWORD_LENGTH - 1);
const EXACTLY_MIN = 'S'.repeat(MIN_NEW_PASSWORD_LENGTH);

describe('MIN_NEW_PASSWORD_LENGTH — 계약에서 옮겨 온 값', () => {
  it('계약이 정한 8이다', () => {
    expect(MIN_NEW_PASSWORD_LENGTH).toBe(8);
  });

  it('길이 오류 문구가 그 상수를 주입받는다', () => {
    expect(t.validation.tooShort(MIN_NEW_PASSWORD_LENGTH)).toContain(
      String(MIN_NEW_PASSWORD_LENGTH),
    );
    expect(t.validation.tooShort(MIN_NEW_PASSWORD_LENGTH + 1)).not.toBe(
      t.validation.tooShort(MIN_NEW_PASSWORD_LENGTH),
    );
  });
});

describe('validatePasswordDraft — 화면이 보내기 전에 잡는 것', () => {
  it('새 비밀번호가 최소 길이보다 짧으면 그 칸에 길이 오류가 선다', () => {
    const errors = validatePasswordDraft(
      passwordDraftFixture({ newPassword: TOO_SHORT, confirmPassword: TOO_SHORT }),
    );

    expect(errors.newPassword).toBe(t.validation.tooShort(MIN_NEW_PASSWORD_LENGTH));
  });

  it('최소 길이를 딱 채우면 길이 오류가 사라진다', () => {
    const short = validatePasswordDraft(
      passwordDraftFixture({ newPassword: TOO_SHORT, confirmPassword: TOO_SHORT }),
    );

    expect(short.newPassword).toBe(t.validation.tooShort(MIN_NEW_PASSWORD_LENGTH));

    const exact = validatePasswordDraft(
      passwordDraftFixture({ newPassword: EXACTLY_MIN, confirmPassword: EXACTLY_MIN }),
    );

    expect(exact.newPassword).toBeUndefined();
  });

  it('새 비밀번호와 확인 값이 다르면 두 칸 모두에 오류가 선다', () => {
    const errors = validatePasswordDraft(
      passwordDraftFixture({ newPassword: SYNTHETIC_NEXT, confirmPassword: `${SYNTHETIC_NEXT}-X` }),
    );

    expect(errors.newPassword).toBe(t.validation.confirmMismatch);
    expect(errors.confirmPassword).toBe(t.validation.confirmMismatch);
  });

  it('길이도 모자라고 확인 값도 다르면 새 칸은 길이 문구, 확인 칸은 불일치 문구다', () => {
    const errors = validatePasswordDraft(
      passwordDraftFixture({ newPassword: TOO_SHORT, confirmPassword: `${TOO_SHORT}-X` }),
    );

    expect(errors.newPassword).toBe(t.validation.tooShort(MIN_NEW_PASSWORD_LENGTH));
    expect(errors.confirmPassword).toBe(t.validation.confirmMismatch);
  });

  it('새 비밀번호가 현재 비밀번호와 같으면 그 칸에 오류가 선다', () => {
    const errors = validatePasswordDraft(
      passwordDraftFixture({
        currentPassword: SYNTHETIC_NEXT,
        newPassword: SYNTHETIC_NEXT,
        confirmPassword: SYNTHETIC_NEXT,
      }),
    );

    expect(errors.newPassword).toBe(t.validation.sameAsCurrent);
  });

  it('앞뒤 공백만 다른 값은 「현재와 같다」로 보지 않는다', () => {
    const same = validatePasswordDraft(
      passwordDraftFixture({
        currentPassword: SYNTHETIC_NEXT,
        newPassword: SYNTHETIC_NEXT,
        confirmPassword: SYNTHETIC_NEXT,
      }),
    );

    expect(same.newPassword).toBe(t.validation.sameAsCurrent);

    const padded = ` ${SYNTHETIC_NEXT} `;
    const errors = validatePasswordDraft(
      passwordDraftFixture({
        currentPassword: SYNTHETIC_NEXT,
        newPassword: padded,
        confirmPassword: padded,
      }),
    );

    expect(errors.newPassword).toBeUndefined();
  });

  it('빈 칸에는 오류를 만들지 않는다', () => {
    const filled = validatePasswordDraft(
      passwordDraftFixture({ newPassword: TOO_SHORT, confirmPassword: TOO_SHORT }),
    );

    expect(filled.newPassword).toBe(t.validation.tooShort(MIN_NEW_PASSWORD_LENGTH));

    expect(validatePasswordDraft(emptyPasswordDraft)).toEqual({});
  });

  it('새 비밀번호가 비어 있으면 확인 칸에 불일치 오류를 세우지 않는다', () => {
    const both = validatePasswordDraft(
      passwordDraftFixture({ newPassword: SYNTHETIC_NEXT, confirmPassword: `${SYNTHETIC_NEXT}-X` }),
    );

    expect(both.confirmPassword).toBe(t.validation.confirmMismatch);

    const errors = validatePasswordDraft(
      passwordDraftFixture({ newPassword: '', confirmPassword: SYNTHETIC_NEXT }),
    );

    expect(errors.confirmPassword).toBeUndefined();
    expect(errors.newPassword).toBeUndefined();
  });

  it('공백만 친 칸도 채운 것으로 센다', () => {
    const spaces = ' '.repeat(MIN_NEW_PASSWORD_LENGTH);
    const draft = passwordDraftFixture({
      currentPassword: SYNTHETIC_CURRENT,
      newPassword: spaces,
      confirmPassword: spaces,
    });

    expect(validatePasswordDraft(draft)).toEqual({});
    expect(canSubmit(draft)).toBe(true);
  });
});

describe('canSubmit · submitDisabledReason — 한 판정에서 갈라 나온다', () => {
  it('세 칸이 채워지고 규칙을 만족하면 보낼 수 있고 사유가 없다', () => {
    const draft = passwordDraftFixture();

    expect(canSubmit(draft)).toBe(true);
    expect(submitDisabledReason(draft)).toBeUndefined();
  });

  it('빈 칸이 있으면 잠기고 사유가 「모두 입력하면 쓸 수 있다」를 말한다', () => {
    const cases = [
      passwordDraftFixture({ currentPassword: '' }),
      passwordDraftFixture({ newPassword: '' }),
      passwordDraftFixture({ confirmPassword: '' }),
      emptyPasswordDraft,
    ];

    for (const draft of cases) {
      expect(canSubmit(draft)).toBe(false);
      expect(submitDisabledReason(draft)).toBe(t.actionReasons.incomplete);
    }
  });

  it('규칙이 깨졌으면 잠기고 사유가 칸의 오류를 가리킨다', () => {
    const draft = passwordDraftFixture({
      newPassword: TOO_SHORT,
      confirmPassword: TOO_SHORT,
    });

    expect(canSubmit(draft)).toBe(false);
    expect(submitDisabledReason(draft)).toBe(t.actionReasons.invalid);
  });

  it('빈 칸과 규칙 위반이 함께 있으면 채우라는 사유가 앞선다', () => {
    const draft = passwordDraftFixture({ newPassword: TOO_SHORT, confirmPassword: '' });

    expect(submitDisabledReason(draft)).toBe(t.actionReasons.incomplete);
  });
});
