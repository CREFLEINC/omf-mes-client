import { setLocale } from '@omf-mes/i18n';
import { afterEach, describe, expect, it } from 'vitest';

import { type OutboundItemSettingRow, toOutboundItem } from './outbound-items';

describe('송신 항목 — 서버 설정 한 줄', () => {
  it('짝 · 대기 · 실패 건수를 서버 값 그대로 옮긴다(서버 #849)', () => {
    expect(
      toOutboundItem({
        outboundItemCode: 'GOODS_RECEIPT',
        outboundItemName: '입고 (G/R)',
        enabled: false,
        locked: false,
        interfaceCode: 'IF-GR-SEND',
        pendingMessageCount: 3,
        failedMessageCount: 1,
      }),
    ).toEqual({
      outboundItemCode: 'GOODS_RECEIPT',
      outboundItemName: '입고 (G/R)',
      enabled: false,
      locked: false,
      interfaceCode: 'IF-GR-SEND',
      pendingCount: 3,
      failedCount: 1,
      sendTimingNote: null,
    });
  });

  it('송신이 없는 항목(반품)은 짝이 없고, 실패 건수를 주지 않는 옛 서버는 0 으로 둔다', () => {
    const item = toOutboundItem({
      outboundItemCode: 'RETURN',
      outboundItemName: '반품',
      enabled: true,
      locked: false,
      pendingMessageCount: 0,
    });

    expect(item.interfaceCode).toBeNull();
    expect(item.failedCount).toBe(0);
  });
});

describe('송신 항목 이름·설명 — 화면 언어(omf-all-around#501)', () => {
  afterEach(() => setLocale('ko'));
  const setting: OutboundItemSettingRow = {
    outboundItemCode: 'GOODS_RECEIPT',
    outboundItemName: '입고 (G/R)',
    enabled: true,
    locked: false,
    pendingMessageCount: 0,
    sendTimingNote: '입고 LOT 최종 확정 때 한 번 보낸다',
  };

  it('한국어 화면은 서버 이름·설명 그대로다', () => {
    expect(toOutboundItem(setting)).toMatchObject({
      outboundItemName: '입고 (G/R)',
      sendTimingNote: '입고 LOT 최종 확정 때 한 번 보낸다',
    });
  });

  it('베트남어 화면은 코드로 번역하고, 모르는 코드면 서버 값을 쓴다', () => {
    setLocale('vi');
    expect(toOutboundItem(setting)).toMatchObject({
      outboundItemName: 'Nhập kho (G/R)',
      sendTimingNote: 'Gửi một lần khi chốt cuối LOT nhận hàng.',
    });
    expect(
      toOutboundItem({ ...setting, outboundItemCode: 'NEW' as 'RETURN' }).outboundItemName,
    ).toBe('입고 (G/R)');
  });
});
