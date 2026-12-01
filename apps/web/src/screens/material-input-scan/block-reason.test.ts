import { describe, expect, it } from 'vitest';

import type { PopGateVerdict } from '../../patterns/pop-process-gate';
import { confirmBlockReason, inputScanModeOf, isInputScanOff } from './block-reason';

const gate = (verdict: PopGateVerdict) => ({ verdict, processName: null, retry: () => undefined });

/* 피처 017 FR-028 — 투입 스캔을 쓰지 않는 공정은 단말 게이팅과 다른 축이다. */
describe('isInputScanOff', () => {
  it('US6-4 단말이 열렸고 W/O 공정 줄이 투입 스캔을 쓰지 않으면 참', () => {
    expect(isInputScanOff(gate('allowed'), { materialInputManaged: false })).toBe(true);
    expect(isInputScanOff(gate('allowed'), { materialInputManaged: true })).toBe(false);
  });

  it('US6-4 단말 막힘이 먼저다 — 단말이 열리지 않았으면 거짓', () => {
    for (const verdict of ['denied', 'unavailable', 'unidentified', 'checking'] as const)
      expect(isInputScanOff(gate(verdict), { materialInputManaged: false })).toBe(false);
  });

  it('칸이 없는 옛 응답이나 W/O 를 아직 모르면 스캔을 쓰는 것으로 둔다', () => {
    expect(isInputScanOff(gate('allowed'), {})).toBe(false);
    expect(isInputScanOff(gate('allowed'), undefined)).toBe(false);
  });
});

/* 피처 018 FR-004·FR-015·K-2 — 끔 공정이라도 반제품 대조 대상 W/O 는 반제품 스캔 칸을 연다. */
describe('inputScanModeOf', () => {
  it('US4-2 끔 공정 + wipReconcile → wipOnly(스캔 칸 열림)', () => {
    expect(
      inputScanModeOf(gate('allowed'), { materialInputManaged: false, wipReconcile: true }),
    ).toBe('wipOnly');
  });

  it('K-2 끔 공정 + wipReconcile=false(배포 전 W/O)·칸 없음 → off(지금처럼 통째 막힘)', () => {
    expect(
      inputScanModeOf(gate('allowed'), { materialInputManaged: false, wipReconcile: false }),
    ).toBe('off');
    expect(inputScanModeOf(gate('allowed'), { materialInputManaged: false })).toBe('off');
  });

  it('켬 공정·단말 막힘은 on(회귀)', () => {
    expect(
      inputScanModeOf(gate('allowed'), { materialInputManaged: true, wipReconcile: true }),
    ).toBe('on');
    expect(
      inputScanModeOf(gate('denied'), { materialInputManaged: false, wipReconcile: true }),
    ).toBe('on');
  });
});

/* 피처 017 P-02-03 — 마감된 W/O 로 화면을 새로 열면 서버가 W/O 조회를 401 「이 W/O 는 마감됐습니다 …」로 거절한다. */
describe('confirmBlockReason — W/O 상태 거절', () => {
  it('O6 서버 문구를 그대로 보이고 「단말이나 작업지시의 공정을 확인하지 못했습니다」·매핑 안내를 붙이지 않는다', () => {
    const reason = '이 W/O 는 마감됐습니다 — W/O 목록을 새로 고쳐 확인하세요.';
    expect(
      confirmBlockReason({
        gate: gate('unidentified'),
        processFailureReason: reason,
        hasWorker: true,
        hasPending: false,
      }),
    ).toBe(reason);
  });

  it('O6 단말 범위 밖(매핑 탓일 수 있음)은 지금처럼 원인·매핑 안내 뒤에 서버 문구', () => {
    const text = confirmBlockReason({
      gate: gate('unidentified'),
      processFailureReason: '단말 인증 범위 밖입니다.',
      hasWorker: true,
      hasPending: false,
    });
    expect(text).not.toBe('단말 인증 범위 밖입니다.');
    expect(text).toContain('단말 인증 범위 밖입니다.');
  });
});
