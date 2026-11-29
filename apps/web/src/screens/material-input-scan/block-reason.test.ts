import { describe, expect, it } from 'vitest';

import type { PopGateVerdict } from '../../patterns/pop-process-gate';
import { isInputScanOff } from './block-reason';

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
