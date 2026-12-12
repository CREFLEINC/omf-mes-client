import { describe, expect, it } from 'vitest';

import { resolveActions, type ActionInputs } from './actions';

const inputs = (over: Partial<ActionInputs> = {}): ActionInputs => ({
  running: true,
  stopped: false,
  lastQueuedType: null,
  lastSentType: null,
  isRefetching: false,
  ...over,
});

describe('resolveActions — 같은 방향을 두 번 열지 않는다', () => {
  it('큐가 비어 있으면 서버가 말하는 상태를 따른다', () => {
    expect(resolveActions(inputs())).toEqual({ canStop: true, canResume: false, canEnd: true });
    expect(resolveActions(inputs({ running: false, stopped: true }))).toEqual({
      canStop: false,
      canResume: true,
      canEnd: false,
    });
  });

  it('세션이 없거나 끝났으면 둘 다 열지 않는다', () => {
    expect(resolveActions(inputs({ running: false, stopped: false }))).toEqual({
      canStop: false,
      canResume: false,
      canEnd: false,
    });
  });

  it('담긴 중단이 아직 안 나갔으면 중단만 잠기고 재개는 열린다', () => {
    expect(resolveActions(inputs({ lastQueuedType: 'STOP' }))).toEqual({
      canStop: false,
      canResume: true,
      canEnd: false,
    });
  });

  it('담긴 재개가 아직 안 나갔으면 재개만 잠긴다', () => {
    expect(resolveActions(inputs({ running: false, lastQueuedType: 'RESUME' }))).toEqual({
      canStop: true,
      canResume: false,
      canEnd: true,
    });
  });

  it('보낸 직후 다시 읽는 중이면 방금 보낸 방향을 잠근 채 둔다', () => {
    expect(
      resolveActions(inputs({ running: true, lastSentType: 'STOP', isRefetching: true })),
    ).toEqual({ canStop: false, canResume: true, canEnd: false });
  });

  it('다시 읽기가 끝나면 서버가 말하는 상태로 돌아간다', () => {
    expect(resolveActions(inputs({ running: false, stopped: true, lastSentType: 'STOP' }))).toEqual(
      { canStop: false, canResume: true, canEnd: false },
    );
  });

  it('담긴 종료가 아직 안 나갔으면 셋 다 잠근다', () => {
    expect(resolveActions(inputs({ lastQueuedType: 'END' }))).toEqual({
      canStop: false,
      canResume: false,
      canEnd: false,
    });
  });

  it('보낸 종료의 다시 읽기 구간에도 셋 다 잠긴 채 둔다', () => {
    expect(resolveActions(inputs({ lastSentType: 'END', isRefetching: true }))).toEqual({
      canStop: false,
      canResume: false,
      canEnd: false,
    });
  });
});
