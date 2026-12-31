import { encodeQr } from '@omf-mes/ui';
import { describe, expect, it } from 'vitest';

import { buildCartLabelBytes, layoutCartSheet, type CartSheetFields } from './cart-sheet';
import {
  LabelOverflowError,
  PAPER_100X100,
  PAPER_100X50,
  PAPER_50X30,
  lineHeight,
  safeAreaOf,
} from './sheet';

const NORMAL: CartSheetFields = {
  itemCode: '0090060501',
  itemName: 'BUSH:OD:FD:SM',
  qty: 18,
  uomCode: 'EA',
  cartNo: 1,
  warehouseCode: 'S530',
  pickingOrderNo: 'PK-20261231-0001',
  lotCount: 2,
  qrContent: 'OMF-CART|1001|PK-20261231-0001|1',
};

const LONG: CartSheetFields = {
  ...NORMAL,
  itemCode: 'SYN040101-00022S-LONG',
  itemName: 'ASSY_2.2" CASE REAR METRO M2 COVER WINDOW BLACK '.repeat(2).trim(),
  qty: 1234567.125,
  cartNo: 120,
  lotCount: 120,
  qrContent: 'OMF-CART|12345678|PK-20261231-0001|120',
};

const LINES = ['INJECTION LINE 1', 'ASSEMBLY LINE 12', 'INJECTION LINE 3'];

describe('대차 라벨', () => {
  it.each([
    ['50x30 보통 값', PAPER_50X30, NORMAL],
    ['50x30 긴 값', PAPER_50X30, LONG],
    ['50x30 긴 값과 생산라인', PAPER_50X30, { ...LONG, lineNames: LINES }],
    ['100x50 보통 값', PAPER_100X50, NORMAL],
    ['100x50 긴 값과 생산라인', PAPER_100X50, { ...LONG, lineNames: LINES }],
    ['100x100 보통 값', PAPER_100X100, NORMAL],
    ['100x100 긴 값과 생산라인', PAPER_100X100, { ...LONG, lineNames: LINES }],
  ])('%s: 글자와 QR 이 인쇄 영역 안에서 겹치지 않는다', (_name, paper, fields) => {
    const sheet = layoutCartSheet(fields, paper);
    const area = safeAreaOf(paper);
    const quiet = 4 * sheet.qr.cell;
    const texts = sheet.texts.map((text) => ({
      name: text.field,
      left: text.x,
      right: text.x + text.width,
      top: text.y,
      bottom: text.y + lineHeight(text.point),
    }));
    const qr = {
      name: 'qr',
      left: sheet.qr.x - quiet,
      right: sheet.qr.x + sheet.qr.side + quiet,
      top: sheet.qr.y - quiet,
      bottom: sheet.qr.y + sheet.qr.side + quiet,
    };

    expect(sheet.overflow).toEqual([]);
    expect(qr.right).toBeLessThanOrEqual(area.width);
    expect(qr.bottom).toBeLessThanOrEqual(area.height);
    for (const [index, one] of texts.entries()) {
      expect(one.left, one.name).toBeGreaterThanOrEqual(area.left);
      expect(one.right, one.name).toBeLessThanOrEqual(area.right);
      expect(one.top, one.name).toBeGreaterThanOrEqual(area.top);
      expect(one.bottom, one.name).toBeLessThanOrEqual(area.bottom);
      for (const other of [...texts.slice(index + 1), qr])
        expect(
          one.right <= other.left ||
            other.right <= one.left ||
            one.bottom <= other.top ||
            other.bottom <= one.top,
          `${one.name} / ${other.name}`,
        ).toBe(true);
    }
  });

  it('QR 칸 수가 실제 QR 과 같고 한 칸이 0.5mm 이상이다', () => {
    for (const paper of [PAPER_50X30, PAPER_100X50]) {
      const { qr } = layoutCartSheet(LONG, paper);

      expect(qr.cell).toBeGreaterThanOrEqual(4);
      expect(qr.side).toBe(encodeQr(LONG.qrContent).size * qr.cell);
    }
  });

  it.each([
    ['50x30', PAPER_50X30],
    ['100x50', PAPER_100X50],
    ['100x100', PAPER_100X100],
  ])('%s: 창고코드 뒤에 생산라인 이름을 찍고 넘치는 라인은 개수로 줄인다', (_name, paper) => {
    const textOf = (lineNames: string[]) =>
      layoutCartSheet({ ...NORMAL, lineNames }, paper)
        .texts.filter(({ field }) => field === 'destination')
        .map(({ content }) => content)
        .join(' ');

    expect(textOf([])).toBe('S530');
    expect(textOf(['LINE 1'])).toBe('S530 LINE 1');
    expect(textOf([...LINES, ...LINES])).toMatch(/^S530 INJECTION LINE 1.* \+\d$/u);
    expect(textOf(['RU-514 / RU-515 / ZU-609 / F800'])).toBe(
      'S530 RU-514 / RU-515 / ZU-609 / F800',
    );
  });

  it.each([
    ['50x30', PAPER_50X30],
    ['100x50', PAPER_100X50],
  ])('%s: 대차 번호는 QR 바로 위에 오른쪽을 맞춰 품목코드보다 크게 찍는다', (_name, paper) => {
    const { qr, texts } = layoutCartSheet(NORMAL, paper);
    const cart = texts.find(({ field }) => field === 'cart');
    const code = texts.find(({ field }) => field === 'itemCode');

    expect(cart?.content).toBe('CART 1');
    expect(cart?.point).toBeGreaterThan(code?.point ?? 0);
    expect(cart?.y).toBeLessThan(qr.y);
    expect((cart?.x ?? 0) + (cart?.width ?? 0)).toBe(qr.x + qr.side);
  });

  it('QR 이 들어가지 않으면 인쇄하지 않는다', () => {
    expect(() => buildCartLabelBytes({ ...NORMAL, qrContent: 'X'.repeat(100) })).toThrow(
      LabelOverflowError,
    );
  });
});
