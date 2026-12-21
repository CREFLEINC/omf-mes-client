import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import {
  describeCancelBlockReason,
  KNOWN_BLOCK_REASON_CODES,
  readCancelAvailability,
} from './cancel-availability';

const t = messages.documentProgress;

describe('KNOWN_BLOCK_REASON_CODES', () => {
  it('계약이 열거한 일곱 값이다', () => {
    expect(KNOWN_BLOCK_REASON_CODES).toEqual([
      'SUCCESSOR_EXISTS',
      'ALREADY_CANCELLED',
      'CANCEL_IN_PROGRESS',
      'STATE_LOCKED',
      'TYPE_NOT_CANCELABLE',
      'INBOUND_LOT_FINALIZED',
      'USE_INBOUND_REOPEN',
    ]);
  });
});

describe('readCancelAvailability', () => {
  it('취소할 수 있으면 사유를 보지 않는다', () => {
    expect(
      readCancelAvailability({ cancellable: true, cancelBlockedReasonCode: 'SUCCESSOR_EXISTS' }),
    ).toEqual({ kind: 'available' });
  });

  it('계약이 열거한 코드는 아는 코드로 판정한다', () => {
    expect(
      readCancelAvailability({ cancellable: false, cancelBlockedReasonCode: 'CANCEL_IN_PROGRESS' }),
    ).toEqual({ kind: 'blocked', reasonCode: 'CANCEL_IN_PROGRESS', known: true });
  });

  it('열거에 없는 코드는 모르는 코드로 판정한다', () => {
    expect(
      readCancelAvailability({ cancellable: false, cancelBlockedReasonCode: 'SYN_UNKNOWN' }),
    ).toEqual({ kind: 'blocked', reasonCode: 'SYN_UNKNOWN', known: false });
  });

  it('사유 코드가 없어도 막힌 것은 막힌 것이다', () => {
    expect(readCancelAvailability({ cancellable: false, cancelBlockedReasonCode: null })).toEqual({
      kind: 'blocked',
      reasonCode: '',
      known: false,
    });
  });
});

describe('describeCancelBlockReason', () => {
  it('취소할 수 있으면 사유 문면이 없다', () => {
    expect(describeCancelBlockReason({ kind: 'available' })).toBe('');
  });

  it('아는 코드는 모두 우리말 문면을 낸다', () => {
    const texts = KNOWN_BLOCK_REASON_CODES.map((code) =>
      describeCancelBlockReason({ kind: 'blocked', reasonCode: code, known: true }),
    );

    expect(texts).toEqual([
      t.blockReasons.SUCCESSOR_EXISTS,
      t.blockReasons.ALREADY_CANCELLED,
      t.blockReasons.CANCEL_IN_PROGRESS,
      t.blockReasons.STATE_LOCKED,
      t.blockReasons.TYPE_NOT_CANCELABLE,
      t.blockReasons.INBOUND_LOT_FINALIZED,
      t.blockReasons.USE_INBOUND_REOPEN,
    ]);
    expect(new Set(texts).size).toBe(7);
  });

  it('모르는 코드는 코드 문자열을 그대로 낸다', () => {
    expect(
      describeCancelBlockReason({ kind: 'blocked', reasonCode: 'SYN_UNKNOWN', known: false }),
    ).toBe('SYN_UNKNOWN');
  });

  it('사유 코드가 없으면 받지 못했다고 적는다', () => {
    expect(describeCancelBlockReason({ kind: 'blocked', reasonCode: '', known: false })).toBe(
      t.values.noBlockReason,
    );
  });
});
