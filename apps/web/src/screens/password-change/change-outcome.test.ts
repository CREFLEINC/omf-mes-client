import { describe, expect, it } from 'vitest';

import {
  PASSWORD_FORM_FIELDS,
  boundField,
  splitInvalidErrors,
  toChangeOutcome,
} from './change-outcome';
import {
  currentMismatchBody,
  errorItemsBody,
  fieldErrorBody,
  mismatchBodyWithAttemptsHint,
} from './fixtures';

const NO_STATUS = 0;

describe('toChangeOutcome — 응답을 화면 갈래로 옮긴다', () => {
  it('401이면 현재 비밀번호 불일치다', () => {
    expect(toChangeOutcome(401, currentMismatchBody())).toEqual({ kind: 'currentMismatch' });
  });

  it('401 본문에 남은 횟수가 실려 와도 갈래에 담지 않는다', () => {
    const outcome = toChangeOutcome(401, mismatchBodyWithAttemptsHint());

    expect(outcome).toEqual({ kind: 'currentMismatch' });
    expect(JSON.stringify(outcome)).not.toContain('remaining');
  });

  it('상태 코드가 없으면 통신 실패다', () => {
    expect(toChangeOutcome(NO_STATUS, null)).toEqual({ kind: 'network' });
  });

  it('가를 근거가 없으면 상태 코드를 안고 unknown으로 둔다', () => {
    expect(toChangeOutcome(500, null)).toEqual({ kind: 'unknown', status: 500 });
    expect(toChangeOutcome(403, currentMismatchBody())).toEqual({ kind: 'unknown', status: 403 });
  });

  it('400은 자격 갈래로 꾸미지 않는다', () => {
    expect(toChangeOutcome(400, currentMismatchBody()).kind).not.toBe('currentMismatch');
    expect(toChangeOutcome(400, currentMismatchBody()).kind).toBe('invalid');
  });
});

describe('boundField — 그 진술이 어느 칸에 매였는가', () => {
  it('현재 비밀번호 불일치는 그 칸에 매인다', () => {
    expect(boundField({ kind: 'currentMismatch' })).toBe('currentPassword');
  });

  it('통신 실패와 가를 근거 없음은 어느 칸에도 매이지 않는다', () => {
    expect(boundField({ kind: 'currentMismatch' })).not.toBeNull();

    expect(boundField({ kind: 'network' })).toBeNull();
    expect(boundField({ kind: 'unknown', status: 500 })).toBeNull();
  });
});

describe('toChangeOutcome — 서버가 준 검증 오류(400)', () => {
  it('400에 쓸 만한 오류 목록이 있으면 그 목록을 안고 온다', () => {
    const body = fieldErrorBody('currentPassword');

    expect(toChangeOutcome(400, body)).toEqual({ kind: 'invalid', errors: body.errors });
  });

  it('오류 목록이 없거나 형태가 다르면 가를 근거 없음으로 둔다', () => {
    expect(toChangeOutcome(400, fieldErrorBody()).kind).toBe('invalid');

    expect(toChangeOutcome(400, { errors: [] })).toEqual({ kind: 'unknown', status: 400 });
    expect(toChangeOutcome(400, { errors: [{ scope: 'nope' }] })).toEqual({
      kind: 'unknown',
      status: 400,
    });
    expect(toChangeOutcome(400, null)).toEqual({ kind: 'unknown', status: 400 });
  });
});

describe('splitInvalidErrors — 인라인과 배너를 가른다', () => {
  it('입력칸이 있는 이름은 그 칸에 붙는다', () => {
    const split = splitInvalidErrors(
      fieldErrorBody('newPassword', '합성 칸 오류 문구입니다.').errors,
    );

    expect(split.fieldErrors).toEqual({ newPassword: '합성 칸 오류 문구입니다.' });
    expect(split.bannerLines).toEqual([]);
  });

  it('모르는 이름은 배너로 올라간다 — 어디에도 안 보이는 경로가 없다', () => {
    const split = splitInvalidErrors(
      fieldErrorBody('confirmPassword', '합성 모르는 칸 문구입니다.').errors,
    );

    expect(split.fieldErrors).toEqual({});
    expect(split.bannerLines).toEqual(['합성 모르는 칸 문구입니다.']);
  });

  it('화면 수준 오류는 배너로 올라간다', () => {
    const split = splitInvalidErrors(currentMismatchBody().errors);

    expect(split.fieldErrors).toEqual({});
    expect(split.bannerLines).toEqual(['합성 실패 문구입니다.']);
  });

  it('빈 문구와 공백 문구는 인라인에도 배너에도 서지 않는다', () => {
    const split = splitInvalidErrors(
      errorItemsBody([
        { scope: 'field', field: 'newPassword', code: 'SYN_CODE_C', message: '   ' },
        { scope: 'screen', code: 'SYN_CODE_D', message: '' },
        { scope: 'screen', code: 'SYN_CODE_E', message: '합성 남은 문구입니다.' },
      ]).errors,
    );

    expect(split.fieldErrors).toEqual({});
    expect(split.bannerLines).toEqual(['합성 남은 문구입니다.']);
  });

  it('같은 칸을 두 번 지목하면 첫 문장만 선다', () => {
    const split = splitInvalidErrors(
      errorItemsBody([
        {
          scope: 'field',
          field: 'currentPassword',
          code: 'SYN_CODE_F',
          message: '합성 첫 문구입니다.',
        },
        {
          scope: 'field',
          field: 'currentPassword',
          code: 'SYN_CODE_G',
          message: '합성 둘째 문구입니다.',
        },
      ]).errors,
    );

    expect(split.fieldErrors).toEqual({ currentPassword: '합성 첫 문구입니다.' });
    expect(split.bannerLines).toEqual([]);
  });

  it('확인 칸은 인라인 대상이 아니다', () => {
    expect(PASSWORD_FORM_FIELDS).toEqual(['currentPassword', 'newPassword']);
    expect(PASSWORD_FORM_FIELDS).not.toContain('confirmPassword');
  });
});
