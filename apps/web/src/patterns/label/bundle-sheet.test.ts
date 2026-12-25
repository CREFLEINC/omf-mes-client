import { encodeQr } from '@omf-mes/ui';
import { describe, expect, it } from 'vitest';

import {
  BUNDLE_TITLE,
  LINE_CAPTION,
  buildBundleLabelBytes,
  layoutBundleSheet,
  type BundleSheetFields,
} from './bundle-sheet';
import {
  LabelOverflowError,
  PAPER_100X100,
  PAPER_100X50,
  PAPER_50X30,
  lineHeight,
  safeAreaOf,
} from './sheet';

const NORMAL: BundleSheetFields = {
  itemCode: 'SYN0303-00001',
  qty: 32,
  uomCode: 'EA',
  lotCount: 8,
  goodsIssueNo: 'GI-20261223-0001',
  issuedOn: '2026-12-23',
  issueSeq: 1,
  qrContent: 'OMF-GIB|7601|GI-20261223-0001|1',
};

const LONG: BundleSheetFields = {
  ...NORMAL,
  itemCode: 'SYN040101-00022S-LONG',
  qty: 1234567.125,
  lotCount: 120,
  issueSeq: 13,
  qrContent: 'OMF-GIB|123456789|GI-20261223-0001|120',
};

const LINES = ['WC910', 'LINE-12AB', 'INJ-03'];

const WITH_LINE: BundleSheetFields = { ...NORMAL, lineCodes: ['WC910'] };

const latin1 = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');

describe('묶음 라벨', () => {
  it.each([
    ['50x30 보통 값', PAPER_50X30, NORMAL],
    ['50x30 긴 값', PAPER_50X30, LONG],
    ['100x50 보통 값', PAPER_100X50, NORMAL],
    ['100x50 긴 값', PAPER_100X50, LONG],
    ['100x100 보통 값', PAPER_100X100, NORMAL],
    ['100x100 긴 값', PAPER_100X100, LONG],
    ['50x30 생산라인', PAPER_50X30, WITH_LINE],
    ['50x30 긴 값과 생산라인 세 곳', PAPER_50X30, { ...LONG, lineCodes: LINES }],
    ['100x50 생산라인', PAPER_100X50, WITH_LINE],
    ['100x50 긴 값과 생산라인 세 곳', PAPER_100X50, { ...LONG, lineCodes: LINES }],
    ['100x100 생산라인', PAPER_100X100, WITH_LINE],
  ])('%s: 글자와 QR 이 인쇄 영역 안에서 겹치지 않는다', (_name, paper, fields) => {
    const sheet = layoutBundleSheet(fields, paper);
    const area = safeAreaOf(paper);
    const quiet = 4 * sheet.qr.cell;
    const boxes = [
      ...sheet.texts.map((text) => ({
        name: text.field,
        left: text.x,
        right: text.x + text.width,
        top: text.y,
        bottom: text.y + lineHeight(text.point),
      })),
      {
        name: 'qr',
        left: sheet.qr.x - quiet,
        right: sheet.qr.x + sheet.qr.side + quiet,
        top: sheet.qr.y - quiet,
        bottom: sheet.qr.y + sheet.qr.side + quiet,
      },
    ];

    expect(sheet.overflow).toEqual([]);
    for (const [index, one] of boxes.entries()) {
      expect(one.left, one.name).toBeGreaterThanOrEqual(area.left);
      expect(one.right, one.name).toBeLessThanOrEqual(area.right);
      expect(one.top, one.name).toBeGreaterThanOrEqual(area.top);
      expect(one.bottom, one.name).toBeLessThanOrEqual(area.bottom);
      for (const other of boxes.slice(index + 1))
        expect(
          one.right <= other.left ||
            other.right <= one.left ||
            one.bottom <= other.top ||
            other.bottom <= one.top,
          `${one.name} / ${other.name}`,
        ).toBe(true);
    }
  });

  it('50x30 에서도 QR 한 칸이 0.5mm 이고 실제 QR 칸 수와 자리가 같다', () => {
    const { qr } = layoutBundleSheet(LONG);

    expect(qr.cell).toBe(4);
    expect(qr.side).toBe(encodeQr(LONG.qrContent).size * qr.cell);
  });

  it('수량을 가장 크게 찍고 필요한 값을 모두 담는다', () => {
    const sheet = layoutBundleSheet(NORMAL);
    const qty = sheet.texts.find((text) => text.field === 'qty');

    expect(qty?.point).toBe(Math.max(...sheet.texts.map((text) => text.point)));
    expect(qty?.point).toBeGreaterThanOrEqual(24);

    const commands = latin1(buildBundleLabelBytes(NORMAL));

    for (const content of [
      BUNDLE_TITLE,
      '32',
      'EA',
      NORMAL.itemCode,
      NORMAL.goodsIssueNo,
      '2026-12-23 #1',
      '8 LOT',
    ])
      expect(commands).toContain(`"${content}"`);
    expect(commands).toMatch(/QRCODE .*"OMF-GIB\|7601\|GI-20261223-0001\|1"/u);
  });

  it('자재를 쓸 생산라인이 있으면 품목코드와 수량 사이에 LINE 이름표와 함께 찍는다', () => {
    const sheet = layoutBundleSheet(WITH_LINE);
    const yOf = (field: string) => sheet.texts.find((text) => text.field === field)?.y ?? 0;

    expect(yOf('productionLine')).toBeGreaterThan(yOf('itemCode'));
    expect(yOf('qty')).toBeGreaterThan(yOf('productionLine'));

    const commands = latin1(buildBundleLabelBytes(WITH_LINE));

    expect(commands).toContain(`"${LINE_CAPTION}"`);
    expect(commands).toContain('"WC910"');
  });

  it('50x30 에서 생산라인이 여러 곳이면 첫 코드와 남은 수를 찍는다', () => {
    const sheet = layoutBundleSheet({ ...NORMAL, lineCodes: LINES });

    expect(sheet.texts.find((text) => text.field === 'productionLine')?.content).toBe('WC910 +2');
  });

  it('생산라인이 없으면 지금 양식과 같은 명령을 낸다', () => {
    expect(buildBundleLabelBytes({ ...NORMAL, lineCodes: [] })).toEqual(
      buildBundleLabelBytes(NORMAL),
    );
    expect(layoutBundleSheet(NORMAL).texts.some((text) => text.field === 'productionLine')).toBe(
      false,
    );
  });

  it('생산라인 줄 때문에 수량이 안 들면 생산라인을 빼고 찍는다', () => {
    const paper = { widthMm: 50, heightMm: 24 };
    const sheet = layoutBundleSheet(WITH_LINE, paper);

    expect(sheet.texts).toEqual(layoutBundleSheet(NORMAL, paper).texts);
    expect(sheet.texts.some((text) => text.field === 'qty')).toBe(true);
  });

  it('QR 이 들어가지 않으면 인쇄하지 않는다', () => {
    const fields = { ...NORMAL, qrContent: 'X'.repeat(80) };

    expect(() => buildBundleLabelBytes(fields)).toThrow(LabelOverflowError);
  });
});
