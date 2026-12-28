import { describe, expect, it, vi } from 'vitest';

import { createBitmap } from './bitmap';
import {
  ISSUE_TITLE,
  REMAINING_TITLE,
  buildIssueLabelBytes,
  buildRemainingLabelBytes,
  isSmallLabelPaper,
  layoutIssueSheet,
  layoutRemainingSheet,
  type IssueSheetFields,
  type RemainingSheetFields,
} from './split-sheet';
import {
  LabelOverflowError,
  PAPER_100X100,
  PAPER_100X50,
  PAPER_50X30,
  lineHeight,
  safeAreaOf,
} from './sheet';

const NORMAL: RemainingSheetFields = {
  itemCode: 'SYN0303-00001',
  lotNo: 'SYN0303-00001|1000|261215|100330|0001',
  qty: 625,
  uomCode: 'KG',
  issuedAt: '12-17 14:32',
  issueSeq: 2,
};

const LONG: RemainingSheetFields = {
  itemCode: 'SYN0509-00054',
  lotNo: 'SYN0509-00054|12500|261215|100330|0012-S1',
  qty: 8750,
  uomCode: 'EA',
  issuedAt: '12-17 14:32',
  issueSeq: 13,
};

const FRACTION: RemainingSheetFields = { ...NORMAL, qty: 612.375, issueSeq: 3 };

const AT_SHELF: RemainingSheetFields = { ...LONG, locationCode: 'WH32-A-01-04-03' };

const latin1 = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');

const pointOf = (fields: RemainingSheetFields, field: string): number =>
  layoutRemainingSheet(fields).texts.find((text) => text.field === field)?.point ?? 0;

describe('잔량 라벨 50×30 판', () => {
  it('선반 위치가 있으면 위치를 찍고, 없으면 찍지 않는다', () => {
    expect(
      layoutRemainingSheet(AT_SHELF).texts.find((text) => text.field === 'location')?.content,
    ).toBe('WH32-A-01-04-03');
    expect(layoutRemainingSheet(NORMAL).texts.some((text) => text.field === 'location')).toBe(
      false,
    );
  });

  it('별칭이 있으면 위치코드 대신 별칭을 찍고, 별칭이 한 줄에 안 들면 위치코드를 찍는다', () => {
    const locationOf = (locationAliasName: string | null): string | undefined => {
      const sheet = layoutRemainingSheet({ ...AT_SHELF, locationAliasName });

      expect(sheet.overflow).toEqual([]);

      return sheet.texts.find((text) => text.field === 'location')?.content;
    };

    expect(locationOf('A1.1')).toBe('A1.1');
    expect(locationOf('SUBSIDIARY-A1-RACK-04-03')).toBe('SUBSIDIARY-A1-RACK-04-03');
    expect(locationOf(' ')).toBe('WH32-A-01-04-03');
    expect(locationOf(null)).toBe('WH32-A-01-04-03');
    expect(locationOf('A'.repeat(80))).toBe('WH32-A-01-04-03');
  });

  it('한글 별칭은 그림으로 찍는다', () => {
    const rasterize = vi.fn((content: string, fontPx: number) =>
      createBitmap(Array.from(content).length * fontPx, fontPx),
    );
    const commands = latin1(
      buildRemainingLabelBytes(
        { ...AT_SHELF, locationAliasName: 'A 구역' },
        PAPER_50X30,
        rasterize,
      ),
    );

    expect(rasterize).toHaveBeenCalledWith('A 구역', expect.any(Number));
    expect(commands).toContain('BITMAP');
    expect(commands).not.toContain('WH32-A-01-04-03');
  });

  it.each([
    ['보통 값', NORMAL],
    ['40자 LOT 번호', LONG],
    ['소수 수량', FRACTION],
    ['선반 위치', AT_SHELF],
    ['별칭', { ...AT_SHELF, locationAliasName: 'A1.1' }],
  ])('%s 은 인쇄 영역 안에 겹치지 않고 든다', (_name, fields) => {
    const sheet = layoutRemainingSheet(fields);
    const area = safeAreaOf(PAPER_50X30);

    expect(sheet.overflow).toEqual([]);
    for (const text of sheet.texts) {
      expect(text.x).toBeGreaterThanOrEqual(area.left);
      expect(text.x + text.width).toBeLessThanOrEqual(area.right);
      expect(text.y).toBeGreaterThanOrEqual(area.top);
      expect(text.y + lineHeight(text.point)).toBeLessThanOrEqual(area.bottom);
    }

    const boxes = sheet.texts.map((text) => ({
      field: text.field,
      left: text.x,
      right: text.x + text.width,
      top: text.y,
      bottom: text.y + lineHeight(text.point),
    }));
    for (const [index, one] of boxes.entries())
      for (const other of boxes.slice(index + 1)) {
        const apart =
          one.right <= other.left ||
          other.right <= one.left ||
          one.bottom <= other.top ||
          other.bottom <= one.top;

        expect(apart, `${one.field} · ${other.field}`).toBe(true);
      }
  });

  it('수량을 가장 크게, LOT 번호를 가장 작게 찍고 QR 은 찍지 않는다', () => {
    const sheet = layoutRemainingSheet(NORMAL);
    const points = sheet.texts.map((text) => text.point);

    expect(pointOf(NORMAL, 'qty')).toBe(Math.max(...points));
    expect(pointOf(NORMAL, 'qty')).toBeGreaterThanOrEqual(27);
    expect(pointOf(NORMAL, 'lotNo')).toBe(Math.min(...points));
    expect(sheet.qr).toBeNull();

    const commands = latin1(buildRemainingLabelBytes(NORMAL));

    expect(commands).toContain('SIZE 50 mm,30 mm');
    expect(commands).toContain(`"${REMAINING_TITLE}"`);
    expect(commands).toContain('"625"');
    expect(commands).toContain('"KG"');
    expect(commands).toContain('"SYN0303-00001"');
    expect(commands).toContain('"12-17 14:32"');
    expect(commands).toContain('"#2"');
    expect(commands).toContain(`"${NORMAL.lotNo}"`);
    expect(commands).not.toContain('QRCODE');
  });

  it('자릿수가 많으면 수량 글자를 줄여 한 줄에 넣는다', () => {
    const wide = { ...NORMAL, qty: 1234567.125 };

    expect(layoutRemainingSheet(wide).overflow).toEqual([]);
    expect(pointOf(wide, 'qty')).toBeLessThan(pointOf(NORMAL, 'qty'));
  });

  it('단위나 발행 일시가 없으면 그 글자를 빼고 찍는다', () => {
    const sheet = layoutRemainingSheet({ ...NORMAL, uomCode: null, issuedAt: null });

    expect(sheet.overflow).toEqual([]);
    expect(sheet.texts.map((text) => text.field)).toEqual([
      'lotNo',
      'title',
      'issueSeq',
      'itemCode',
      'qty',
    ]);
  });

  it('LOT 번호가 한 줄에 안 들면 인쇄하지 않는다', () => {
    const fields = { ...NORMAL, lotNo: `${NORMAL.lotNo}-S1-S1-S1-S1-S1-S1` };

    expect(layoutRemainingSheet(fields).overflow).toEqual(['식별번호가 한 줄에 안 듦']);
    expect(() => buildRemainingLabelBytes(fields)).toThrow(LabelOverflowError);
  });

  it('가로 90mm 미만 라벨지에서만 작은 판을 쓴다', () => {
    expect(isSmallLabelPaper(PAPER_50X30)).toBe(true);
    expect(isSmallLabelPaper({ widthMm: 80, heightMm: 40 })).toBe(true);
    expect(isSmallLabelPaper(PAPER_100X50)).toBe(false);
    expect(isSmallLabelPaper(PAPER_100X100)).toBe(false);
    expect(isSmallLabelPaper(null)).toBe(false);
  });
});

const BAG: IssueSheetFields = {
  itemCode: 'SYN0303-00001',
  lotNo: 'SYN0303-00001|1000|261215|100330|0001-S12',
  qty: 25,
  uomCode: 'KG',
  issuedOn: '2026-12-17',
  issueSeq: 1,
};

describe('분할 LOT 라벨 50×30 판', () => {
  it('품목코드 · 수량 · 출고일 · 회차 · LOT 번호와 LOT 번호 QR 을 찍는다', () => {
    const sheet = layoutIssueSheet(BAG);

    expect(sheet.overflow).toEqual([]);
    expect(sheet.qr.content).toBe(BAG.lotNo);

    const commands = latin1(buildIssueLabelBytes(BAG));

    expect(commands).toContain('SIZE 50 mm,30 mm');
    expect(commands).toContain(`"${ISSUE_TITLE}"`);
    expect(commands).toContain('"SYN0303-00001"');
    expect(commands).toContain('"25 KG"');
    expect(commands).toContain('"2026-12-17"');
    expect(commands).toContain('"#1"');
    expect(commands).toContain(`QRCODE`);
    expect(commands).toContain(`"${BAG.lotNo}"`);
  });

  it('LOT 번호가 42자를 넘으면 QR 이 안 들어 인쇄하지 않는다', () => {
    const fits = { ...BAG, lotNo: 'SYN0303-00001|125000|261215|100330|0001-S1' };
    const long = { ...BAG, lotNo: 'SYN0303-00001|125000|261215|100330|0001-S12' };

    expect(fits.lotNo).toHaveLength(42);
    expect(layoutIssueSheet(fits).overflow).toEqual([]);
    expect(long.lotNo).toHaveLength(43);
    expect(() => buildIssueLabelBytes(long)).toThrow(LabelOverflowError);
  });
});

describe('나눈 봉지 라벨의 짧은 번호', () => {
  const fields = {
    itemCode: 'SYN0509-00016',
    lotNo: 'M00000320261216000105QZC4A8SQPKAJU-S1',
    qty: 300,
    uomCode: 'EA',
    issuedOn: '2026-12-16',
    issueSeq: 1,
  };

  it('품목코드와 함께 싣고 전체 번호와 QR 은 그대로 둔다', () => {
    const sheet = layoutIssueSheet(fields);
    const contentOf = (field: string) => sheet.texts.find((text) => text.field === field)?.content;

    expect(sheet.overflow).toEqual([]);
    expect(contentOf('shortLotNo')).toBe('1216-105-S1');
    expect(contentOf('lotNo')).toBe(fields.lotNo);
    expect(sheet.qr.content).toBe(fields.lotNo);
  });

  it('줄일 수 없는 LOT 번호는 짧은 번호를 싣지 않는다', () => {
    const sheet = layoutIssueSheet({ ...fields, lotNo: 'SYN0509-00016|1200|261217|1|0030-S1' });

    expect(sheet.texts.some((text) => text.field === 'shortLotNo')).toBe(false);
  });
});

describe('분할 LOT 라벨의 생산라인', () => {
  const fields: IssueSheetFields = {
    itemCode: 'SYN0509-00016',
    lotNo: 'M00000320261216000105QZC4A8SQPKAJU-S1',
    qty: 300,
    uomCode: 'EA',
    issuedOn: '2026-12-16',
    issueSeq: 1,
  };
  const textOf = (lineCodes: string[], field: string) =>
    layoutIssueSheet({ ...fields, lineCodes }).texts.find((text) => text.field === field);
  const rightOf = (text: { x: number; width: number } | undefined): number =>
    text === undefined ? Number.NaN : text.x + text.width;

  it('맨 아래 줄 왼쪽에 생산라인을 찍고 날짜는 월과 일만 회차 앞에 찍는다', () => {
    const line = textOf(['WC910'], 'productionLine');
    const date = textOf(['WC910'], 'date');
    const mark = textOf(['WC910'], 'issueSeq');

    expect(line?.content).toBe('WC910');
    expect(line?.x).toBe(textOf(['WC910'], 'itemCode')?.x);
    expect(date?.content).toBe('12-16');
    expect(rightOf(line)).toBeLessThan(date?.x ?? 0);
    expect(rightOf(date)).toBeLessThan(mark?.x ?? 0);

    const commands = latin1(buildIssueLabelBytes({ ...fields, lineCodes: ['WC910'] }));

    expect(commands).toContain('"WC910"');
    expect(commands).toContain('"12-16"');
    expect(commands).not.toContain('"2026-12-16"');
  });

  it('다른 글자와 선, QR 의 자리는 생산라인이 없을 때와 같다', () => {
    const plain = layoutIssueSheet(fields);
    const sheet = layoutIssueSheet({ ...fields, lineCodes: ['WC910'] });
    const others = (texts: typeof sheet.texts) =>
      texts.filter((text) => text.field !== 'productionLine' && text.field !== 'date');

    expect(sheet.overflow).toEqual([]);
    expect(others(sheet.texts)).toEqual(others(plain.texts));
    expect(sheet.bars).toEqual(plain.bars);
    expect(sheet.qr).toEqual(plain.qr);
  });

  it.each([
    ['한 곳', ['WC910'], 'WC910'],
    ['아홉 자 코드', ['LINE-12AB'], 'LINE-12AB'],
    ['두 곳', ['WC910', 'WC920'], 'WC910 +1'],
    ['세 곳', ['WC910', 'INJ-03', 'LINE-3'], 'WC910 +2'],
  ])('%s: 날짜와 한 줄에 겹치지 않고 든다', (_name, lineCodes, content) => {
    const sheet = layoutIssueSheet({ ...fields, lineCodes });
    const area = safeAreaOf(PAPER_50X30);
    const boxes = sheet.texts.map((text) => ({
      field: text.field,
      left: text.x,
      right: text.x + text.width,
      top: text.y,
      bottom: text.y + lineHeight(text.point),
    }));

    expect(sheet.overflow).toEqual([]);
    expect(textOf(lineCodes, 'productionLine')?.content).toBe(content);
    expect(textOf(lineCodes, 'date')?.content).toBe('12-16');
    for (const [index, one] of boxes.entries()) {
      expect(one.left, one.field).toBeGreaterThanOrEqual(area.left);
      expect(one.right, one.field).toBeLessThanOrEqual(area.right);
      for (const other of boxes.slice(index + 1))
        expect(
          one.right <= other.left ||
            other.right <= one.left ||
            one.bottom <= other.top ||
            other.bottom <= one.top,
          `${one.field} / ${other.field}`,
        ).toBe(true);
    }
  });

  it('날짜 옆에 안 드는 긴 코드는 날짜를 빼고 찍고, 그래도 안 들면 생산라인을 찍지 않는다', () => {
    expect(textOf(['LINE-ASSY-12'], 'productionLine')?.content).toBe('LINE-ASSY-12');
    expect(textOf(['LINE-ASSY-12'], 'date')).toBeUndefined();
    expect(layoutIssueSheet({ ...fields, lineCodes: ['LINE-ASSY-12'] }).overflow).toEqual([]);

    expect(textOf(['X'.repeat(20)], 'productionLine')).toBeUndefined();
    expect(textOf(['X'.repeat(20)], 'date')?.content).toBe('2026-12-16');
  });

  it('생산라인이 없으면 지금 양식과 같은 명령을 낸다', () => {
    expect(buildIssueLabelBytes({ ...fields, lineCodes: [] })).toEqual(
      buildIssueLabelBytes(fields),
    );
    expect(textOf([], 'date')?.content).toBe('2026-12-16');
  });
});
