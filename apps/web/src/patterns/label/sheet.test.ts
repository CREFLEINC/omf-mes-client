import { describe, expect, it } from 'vitest';

import { createBitmap, type LabelBitmap } from './bitmap';
import type { LotLabelRasterizer } from './lot-label-tspl';
import { layoutLocationSheet, type LocationSheetFields } from './location-sheet';
import {
  layoutMaterialSheet,
  materialSheetOverflow,
  type MaterialLotLabelFields,
} from './material-sheet';
import {
  layoutProductionSheet,
  lotSheetKindOf,
  type ProductionSheetFields,
} from './production-sheet';
import {
  PAPER_100X100,
  PAPER_100X50,
  PAPER_50X30,
  LabelOverflowError,
  assertSheetFits,
  fitCodeList,
  fitId,
  idTokens,
  sheetMeasure,
  lineHeight,
  measureAscii,
  safeAreaOf,
  sheetBytes,
  sheetCommands,
  type LabelSheet,
} from './sheet';

const NORMAL: MaterialLotLabelFields = {
  itemCode: 'SYN0000001',
  itemName: 'SYN BUSH D-CUT FLANGE (SYN 01)',
  lotNo: 'SYN0000001|16000|261123|100001|0001',
  qty: 16000,
  uomCode: 'EA',
  qtyKind: 'initial',
  issueSeq: 1,
  supplier: 'SYN SUPPLIER (100001)',
  supplierLotNo: 'SYN2611-0001',
  createdAt: '2026-11-23 09:12',
  packing: 'BAG 8 x 2,000',
};

const LONG: MaterialLotLabelFields = {
  itemCode: 'SYN001-00001S',
  itemName:
    'SYN DOUBLE SIDED TAPE HEAT RESISTANT 1040MM X 50M FOR REAR COVER ASSY SYN MODEL 0001 TYPE B',
  lotNo: 'SYN001-00001S|750000.125|261123|SUPPLIER10|0001-S1-S1-S1-S1',
  qty: 750000.125,
  uomCode: 'EA',
  qtyKind: 'initial',
  issueSeq: 12,
  supplier: 'SYN SUPPLIER BRANCH COMPANY LIMITED HANOI OFFICE (200001)',
  supplierLotNo: 'SYN-LOT-2026-11-23-A0001-B0002',
  createdAt: '2026-11-23 23:59',
  packing: 'ROLL 120 x 6,250.001',
};

const expectInside = (sheet: LabelSheet): void => {
  const area = safeAreaOf(sheet.paper);
  const quiet = 4 * sheet.qr.cell;
  const zone = {
    left: sheet.qr.x - quiet,
    right: sheet.qr.x + sheet.qr.side + quiet,
    top: sheet.qr.y - quiet,
    bottom: sheet.qr.y + sheet.qr.side + quiet,
  };

  for (const text of sheet.texts) {
    const bottom = text.y + lineHeight(text.point);

    expect(text.x, text.content).toBeGreaterThanOrEqual(area.left);
    expect(text.x + text.width, text.content).toBeLessThanOrEqual(area.right);
    expect(text.y, text.content).toBeGreaterThanOrEqual(area.top);
    expect(bottom, text.content).toBeLessThanOrEqual(area.bottom);
    const overlapsQr =
      text.x < zone.right &&
      text.x + text.width > zone.left &&
      text.y < zone.bottom &&
      bottom > zone.top;
    expect(overlapsQr, `${text.content} 이 QR 여유 칸에 닿음`).toBe(false);
  }
  const boxes = sheet.texts.map((text) => ({
    content: text.content,
    left: text.x,
    right: text.x + text.width,
    top: text.y,
    bottom: text.y + lineHeight(text.point),
  }));
  boxes.forEach((a, index) => {
    for (const b of boxes.slice(index + 1)) {
      const overlaps = a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      expect(overlaps, `${a.content} 와 ${b.content} 가 겹침`).toBe(false);
    }
    for (const bar of sheet.bars) {
      const crosses =
        a.left < bar.x + bar.width &&
        bar.x < a.right &&
        a.top < bar.y + bar.height &&
        bar.y < a.bottom;
      expect(crosses, `${a.content} 가 선에 닿음`).toBe(false);
    }
  });
  for (const bar of sheet.bars) {
    expect(bar.x).toBeGreaterThanOrEqual(area.left);
    expect(bar.x + bar.width).toBeLessThanOrEqual(area.right);
    expect(bar.y).toBeGreaterThanOrEqual(area.top);
    expect(bar.y + bar.height).toBeLessThanOrEqual(area.bottom);
    const crossesQr =
      bar.x < zone.right &&
      bar.x + bar.width > zone.left &&
      bar.y < zone.bottom &&
      bar.y + bar.height > zone.top;
    expect(crossesQr, '선이 QR 여유 칸을 지남').toBe(false);
  }
};

const joined = (sheet: LabelSheet, field: string): string =>
  sheet.texts
    .filter((text) => text.field === field)
    .map((text) => text.content)
    .join('');

describe('idTokens', () => {
  it('| 뒤에서 끊고 분할 꼬리 -S1 은 통째로 둔다', () => {
    expect(idTokens('SYN0000001|16000|261123|100001|0001-S1')).toEqual([
      'SYN0000001|',
      '16000|',
      '261123|',
      '100001|',
      '0001',
      '-S1',
    ]);
  });

  it('생산 LOT 번호는 공장 · 날짜 15자 뒤에서 끊는다', () => {
    expect(idTokens('M00000020261127000001SYNTHETIC0001', 'productionLot')).toEqual([
      'M00000020261127',
      '000001SYNTHETIC0001',
    ]);
  });
});

describe('fitId', () => {
  it('한 줄에 들면 줄이지도 바꾸지도 않는다', () => {
    expect(fitId('SYN0000001', 16, 400, measureAscii)).toEqual({
      point: 16,
      lines: ['SYN0000001'],
      fits: true,
    });
  });

  it('안 들면 하한까지 줄인 뒤 줄 길이를 고르게 바꾼다', () => {
    const fitted = fitId('SYN0000001|16000|261123|100001|0001-S1', 7, 150, measureAscii, {
      maxLines: 3,
    });

    expect(fitted.fits).toBe(true);
    expect(fitted.lines.join('')).toBe('SYN0000001|16000|261123|100001|0001-S1');
    expect(fitted.lines.at(-1)).not.toBe('-S1');
  });

  it('정한 줄 수를 넘으면 fits=false — 글자는 하나도 버리지 않는다', () => {
    const fitted = fitId('A'.repeat(80), 9, 100, measureAscii, { maxLines: 2 });

    expect(fitted.fits).toBe(false);
    expect(fitted.lines.join('')).toBe('A'.repeat(80));
  });
});

describe('fitCodeList', () => {
  it('다 들면 쉼표로 이어 한 줄에 싣는다', () => {
    expect(fitCodeList(['WC910', 'WC920'], 8, 200, measureAscii)).toEqual({
      point: 8,
      lines: ['WC910, WC920'],
      fits: true,
    });
  });

  it('안 들면 글자를 하한까지 줄이고, 그래도 안 들면 뒤 코드를 빼고 뺀 수를 적는다', () => {
    expect(fitCodeList(['WC910', 'WC920'], 8, 120, measureAscii, { shrinkTo: 7 })).toEqual({
      point: 7,
      lines: ['WC910, WC920'],
      fits: true,
    });
    expect(
      fitCodeList(['WC910', 'WC920', 'INJ-03'], 8, 100, measureAscii, { shrinkTo: 7 }),
    ).toEqual({ point: 8, lines: ['WC910 +2'], fits: true });
  });

  it('코드가 없거나 첫 코드도 안 들면 싣지 않는다', () => {
    expect(fitCodeList([], 8, 200, measureAscii)).toBeNull();
    expect(fitCodeList(['X'.repeat(20)], 8, 100, measureAscii, { shrinkTo: 7 })).toBeNull();
  });

  it('글자만 찍는 판에서는 영문 밖 코드를 빼고 뺀 수에 넣는다', () => {
    const options = { asciiOnly: true };

    expect(fitCodeList(['라인3', 'WC910'], 8, 200, measureAscii, options)?.lines).toEqual([
      'WC910 +1',
    ]);
    expect(fitCodeList(['라인3'], 8, 200, measureAscii, options)).toBeNull();
    expect(fitCodeList(['라인3', 'WC910'], 8, 400, measureAscii)?.lines).toEqual(['라인3, WC910']);
  });
});

describe('자재 LOT 라벨', () => {
  it.each([
    ['100 × 100 보통', PAPER_100X100, NORMAL],
    ['100 × 100 가장 긴 값', PAPER_100X100, LONG],
    ['100 × 50 보통', PAPER_100X50, NORMAL],
    ['100 × 50 가장 긴 값', PAPER_100X50, LONG],
  ])('%s — 여백 안, QR 여유 칸 밖, 넘침 없음', (_, paper, fields) => {
    const sheet = layoutMaterialSheet(fields, paper);

    expect(sheet.overflow).toEqual([]);
    expectInside(sheet);
    expect(joined(sheet, 'lotNo')).toBe(fields.lotNo);
    expect(joined(sheet, 'itemCode')).toBe(fields.itemCode);
    expect(sheet.qr.content).toBe(fields.lotNo);
  });

  it('보통 값은 값마다 한 줄이다', () => {
    for (const paper of [PAPER_100X100, PAPER_100X50]) {
      const sheet = layoutMaterialSheet(NORMAL, paper);

      for (const field of ['itemCode', 'itemName', 'lotNo', 'qty', 'supplier', 'createdAt'])
        expect(sheet.texts.filter((text) => text.field === field)).toHaveLength(1);
    }
  });

  it('남은 수량(qtyKind=current)은 INITIAL QTY 라 적지 않는다', () => {
    const sheet = layoutMaterialSheet(
      { ...NORMAL, qtyKind: 'current', packing: null },
      PAPER_100X50,
    );
    const captions = sheet.texts
      .filter((text) => text.field === 'caption')
      .map((text) => text.content);

    expect(captions).toContain('QTY');
    expect(captions).not.toContain('INITIAL QTY');
  });

  it('없는 값은 칸째 뺀다 — 자리 메움 글을 찍지 않는다', () => {
    const sheet = layoutMaterialSheet(
      { ...NORMAL, supplier: null, supplierLotNo: null, createdAt: null, packing: null },
      PAPER_100X100,
    );

    expect(
      sheet.texts.some((text) =>
        ['supplier', 'supplierLotNo', 'createdAt', 'packing'].includes(text.field),
      ),
    ).toBe(false);
    expectInside(sheet);
  });

  const SHORTENABLE: MaterialLotLabelFields = {
    ...NORMAL,
    lotNo: 'M00000320261216000105QZC4A8SQPKAJU-S1',
  };

  it('100 × 50 판은 LOT NO 칸에 짧은 번호를 회차와 같은 크기로 더하고 전체 번호와 QR 은 그대로 둔다', () => {
    const sheet = layoutMaterialSheet(SHORTENABLE, PAPER_100X50);
    const of = (field: string) => sheet.texts.filter((text) => text.field === field);

    expect(sheet.overflow).toEqual([]);
    expect(of('shortLotNo').map((text) => text.content)).toEqual(['1216-105-S1']);
    expect(of('shortLotNo')[0]?.point).toBe(of('issueSeq')[0]?.point);
    expect(
      of('lotNo')
        .map((text) => text.content)
        .join(''),
    ).toBe(SHORTENABLE.lotNo);
    expect(sheet.qr.content).toBe(SHORTENABLE.lotNo);
  });

  it.each([PAPER_100X100, PAPER_100X50])(
    '박스는 MATERIAL BOX 와 BOX NO 로, 소포장은 MATERIAL LOT 과 LOT NO 로 찍는다',
    (paper) => {
      const contentsOf = (lotNo: string) =>
        layoutMaterialSheet({ ...SHORTENABLE, lotNo }, paper).texts.map((text) => text.content);
      const box = contentsOf(SHORTENABLE.lotNo.replace(/-S1$/u, ''));
      const smallPack = contentsOf(SHORTENABLE.lotNo);

      expect(box).toEqual(expect.arrayContaining(['MATERIAL BOX', 'BOX NO']));
      expect(box).not.toContain('MATERIAL LOT');
      expect(box).not.toContain('LOT NO');
      expect(smallPack).toEqual(expect.arrayContaining(['MATERIAL LOT', 'LOT NO']));
      expect(smallPack).not.toContain('BOX NO');
    },
  );

  it('짧은 번호로 줄일 수 없는 LOT 번호는 전체 번호만 찍는다', () => {
    const sheet = layoutMaterialSheet(NORMAL, PAPER_100X50);

    expect(sheet.texts.some((text) => text.field === 'shortLotNo')).toBe(false);
  });

  it('짧은 번호 때문에 칸이 넘치면 빼고 찍어 인쇄를 막지 않는다', () => {
    const paper = { widthMm: 100, heightMm: 38 };
    const plain = layoutMaterialSheet(
      { ...SHORTENABLE, lotNo: SHORTENABLE.lotNo.replace('M', 'X') },
      paper,
    );
    const sheet = layoutMaterialSheet(SHORTENABLE, paper);

    expect(plain.overflow).toEqual([]);
    expect(sheet.overflow).toEqual([]);
    expect(sheet.texts.some((text) => text.field === 'shortLotNo')).toBe(false);
  });

  it('자재를 쓸 생산라인이 있으면 LINE 칸을 더하고, 없으면 양식이 그대로다', () => {
    for (const paper of [PAPER_100X100, PAPER_100X50]) {
      const sheet = layoutMaterialSheet({ ...NORMAL, lineCodes: ['WC910', 'LINE-12AB'] }, paper);

      expect(sheet.overflow).toEqual([]);
      expectInside(sheet);
      expect(joined(sheet, 'productionLine')).toBe('WC910, LINE-12AB');
      expect(sheet.texts.some((text) => text.field === 'caption' && text.content === 'LINE')).toBe(
        true,
      );
      expect(layoutMaterialSheet({ ...NORMAL, lineCodes: [] }, paper).texts).toEqual(
        layoutMaterialSheet(NORMAL, paper).texts,
      );
    }
  });

  it('한글을 그릴 수 없으면 영문 밖 생산라인 코드는 찍지 않는다', () => {
    const fields = { ...NORMAL, lineCodes: ['라인3'] };

    expect(joined(layoutMaterialSheet(fields, PAPER_100X50), 'productionLine')).toBe('');
    expect(
      joined(layoutMaterialSheet(fields, PAPER_100X50, { bilingual: true }), 'productionLine'),
    ).toBe('라인3');
  });

  it('생산라인 칸 때문에 넘치면 빼고 찍어 인쇄를 막지 않는다', () => {
    const paper = { widthMm: 100, heightMm: 38 };
    const plain = layoutMaterialSheet(NORMAL, paper);
    const sheet = layoutMaterialSheet({ ...NORMAL, lineCodes: ['WC910'] }, paper);

    expect(plain.overflow).toEqual([]);
    expect(sheet.overflow).toEqual([]);
    expect(sheet.texts).toEqual(plain.texts);
  });

  it('베트남어 이름표는 그림을 그릴 수 있을 때만(bilingual)', () => {
    const plain = layoutMaterialSheet(NORMAL, PAPER_100X100);
    const both = layoutMaterialSheet(NORMAL, PAPER_100X100, { bilingual: true });

    expect(plain.texts.every((text) => !/[^\x20-\x7e]/u.test(text.content))).toBe(true);
    expect(both.texts.some((text) => text.content === 'ITEM CODE / Mã hàng')).toBe(true);
  });

  it('세로 90 mm 이상이면 A 판(제목 가운데), 아니면 B 판(이름표 열)', () => {
    const a = layoutMaterialSheet(NORMAL, PAPER_100X100);
    const b = layoutMaterialSheet(NORMAL, PAPER_100X50);

    expect(a.texts.find((text) => text.field === 'caption')?.content).toBe('ITEM CODE');
    expect(b.texts.find((text) => text.field === 'caption')?.content).toBe('ITEM');
  });
});

describe('생산 LOT 라벨 50 × 30', () => {
  const PRODUCTION: ProductionSheetFields = {
    itemCode: 'SYNF000001',
    itemName: null,
    lotNo: 'M00000020261127000001SYNTHETIC0001',
    qty: 28,
    uomCode: 'EA',
    issueSeq: 1,
    wip: null,
    producedOn: '2026-11-27',
  };

  it.each([
    ['보통', PRODUCTION],
    [
      '가장 긴 값',
      {
        ...PRODUCTION,
        itemCode: 'SYN000-00001-A01',
        qty: 750000.125,
        issueSeq: 12,
        wip: { operationSeq: 20 },
      },
    ],
  ])('%s — 여백 안, 식별번호는 맨 아래 한 줄', (_, fields) => {
    const sheet = layoutProductionSheet(fields);
    const lot = sheet.texts.filter((text) => text.field === 'lotNo');

    expect(sheet.overflow).toEqual([]);
    expectInside(sheet);
    expect(lot).toHaveLength(1);
    expect(lot[0]?.content).toBe(fields.lotNo);
    expect(Math.max(...sheet.texts.map((text) => text.y))).toBe(lot[0]?.y);
  });

  it('반제품은 WIP LOT OP20, W/O 는 싣지 않는다', () => {
    const sheet = layoutProductionSheet({ ...PRODUCTION, wip: { operationSeq: 20 } });

    expect(sheet.texts.some((text) => text.content === 'WIP LOT OP20')).toBe(true);
    expect(sheetCommands(sheet)).not.toContain('W/O');
  });

  it('수량을 모르면 수량 줄을 뺀다', () => {
    const sheet = layoutProductionSheet({ ...PRODUCTION, qty: null });

    expect(sheet.texts.some((text) => text.field === 'qty')).toBe(false);
  });
});

describe('생산 LOT 라벨 100 × 50', () => {
  const PRODUCTION: ProductionSheetFields = {
    itemCode: 'SYNF000001',
    itemName: 'SYN HOUSING COVER',
    lotNo: 'M00000020261127000001SYNTHETIC0001',
    qty: 28,
    uomCode: 'EA',
    issueSeq: 1,
    wip: null,
    producedOn: '2026-11-27',
  };
  const LONGEST: ProductionSheetFields = {
    ...PRODUCTION,
    itemCode: 'SYN000-00001-A01-LONGCODE',
    lotNo: 'M00000020261127000001SYNTHETIC0001-0001',
    qty: 750000.125,
    issueSeq: 128,
    wip: { operationSeq: 990 },
  };

  it.each([
    ['보통', PRODUCTION],
    ['가장 긴 값', LONGEST],
    ['수량 · 생산일 모름', { ...PRODUCTION, qty: null, producedOn: null }],
    ['품목명 없음', { ...PRODUCTION, itemName: null }],
    [
      '긴 품목명',
      { ...PRODUCTION, itemName: 'SYN HOUSING COVER ASSY FRONT LEFT WITH BRACKET AND GASKET' },
    ],
  ])('%s — 여백 안, QR 여유 칸 밖, 넘침 없음', (_, fields) => {
    const sheet = layoutProductionSheet(fields, PAPER_100X50);

    expect(sheet.overflow).toEqual([]);
    expectInside(sheet);
    expect(sheet.qr.content).toBe(fields.lotNo);
    expect(joined(sheet, 'lotNo')).toBe(fields.lotNo);
  });

  it('100 × 50 대지에 품목 · 수량 · 생산일 · LOT 번호를 이름표와 함께 싣는다', () => {
    const sheet = layoutProductionSheet(PRODUCTION, PAPER_100X50);
    const contents = sheet.texts.map((text) => text.content);

    expect(sheetCommands(sheet).split('\r\n')[0]).toBe('SIZE 100 mm,50 mm');
    expect(contents).toEqual(
      expect.arrayContaining([
        'PRODUCTION LOT',
        '#1',
        'ITEM',
        'SYNF000001',
        'NAME',
        'SYN HOUSING COVER',
        'QTY',
        '28 EA',
        'DATE',
        '2026-11-27',
        'LOT NO',
      ]),
    );
  });

  it('품목명이 없으면 NAME 줄을 뺀다', () => {
    const sheet = layoutProductionSheet({ ...PRODUCTION, itemName: null }, PAPER_100X50);

    expect(sheet.texts.some((text) => text.content === 'NAME')).toBe(false);
  });

  it('50 × 30 판에는 품목명을 싣지 않는다', () => {
    const sheet = layoutProductionSheet(PRODUCTION, PAPER_50X30);

    expect(sheet.texts.some((text) => text.field === 'itemName')).toBe(false);
  });

  it('50 × 30 보다 품목코드와 수량을 크게 찍는다', () => {
    const pointOf = (sheet: LabelSheet, field: string): number =>
      sheet.texts.find((text) => text.field === field)?.point ?? 0;
    const small = layoutProductionSheet(PRODUCTION, PAPER_50X30);
    const wide = layoutProductionSheet(PRODUCTION, PAPER_100X50);

    expect(pointOf(wide, 'itemCode')).toBeGreaterThan(pointOf(small, 'itemCode'));
    expect(pointOf(wide, 'qty')).toBeGreaterThan(pointOf(small, 'qty'));
  });

  it('반제품 제목은 QR 칸 위에 줄여서라도 한 줄로 든다', () => {
    const sheet = layoutProductionSheet(LONGEST, PAPER_100X50);

    expect(sheet.texts.some((text) => text.content === 'WIP LOT OP990')).toBe(true);
  });

  it('가로 90mm 이상 용지는 100 × 50 판, 그 밖은 50 × 30 판으로 그린다', () => {
    expect(lotSheetKindOf(PAPER_100X50)).toBe('B');
    expect(lotSheetKindOf(PAPER_100X100)).toBe('B');
    expect(lotSheetKindOf(PAPER_50X30)).toBe('S');
    expect(lotSheetKindOf({ widthMm: 80, heightMm: 40 })).toBe('S');
  });
});

describe('위치 라벨', () => {
  const LOCATION: LocationSheetFields = {
    warehouseCode: 'W001',
    locationCode: 'SYNA-Z12',
    aliasName: 'NG ZONE',
    issueSeq: 1,
  };

  it.each([
    ['50 × 30 보통', PAPER_50X30, LOCATION],
    [
      '50 × 30 긴 코드',
      PAPER_50X30,
      { ...LOCATION, locationCode: 'SYNA-Z01-R001-L01-C01', aliasName: 'NG-52-3-02' },
    ],
    [
      '50 × 30 별칭 없음',
      PAPER_50X30,
      { ...LOCATION, locationCode: 'SYNA-Z01-R001-L01-C01', aliasName: null },
    ],
    ['100 × 50 보통', PAPER_100X50, LOCATION],
    [
      '100 × 50 긴 코드',
      PAPER_100X50,
      { ...LOCATION, locationCode: 'SYNA-Z01-R001-L01-C01', aliasName: 'NG-52-3-02' },
    ],
    [
      '100 × 50 별칭 없음',
      PAPER_100X50,
      { ...LOCATION, locationCode: 'SYNA-Z01-R001-L01-C01', aliasName: null },
    ],
  ])('%s — 여백 안, QR 은 위치 코드만', (_, paper, fields) => {
    const sheet = layoutLocationSheet(fields, paper);

    expect(sheet.overflow).toEqual([]);
    expectInside(sheet);
    expect(sheet.qr.content).toBe(fields.locationCode);
  });

  it('별칭이 없으면 위치 코드를 한 번만 찍는다', () => {
    for (const paper of [PAPER_50X30, PAPER_100X50]) {
      const sheet = layoutLocationSheet({ ...LOCATION, aliasName: '  ' }, paper);

      expect(joined(sheet, 'locationCode')).toBe('SYNA-Z12');
    }
  });
});

describe('명령', () => {
  it('머리 → 글 → 선(BAR) → QR → PRINT 차례, 그림이 없으면 sheetBytes 와 바이트가 같다', () => {
    const sheet = layoutMaterialSheet(NORMAL, PAPER_100X50);
    const commands = sheetCommands(sheet);
    const lines = commands.split('\r\n');

    expect(lines[0]).toBe('SIZE 100 mm,50 mm');
    const lastText = lines.reduce(
      (last, line, index) => (line.startsWith('TEXT ') ? index : last),
      -1,
    );

    expect(lines.findIndex((line) => line.startsWith('BAR '))).toBeGreaterThan(lastText);
    expect(lines.at(-3)).toMatch(/^QRCODE .*"SYN0000001\|16000\|261123\|100001\|0001"$/u);
    expect(new TextDecoder().decode(sheetBytes(sheet))).toBe(commands);
  });
});

const fakeRaster: LotLabelRasterizer = (content, fontPx) => {
  const bitmap = createBitmap(Math.ceil(Array.from(content).length * fontPx * 0.5), fontPx);

  bitmap.dots.forEach((_, index) => {
    bitmap.dots[index] = (index + Math.floor(index / bitmap.width)) % 3 === 0;
  });

  return bitmap;
};

const latin1 = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');

const decodeBitmaps = (bytes: Uint8Array): { x: number; y: number; bitmap: LabelBitmap }[] => {
  const text = latin1(bytes);
  const found: { x: number; y: number; bitmap: LabelBitmap }[] = [];
  const pattern = /BITMAP (\d+),(\d+),(\d+),(\d+),0,/gu;

  for (let match = pattern.exec(text); match !== null; match = pattern.exec(text)) {
    const [x = 0, y = 0, rowBytes = 0, height = 0] = match.slice(1, 5).map(Number);
    const start = match.index + match[0].length;

    found.push({ x, y, bitmap: createBitmap(rowBytes * 8, height) });
    pattern.lastIndex = start + rowBytes * height;
  }

  return found;
};

describe('sheetBytes — ASCII 밖 줄만 그림으로', () => {
  const LOCAL: MaterialLotLabelFields = { ...NORMAL, itemName: 'Vòng đệm cao su (시험)' };

  it('그림을 못 그리면(없음) TEXT 판과 바이트까지 같다 — 한글은 결정 17 대로 ?', () => {
    const sheet = layoutMaterialSheet(LOCAL, PAPER_100X50);

    expect(Array.from(sheetBytes(sheet))).toEqual(
      Array.from(new TextEncoder().encode(sheetCommands(sheet))),
    );
  });

  it('품명 · 베트남어 이름표만 같은 자리의 BITMAP 으로 바뀌고, 선 · QR 은 글 뒤에 온다', () => {
    const sheet = layoutMaterialSheet(LOCAL, PAPER_100X100, {
      measure: sheetMeasure(fakeRaster),
      bilingual: true,
    });
    const bytes = sheetBytes(sheet, fakeRaster);
    const drawn = sheet.texts.filter((text) => /[^\x20-\x7e]/u.test(text.content));
    const decoded = decodeBitmaps(bytes);

    expect(decoded).toHaveLength(drawn.length);
    expect(drawn.some((text) => text.field === 'itemName')).toBe(true);
    drawn.forEach((text, index) => {
      expect(decoded[index]?.x).toBe(text.x);
      expect(decoded[index]?.y).toBe(text.y);
    });
    const text = latin1(bytes);
    expect(text.indexOf('BAR ')).toBeGreaterThan(text.lastIndexOf('BITMAP '));
    expect(text).toContain(
      `QRCODE ${String(sheet.qr.x)},${String(sheet.qr.y)},M,7,A,0,M2,"${LOCAL.lotNo}"`,
    );
  });

  it('판 위 여백(rise)만큼 올려 찍어 글자 윗변은 TEXT 줄과 같은 자리다 — 윗획이 깎이지 않게', () => {
    const rise = 4;
    const withRise: LotLabelRasterizer = (content, fontPx) => {
      const drawn = fakeRaster(content, fontPx);

      return drawn === null ? null : { ...drawn, rise };
    };
    const sheet = layoutMaterialSheet(LOCAL, PAPER_100X50, { measure: sheetMeasure(withRise) });
    const name = sheet.texts.find((text) => text.field === 'itemName');
    const [decoded] = decodeBitmaps(sheetBytes(sheet, withRise));

    expect(decoded?.y).toBe((name?.y ?? 0) - rise);
  });
});

describe('넘친 장 — 규격 라벨지에서만 막는다(임시 2026-12-08)', () => {
  const sheetOn = (widthMm: number, heightMm: number): LabelSheet => ({
    ...layoutMaterialSheet(NORMAL, PAPER_100X50),
    paper: { widthMm, heightMm },
    overflow: ['세로 32점 넘침'],
  });

  it('규격 라벨지(100 × 50)면 던진다', () => {
    expect(() => assertSheetFits(sheetOn(100, 50))).toThrow(LabelOverflowError);
  });

  it('80 × 40 은 넘쳐도 찍는다 — 실제로 자재 LOT 판이 세로로 넘친다', () => {
    const sheet = layoutMaterialSheet(NORMAL, { widthMm: 80, heightMm: 40 });

    expect(sheet.overflow).not.toEqual([]);
    expect(assertSheetFits(sheet)).toBe(sheet);
    expect(() => assertSheetFits(sheetOn(80, 40))).not.toThrow();
  });

  it('미리 보기 경고(materialSheetOverflow)도 같은 규칙이다 — 80 × 40 은 비우고 규격 50 × 30 은 알린다', () => {
    expect(materialSheetOverflow(NORMAL, { widthMm: 80, heightMm: 40 }, undefined)).toEqual([]);
    expect(materialSheetOverflow(NORMAL, PAPER_50X30, undefined)).not.toEqual([]);
  });
});
