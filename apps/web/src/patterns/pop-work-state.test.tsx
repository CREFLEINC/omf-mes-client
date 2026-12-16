import { messages } from '@omf-mes/i18n';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  PopWorkStateValue,
  isNotStartedWorkOrder,
  pickShownSession,
  popWorkStateOf,
} from './pop-work-state';

const t = messages.popUniform.workState;

const session = (patch: Record<string, unknown> = {}) =>
  ({
    workSessionId: 1,
    workOrderId: 701,
    sessionNo: 1,
    terminalId: 171,
    terminalCode: 'POP-005',
    startedAt: '2026-12-16T09:12:00+07:00',
    statusCode: 'RUNNING',
    ...patch,
  }) as Parameters<typeof popWorkStateOf>[0] & object;

const textOf = (state: ReturnType<typeof popWorkStateOf>, now: string): string =>
  render(<PopWorkStateValue state={state} now={new Date(now)} />).container.textContent ?? '';

describe('pickShownSession', () => {
  it('끝난 작업은 고르지 않는다', () => {
    expect(pickShownSession([session({ endedAt: '2026-12-16T10:00:00+07:00' })])).toBeNull();
  });

  it('진행 중인 작업을 중단된 작업보다 먼저 고른다', () => {
    const picked = pickShownSession([
      session({ workSessionId: 1, statusCode: 'STOPPED', startedAt: '2026-12-16T11:00:00+07:00' }),
      session({ workSessionId: 2, statusCode: 'RUNNING', startedAt: '2026-12-16T09:12:00+07:00' }),
    ]);

    expect(picked?.workSessionId).toBe(2);
  });

  it('진행 중인 작업이 여럿이면 나중에 시작한 것을 고른다', () => {
    const picked = pickShownSession([
      session({ workSessionId: 1, startedAt: '2026-12-16T08:00:00+07:00' }),
      session({ workSessionId: 2, startedAt: '2026-12-16T09:12:00+07:00' }),
    ]);

    expect(picked?.workSessionId).toBe(2);
  });
});

describe('popWorkStateOf', () => {
  it('진행 중인 작업이 없는 미착수 작업지시는 시작 전이다', () => {
    expect(popWorkStateOf(null, 'RELEASED')).toEqual({ kind: 'notStarted' });
    expect(isNotStartedWorkOrder('RELEASED', false)).toBe(true);
  });

  it('미착수가 아니면 진행 중인 작업이 없어도 시작 전이 아니다', () => {
    expect(popWorkStateOf(null, 'IN_PROGRESS')).toEqual({ kind: 'none' });
    expect(isNotStartedWorkOrder('IN_PROGRESS', false)).toBe(false);
  });

  it('미착수 작업지시라도 진행 중인 작업이 있으면 시작 전이 아니다', () => {
    expect(isNotStartedWorkOrder('RELEASED', true)).toBe(false);
  });

  it('진행 중이 아닌 열린 작업은 중단이다', () => {
    expect(popWorkStateOf(session({ statusCode: 'STOPPED' }), 'SUSPENDED')).toMatchObject({
      kind: 'stopped',
      terminalCode: 'POP-005',
    });
  });
});

describe('PopWorkStateValue', () => {
  it('오늘 시작한 작업은 단말과 시각만 적는다', () => {
    expect(textOf(popWorkStateOf(session(), 'IN_PROGRESS'), '2026-12-16T11:00:00+07:00')).toBe(
      `${t.running} POP-005 ${t.startedAt('09:12')}`,
    );
  });

  it('다른 날 시작한 작업은 날짜를 붙인다', () => {
    expect(textOf(popWorkStateOf(session(), 'IN_PROGRESS'), '2026-12-17T01:00:00+07:00')).toBe(
      `${t.running} POP-005 ${t.startedAt('12-16 09:12')}`,
    );
  });

  it('단말 코드가 없으면 시각만 적는다', () => {
    expect(
      textOf(
        popWorkStateOf(session({ terminalCode: undefined }), 'IN_PROGRESS'),
        '2026-12-16T11:00:00+07:00',
      ),
    ).toBe(`${t.running} ${t.startedAt('09:12')}`);
  });

  it('시작 전이면 낱말만 적는다', () => {
    expect(textOf({ kind: 'notStarted' }, '2026-12-16T11:00:00+07:00')).toBe(t.notStarted);
  });
});
