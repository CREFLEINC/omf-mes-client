import type { ApiError } from '@omf-mes/api-client';
import { describe, expect, it } from 'vitest';

import { toIssueFailure } from './failure';
import type { IssueRunResult } from './mutations';

const resultOf = (over: Partial<IssueRunResult>): IssueRunResult => ({
  lotId: 1,
  isPrinted: false,
  failedAt: null,
  hasPrintedLabel: false,
  issue: null,
  error: null,
  ...over,
});

const forbiddenEnvelope = (kind: 'validation' | 'stateLocked'): ApiError => ({
  kind,
  errors: [{ scope: 'screen', code: 'PERMISSION_DENIED', message: '출력 권한이 없습니다.' }],
});

describe('toIssueFailure', () => {
  it('아직 아무것도 하지 않았거나 끝까지 갔으면 실패가 아니다', () => {
    expect(toIssueFailure(resultOf({}))).toBeNull();
    expect(toIssueFailure(resultOf({ isPrinted: true, failedAt: null }))).toBeNull();
  });

  it('인쇄에서 멈춘 것은 기록이 남은 실패다', () => {
    expect(toIssueFailure(resultOf({ failedAt: 'print' }))).toBe('printFailed');
  });

  it('⛔ 005 — LOT 등록 걸음이 없다: 발행 걸음의 409 · 400 은 그 밖의 실패다', () => {
    const conflict: ApiError = { kind: 'conflict', cause: 'user', message: '충돌' };
    const bare: ApiError = { kind: 'http', status: 400 };

    expect(toIssueFailure(resultOf({ failedAt: 'issue', error: conflict }))).toBe('other');
    expect(toIssueFailure(resultOf({ failedAt: 'issue', error: bare }))).toBe('other');
  });

  it('권한 거부는 봉투로 와도 상태 코드로 와도 같은 갈래다', () => {
    const bare: ApiError = { kind: 'http', status: 403 };

    expect(toIssueFailure(resultOf({ failedAt: 'issue', error: bare }))).toBe('issueForbidden');
    expect(
      toIssueFailure(resultOf({ failedAt: 'issue', error: forbiddenEnvelope('validation') })),
    ).toBe('issueForbidden');
    expect(
      toIssueFailure(resultOf({ failedAt: 'issue', error: forbiddenEnvelope('stateLocked') })),
    ).toBe('issueForbidden');
  });

  it('권한 거부가 아닌 봉투는 그 밖의 실패다', () => {
    const error: ApiError = {
      kind: 'validation',
      errors: [{ scope: 'field', code: 'REQUIRED', field: 'lotNo', message: '필수입니다.' }],
    };

    expect(toIssueFailure(resultOf({ failedAt: 'issue', error }))).toBe('other');
  });

  it('발행에서 LOT 상태 잠김(불량·폐기)은 그 사유로 말한다 — 뭉뚱그린 실패로 접지 않는다', () => {
    const locked: ApiError = {
      kind: 'stateLocked',
      errors: [
        {
          scope: 'screen',
          code: 'STATE_LOCKED',
          message: '자재 LOT 라벨을 발행할 수 없는 상태입니다.',
        },
      ],
    };

    expect(toIssueFailure(resultOf({ failedAt: 'issue', error: locked }))).toBe('labelStateLocked');
    expect(toIssueFailure(resultOf({ failedAt: 'render', error: locked }))).toBe('other');
  });

  it('갈래를 가릴 오류가 없으면 그 밖의 실패다', () => {
    expect(toIssueFailure(resultOf({ failedAt: 'issue', error: null }))).toBe('other');
  });
});
