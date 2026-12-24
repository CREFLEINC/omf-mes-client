// @vitest-environment jsdom

import { NETWORK_ERROR, normalizeApiError } from '@omf-mes/api-client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiRequestError } from './request';
import {
  clearTerminalRevocation,
  noteTerminalRevocation,
  staleEquipmentNoticeOf,
  useTerminalRevocation,
} from './pop-terminal-revoked';
import { currentTerminalToken, forgetTerminalToken, readTerminalToken } from './pop-terminal-token';
import { renderHook } from '@testing-library/react';

const STORED = 'stored.terminal.token';

const putBridge = (set = vi.fn(async (_value: string) => undefined)) => {
  (globalThis as { pop?: unknown }).pop = {
    deviceToken: { get: async () => STORED, set },
  };
  return set;
};

const requestWith = (token: string | null): Request =>
  new Request('http://pop.test/production/work-orders', {
    headers: token === null ? {} : { Authorization: `Bearer ${token}` },
  });

const unauthorized = (code: string, message: string): Response =>
  new Response(JSON.stringify({ errors: [{ scope: 'screen', code, message }] }), {
    status: 401,
    headers: { 'Content-Type': 'application/json' },
  });

const REISSUED = '2026-12-16 15:25에 토큰을 다시 받아 이 기기의 등록이 풀렸습니다(POP-ASM-001).';

afterEach(() => {
  delete (globalThis as { pop?: unknown }).pop;
  forgetTerminalToken();
  clearTerminalRevocation();
});

describe('단말 토큰이 끊긴 401 을 API 공통 자리에서 잡는다', () => {
  it('재발급으로 끊기면 서버 문구를 알리고 저장된 토큰을 버린다', async () => {
    const set = putBridge();
    await readTerminalToken();
    const revocation = renderHook(() => useTerminalRevocation());

    await noteTerminalRevocation(
      requestWith(STORED),
      unauthorized('TERMINAL_TOKEN_REISSUED', REISSUED),
    );

    expect(set).toHaveBeenCalledWith('');
    expect(currentTerminalToken()).toBeNull();
    revocation.rerender();
    expect(revocation.result.current).toEqual({
      code: 'TERMINAL_TOKEN_REISSUED',
      message: REISSUED,
    });
  });

  it('사용 중지된 단말도 같은 길로 알린다', async () => {
    putBridge();
    await readTerminalToken();
    const revocation = renderHook(() => useTerminalRevocation());

    await noteTerminalRevocation(
      requestWith(STORED),
      unauthorized('TERMINAL_INACTIVE', '사용 중지된 단말입니다(POP-ASM-001).'),
    );

    revocation.rerender();
    expect(revocation.result.current?.code).toBe('TERMINAL_INACTIVE');
  });

  it('등록 화면에서 새로 넣어 본 토큰이 거절되면 저장된 토큰은 그대로 둔다', async () => {
    const set = putBridge();
    await readTerminalToken();
    const revocation = renderHook(() => useTerminalRevocation());

    await noteTerminalRevocation(
      requestWith('entered.other.token'),
      unauthorized('TERMINAL_TOKEN_REISSUED', REISSUED),
    );

    expect(set).not.toHaveBeenCalled();
    expect(currentTerminalToken()).toBe(STORED);
    expect(revocation.result.current).toBeNull();
  });

  it('옛 설비 · 로그인 필요 401 은 공통 자리에서 잡지 않는다', async () => {
    const set = putBridge();
    await readTerminalToken();

    await noteTerminalRevocation(
      requestWith(STORED),
      unauthorized('TERMINAL_EQUIPMENT_STALE', '없는 설비(#24)로 조회했습니다.'),
    );
    await noteTerminalRevocation(
      requestWith(STORED),
      unauthorized('PERMISSION_DENIED', '로그인이 필요합니다'),
    );

    expect(set).not.toHaveBeenCalled();
    expect(currentTerminalToken()).toBe(STORED);
  });
});

describe('옛 설비로 물은 W/O 목록 실패를 가려낸다', () => {
  const fallback = '설비가 바뀌었습니다.';
  const errorOf = (code: string, message: string) =>
    new ApiRequestError(normalizeApiError(401, { errors: [{ scope: 'screen', code, message }] }), {
      httpStatus: 401,
    });

  it('서버 문구를 그대로 쓴다', () => {
    expect(
      staleEquipmentNoticeOf(
        errorOf('TERMINAL_EQUIPMENT_STALE', '없는 설비(#24)로 조회했습니다.'),
        fallback,
      ),
    ).toBe('없는 설비(#24)로 조회했습니다.');
  });

  it('서버 문구가 비면 대신 문구를 쓴다', () => {
    expect(staleEquipmentNoticeOf(errorOf('TERMINAL_EQUIPMENT_STALE', ' '), fallback)).toBe(
      fallback,
    );
  });

  it('다른 실패는 옛 설비로 보지 않는다', () => {
    expect(
      staleEquipmentNoticeOf(errorOf('PERMISSION_DENIED', '로그인이 필요합니다'), fallback),
    ).toBeNull();
    expect(staleEquipmentNoticeOf(new ApiRequestError(NETWORK_ERROR), fallback)).toBeNull();
    expect(staleEquipmentNoticeOf(null, fallback)).toBeNull();
  });
});
