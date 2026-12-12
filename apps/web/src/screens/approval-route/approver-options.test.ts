import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { approverNote, toApproverOptions, type ApproverLookup } from './approver-options';
import { userFixtures } from './fixtures';
import type { AppUser } from './types';

const t = messages.approvalRoute;

const userAt = (index: number): AppUser => userFixtures[index] as AppUser;

const lookup = (overrides: Partial<ApproverLookup> = {}): ApproverLookup => ({
  options: [],
  isError: false,
  truncated: false,
  refetch: () => undefined,
  ...overrides,
});

describe('toApproverOptions', () => {
  it('표시명과 로그인ID를 함께 낸다 — 같은 이름이 둘일 수 있다', () => {
    expect(toApproverOptions(userFixtures)[0]).toMatchObject({
      value: '9301',
      label: '합성 승인자1 · sample.user1',
      appUserId: 9301,
      approverName: '합성 승인자1',
    });
  });

  it('차례를 바꾸지 않는다 — 서버가 준 차례가 뜻일 수 있다', () => {
    expect(toApproverOptions(userFixtures).map((option) => option.appUserId)).toEqual(
      userFixtures.map((user) => user.appUserId),
    );
  });

  it('표시명이 비면 로그인ID로 적고 내부 번호를 내지 않는다', () => {
    const options = toApproverOptions([{ ...userAt(0), appUserId: 9309, userName: '' }]);

    expect(options[0]?.label).toBe('sample.user1');
    expect(options[0]?.approverName).toBe('sample.user1');
    expect(options[0]?.label).not.toContain('9309');
  });

  it('사용 여부를 그대로 들고 온다 — 새 단계의 경고 판정 근거다', () => {
    expect(toApproverOptions(userFixtures).map((option) => option.isActive)).toEqual(
      userFixtures.map((user) => user.isActive),
    );
  });

  it('부서 이름을 담지 않는다 — 사용자 목록이 주지 않는 값이다', () => {
    for (const option of toApproverOptions(userFixtures)) {
      expect(option.label).not.toContain('부서');
    }
  });
});

describe('approverNote', () => {
  it('평소에는 아무 말도 하지 않는다', () => {
    expect(approverNote(lookup())).toBeUndefined();
  });

  it('목록이 잘리면 밝힌다', () => {
    expect(approverNote(lookup({ truncated: true }))).toBe(t.notes.approverListTruncated);
  });

  it('불러오지 못하면 밝힌다', () => {
    expect(approverNote(lookup({ isError: true }))).toBe(t.notes.approverListFailed);
  });

  it('실패와 잘림이 겹치면 실패를 낸다', () => {
    expect(approverNote(lookup({ isError: true, truncated: true }))).toBe(
      t.notes.approverListFailed,
    );
  });
});
