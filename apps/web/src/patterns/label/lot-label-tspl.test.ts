import { describe, expect, it } from 'vitest';

import { createBitmap, type LabelBitmap } from './bitmap';
import {
  buildLotLabel,
  buildLotLabelBytes,
  buildMaterialLotLabel,
  buildMaterialLotLabelBytes,
  escapeTspl,
  layoutMaterialLotLabel,
  materialLotLabelMeasure,
  materialLotLabelQty,
  type LotLabelRasterizer,
  type MaterialLotLabelFields,
  type MaterialLotLabelLayout,
} from './lot-label-tspl';

/** 합성값이다 — 실 운영 값을 쓰지 않는다(공개 저장소 경계). */
const FIELDS: MaterialLotLabelFields = {
  itemCode: 'SYN-ITEM-01',
  itemName: 'SYN ITEM NAME',
  lotNo: 'SYN-ITEM-01|10000|260914|100330|0001',
  qty: 10000,
  uomCode: 'EA',
  issueSeq: 2,
  supplier: 'SYN SUPPLIER (100330)',
  receipt: 'RCV 2026-09-14',
};

/** 한국어·베트남어가 든 합성값 — 이 세 줄만 그림으로 바뀌어야 한다. */
const LOCAL: MaterialLotLabelFields = {
  ...FIELDS,
  itemName: 'Vòng đệm cao su (시험)',
  supplier: '시험 공급사 (100330)',
  receipt: '입하 2026-09-14',
};

/** 칸마다 넘치게 긴 값 — 줄이고 잘라도 칸 밖으로 나가지 않아야 한다. */
const STRESS: MaterialLotLabelFields = {
  itemCode: 'X'.repeat(60),
  itemName: 'N'.repeat(120),
  lotNo: 'L'.repeat(40),
  qty: 123456789.125,
  uomCode: 'KGM',
  issueSeq: 12345,
  supplier: 'S'.repeat(90),
  receipt: 'R'.repeat(80),
};

/* 큰 용지 80 × 40 mm 를 203 dpi 로 옮긴 점 수와, 실기에서 맞춘 안전 여백(좌우 4 mm · 위 2 mm · 아래 6 mm). */
const WIDTH = 639;
const HEIGHT = 320;
const LEFT = 32;
const RIGHT_EDGE = WIDTH - 32;
const TOP = 16;
const BOTTOM_EDGE = HEIGHT - 48;
const GAP_2MM = 16;

const lineHeight = (point: number): number => Math.ceil(point * (203 / 72));

/** 자재 LOT 라벨 줄마다 바라는 크기(pt) — 80 × 40(2026-12-03). */
const WANTED = {
  itemCode: 16,
  issueSeq: 9,
  itemName: 10,
  qty: 16,
  receipt: 9,
  supplier: 9,
  lotNo: 8,
} as const;

/** 글자 수 × 글꼴 크기 절반 폭의 체크무늬 점판 — jsdom 에는 Canvas 가 없어 글꼴 대신 쓴다. */
const fakeRaster: LotLabelRasterizer = (content, fontPx) => {
  const bitmap = createBitmap(Math.ceil(Array.from(content).length * fontPx * 0.5), fontPx);

  bitmap.dots.forEach((_, index) => {
    bitmap.dots[index] = (index + Math.floor(index / bitmap.width)) % 3 === 0;
  });

  return bitmap;
};

const latin1 = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');

/** 바이트에서 `BITMAP` 명령을 찾아 점판으로 되읽는다 — 비트 0 이 검은 점이다. */
const decodeBitmaps = (bytes: Uint8Array): { x: number; y: number; bitmap: LabelBitmap }[] => {
  const text = latin1(bytes);
  const found: { x: number; y: number; bitmap: LabelBitmap }[] = [];
  const pattern = /BITMAP (\d+),(\d+),(\d+),(\d+),0,/gu;

  for (let match = pattern.exec(text); match !== null; match = pattern.exec(text)) {
    const [x = 0, y = 0, rowBytes = 0, height = 0] = match.slice(1, 5).map(Number);
    const start = match.index + match[0].length;
    const data = bytes.subarray(start, start + rowBytes * height);
    const bitmap = createBitmap(rowBytes * 8, height);

    for (let row = 0; row < height; row += 1) {
      for (let col = 0; col < rowBytes * 8; col += 1) {
        const byte = data[row * rowBytes + (col >> 3)] ?? 0xff;
        bitmap.dots[row * bitmap.width + col] = (byte & (0x80 >> (col & 7))) === 0;
      }
    }

    found.push({ x, y, bitmap });
    pattern.lastIndex = start + rowBytes * height;
  }

  return found;
};

/** 점판에서 가장 오른쪽 검은 점의 x(판 기준). */
const inkedRight = (bitmap: LabelBitmap): number =>
  bitmap.dots.reduce(
    (right, dot, index) => (dot ? Math.max(right, index % bitmap.width) : right),
    -1,
  );

/**
 * ⛔ 모든 글이 «글줄 칸»(QR 오른쪽 + 2 mm ~ 오른쪽 여백)과 위아래 여백 안에 서고, 서로·QR 과
 *    겹치지 않는다. 시작점만 보면 잘림을 못 잡는다 — 끝점까지 본다(실기 HT800 2026-09-15).
 */
const expectInside = (layout: MaterialLotLabelLayout): void => {
  const { qr, texts } = layout;

  expect(qr.x).toBe(LEFT);
  expect(qr.y).toBeGreaterThanOrEqual(TOP);
  expect(qr.y + qr.side).toBeLessThanOrEqual(BOTTOM_EDGE);
  expect(layout.column).toEqual({ left: qr.x + qr.side + GAP_2MM, right: RIGHT_EDGE });

  const boxes = texts.map((line) => ({
    field: line.field,
    left: line.x,
    right: line.x + line.width,
    top: line.y,
    bottom: line.y + lineHeight(line.point),
  }));

  for (const box of boxes) {
    expect(box.left).toBeGreaterThanOrEqual(layout.column.left);
    expect(box.right).toBeLessThanOrEqual(RIGHT_EDGE);
    expect(box.top).toBeGreaterThanOrEqual(TOP);
    expect(box.bottom).toBeLessThanOrEqual(BOTTOM_EDGE);
  }

  /* 같은 높이에 선 두 글(품번·회차, 수량·입하)은 2 mm 이상 떨어진다. */
  boxes.forEach((a, index) => {
    for (const b of boxes.slice(index + 1)) {
      const sameBand = a.top < b.bottom && b.top < a.bottom;

      if (sameBand) {
        expect(Math.max(a.left, b.left) - Math.min(a.right, b.right)).toBeGreaterThanOrEqual(
          GAP_2MM,
        );
      }
    }
  });
};

describe('layoutMaterialLotLabel — 2026-10-24 개편 배치 (omf-all-around#184)', () => {
  it('QR 은 왼쪽 여백에 6 점 칸으로 서고(버전 3 · 174 점 · 80 × 40), 글줄 칸은 그 오른쪽 2 mm 에서 시작한다', () => {
    const { qr, column } = layoutMaterialLotLabel(FIELDS);

    expect(qr).toEqual({ x: 32, y: 57, side: 174, cell: 6, content: FIELDS.lotNo });
    expect(column).toEqual({ left: 222, right: 607 });
  });

  it('⛔ 어떤 값이 와도 글은 칸 안에 서고 QR·여백·서로를 넘지 않는다', () => {
    const local = materialLotLabelMeasure(fakeRaster);
    const longLocal: MaterialLotLabelFields = {
      ...STRESS,
      itemName: 'Vòng đệm cao su chống rung (loại lớn) '.repeat(4),
      supplier: '아주 긴 시험 공급사 이름 '.repeat(5),
      receipt: '입하 2026-09-14 '.repeat(6),
    };

    for (const fields of [FIELDS, STRESS, { ...STRESS, uomCode: null, receipt: null }]) {
      expectInside(layoutMaterialLotLabel(fields));
    }
    expectInside(layoutMaterialLotLabel(LOCAL, local));
    expectInside(layoutMaterialLotLabel(longLocal, local));
  });

  it('LOT 이 길어 QR 이 커지면 글줄 칸이 «실제 QR 한 변»을 따라 좁아진다', () => {
    /* 50자 → 버전 4(33칸) · 6 점 = 198 점. */
    const v4 = layoutMaterialLotLabel({ ...FIELDS, lotNo: 'L'.repeat(50) });

    expect(v4.qr.side).toBe(198);
    expect(v4.column.left).toBe(32 + 198 + GAP_2MM);
    expectInside(v4);

    /* 110자 → 버전 7(45칸). 6 점이면 270 점이라 세로 칸(256 점)을 넘는다 — 4 점으로 내린다. */
    const v7 = layoutMaterialLotLabel({ ...FIELDS, lotNo: 'L'.repeat(110) });

    expect(v7.qr.cell).toBe(4);
    expect(v7.qr.side).toBe(180);
    expectInside(v7);
  });

  it('다섯 줄이 2 mm 사이로 차례로 서고, 묶음은 위 2 mm ~ 아래 6 mm 칸의 세로 가운데에 선다', () => {
    const { texts } = layoutMaterialLotLabel(FIELDS);
    const fields = ['itemCode', 'itemName', 'qty', 'supplier', 'lotNo'] as const;
    const rows = fields.map((field) => texts.find((line) => line.field === field));
    const bottoms = rows.map((line) => (line?.y ?? 0) + lineHeight(line?.point ?? 0));
    /* 줄 자리는 바라는 크기로 잡는다 — 칸에 맞춰 줄어든 글은 그 자리의 바닥에 붙는다. */
    const slotTops = fields.map(
      (field, index) => (bottoms[index] ?? 0) - lineHeight(WANTED[field]),
    );

    /* 수량은 입하 글에 밀려 15pt, LOT 번호는 칸을 넘어 7pt 로 줄었다. */
    expect(rows.map((line) => line?.point)).toEqual([16, 10, 15, 9, 7]);
    expect(slotTops.slice(1).map((top, index) => top - (bottoms[index] ?? 0))).toEqual([
      GAP_2MM,
      GAP_2MM,
      GAP_2MM,
      GAP_2MM,
    ]);
    expect(
      Math.abs((slotTops[0] ?? 0) - TOP - (BOTTOM_EDGE - (bottoms[4] ?? 0))),
    ).toBeLessThanOrEqual(1);
    expect(rows.every((line) => line?.x === 222 && line.align === 'left')).toBe(true);
  });

  it('회차 #n 은 품번 줄, 입하 글은 수량 줄의 오른쪽 끝에 붙고 바닥을 그 줄에 맞춘다', () => {
    const { texts } = layoutMaterialLotLabel(FIELDS);
    const find = (field: string) => texts.find((line) => line.field === field);
    const [itemCode, seq, qty, receipt] = ['itemCode', 'issueSeq', 'qty', 'receipt'].map(find);

    expect(seq?.content).toBe('#2');
    expect((seq?.x ?? 0) + (seq?.width ?? 0)).toBe(RIGHT_EDGE);
    expect((seq?.y ?? 0) + lineHeight(seq?.point ?? 0)).toBe(
      (itemCode?.y ?? 0) + lineHeight(itemCode?.point ?? 0),
    );
    expect(receipt?.align).toBe('right');
    expect((receipt?.x ?? 0) + (receipt?.width ?? 0)).toBe(RIGHT_EDGE);
    expect((receipt?.y ?? 0) + lineHeight(receipt?.point ?? 0)).toBe(
      (qty?.y ?? 0) + lineHeight(qty?.point ?? 0),
    );
  });

  it('⭐ 오른쪽 맞춤은 `measure` 가 잰 폭을 쓴다 — 그림으로 찍힐 한글 입하 글도 오른쪽 끝에 붙는다', () => {
    const measure = (content: string, point: number): number =>
      /[^\x20-\x7e]/u.test(content) ? 100 + point : content.length * point;
    const receipt = layoutMaterialLotLabel(LOCAL, measure).texts.find(
      (line) => line.field === 'receipt',
    );

    expect(receipt).toMatchObject({ content: '입하 2026-09-14', point: 9, width: 109 });
    expect(receipt?.x).toBe(RIGHT_EDGE - 109);
  });

  it('⛔ 빈 칸은 줄째 빼고 자리 메움 글을 찍지 않는다 — 남은 줄은 칸 안에서 가운데로 모인다', () => {
    const bare: MaterialLotLabelFields = {
      ...FIELDS,
      itemName: null,
      supplier: '  ',
      receipt: null,
    };
    const layout = layoutMaterialLotLabel(bare);

    expect(layout.texts.map((line) => line.field)).toEqual([
      'itemCode',
      'issueSeq',
      'qty',
      'lotNo',
    ]);
    expectInside(layout);

    const rows = layout.texts.filter((line) => line.align === 'left');
    const bottoms = rows.map((line) => line.y + lineHeight(line.point));
    /* 줄 자리는 바라는 크기로 잡는다 — 칸에 맞춰 줄어든 글은 그 자리의 바닥에 붙는다. */
    const slotTops = rows.map(
      (line, index) =>
        (bottoms[index] ?? 0) - lineHeight(WANTED[line.field as keyof typeof WANTED]),
    );
    const gaps = slotTops.slice(1).map((slot, index) => slot - (bottoms[index] ?? 0));
    const top = slotTops[0] ?? 0;
    const bottom = bottoms[bottoms.length - 1] ?? 0;

    /* 줄 사이는 고르고 2 mm 를 넘지 않으며, 위아래 남는 자리가 같다(1 점 차이는 나눗셈 버림). */
    expect(new Set(gaps).size).toBe(1);
    expect(gaps[0]).toBeLessThanOrEqual(GAP_2MM);
    expect(Math.abs(top - TOP - (BOTTOM_EDGE - bottom))).toBeLessThanOrEqual(1);

    const command = buildMaterialLotLabel(bare);

    expect(command.match(/^TEXT /gmu)).toHaveLength(4);
    expect(command).not.toMatch(/null|undefined|알 수 없음/u);
    /* 입하 글이 없으면 수량이 칸 전폭을 쓴다. */
    expect(
      layoutMaterialLotLabel({ ...STRESS, receipt: null }).texts.find(
        (line) => line.field === 'qty',
      )?.point,
    ).toBe(14);
  });
});

describe('materialLotLabelQty', () => {
  it('천 단위 쉼표를 넣고 소수는 받은 그대로 둔다 — 단위를 모르면 숫자만', () => {
    expect(materialLotLabelQty(1500, 'EA')).toBe('1,500 EA');
    expect(materialLotLabelQty(999, 'EA')).toBe('999 EA');
    expect(materialLotLabelQty(1234567.25, 'KG')).toBe('1,234,567.25 KG');
    expect(materialLotLabelQty(1000.125, null)).toBe('1,000.125');
    expect(materialLotLabelQty(0.5, null)).toBe('0.5');
    expect(materialLotLabelQty(-1500, 'EA')).toBe('-1,500 EA');
    expect(materialLotLabelQty(1500, ' ')).toBe('1,500');
  });
});

describe('buildMaterialLotLabel — TEXT 판', () => {
  it('80 × 40 mm 한 장 — 머리 다섯 줄, 일곱 글줄, QR, PRINT 차례로 찍는다', () => {
    expect(buildMaterialLotLabel(FIELDS).split('\r\n')).toEqual([
      'SIZE 80 mm,40 mm',
      'GAP 2 mm,0 mm',
      'DIRECTION 1',
      'REFERENCE 0,0',
      'CLS',
      'TEXT 222,27,"0",0,16,16,"SYN-ITEM-01"',
      'TEXT 581,47,"0",0,9,9,"#2"',
      'TEXT 222,89,"0",0,10,10,"SYN ITEM NAME"',
      'TEXT 222,137,"0",0,15,15,"10,000 EA"',
      'TEXT 429,154,"0",0,9,9,"RCV 2026-09-14"',
      'TEXT 222,196,"0",0,9,9,"SYN SUPPLIER (100330)"',
      'TEXT 222,241,"0",0,7,7,"SYN-ITEM-01|10000|260914|100330|0001"',
      'QRCODE 32,57,M,6,A,0,M2,"SYN-ITEM-01|10000|260914|100330|0001"',
      'PRINT 1,1',
      '',
    ]);
  });

  it('⛔ QR 에는 LOT 번호만 싣는다 — 모바일이 스캔값을 그대로 LOT 번호로 읽는다', () => {
    const qr = buildMaterialLotLabel(LOCAL)
      .split('\r\n')
      .filter((line) => line.startsWith('QRCODE '));

    expect(qr).toEqual([`QRCODE 32,57,M,6,A,0,M2,"${FIELDS.lotNo}"`]);
  });

  it('ASCII 밖 글자는 결정 17 대로 ? 로 찍는다 — 줄 수·자리는 그대로다', () => {
    const command = buildMaterialLotLabel(LOCAL);

    expect(command).toContain('"V?ng ??m cao su (??)"');
    expect(command).toContain('"?? ??? (100330)"');
    expect(command).toContain('"?? 2026-09-14"');
    expect(command.match(/^TEXT /gmu)).toHaveLength(7);
    expect(command).not.toContain('BITMAP');
  });

  it('너무 긴 품번은 줄였다가 잘라 끝에 ~ 를 남긴다 — 회차 칸 위로 넘치게 두지 않는다', () => {
    const { texts } = layoutMaterialLotLabel({ ...FIELDS, itemCode: 'X'.repeat(120) });
    const itemCode = texts.find((line) => line.field === 'itemCode');
    const seq = texts.find((line) => line.field === 'issueSeq');

    expect(itemCode?.point).toBe(7);
    expect(itemCode?.content).toMatch(/^X+~$/u);
    expect((itemCode?.x ?? 0) + (itemCode?.width ?? 0)).toBeLessThanOrEqual(
      (seq?.x ?? 0) - GAP_2MM,
    );
  });
});

/*
 * 008 부분 출고 LOT 분할(omf-all-around#289 · plan D-16) — 분할 LOT 번호는 끝 칸이 `0001-S1-S1` 처럼
 * 길어진다. 라벨 면에서 원래 LOT·형제 분할 LOT 과 가르는 것은 끝 마디라, 넘치면 가운데를 줄인다.
 */
describe('layoutMaterialLotLabel — LOT 줄은 가운데를 줄여 끝 번호 칸을 남긴다 (D-16)', () => {
  /** 합성값 — 42자, 7pt 에서도 칸(385 점)을 넘는다. */
  const SPLIT_LOT_NO = 'SYN-ITEM-0001|300|261117|100330|0001-S1-S1';
  const lotLine = (fields: MaterialLotLabelFields) =>
    layoutMaterialLotLabel(fields).texts.find((line) => line.field === 'lotNo');

  it('US2-2 · D-16 넘치는 분할 LOT 번호는 앞을 줄이고 끝 칸 `|0001-S1-S1` 을 통째로 남긴다', () => {
    const fields = { ...FIELDS, lotNo: SPLIT_LOT_NO };
    const line = lotLine(fields);

    expect(line?.point).toBe(7);
    expect(line?.content).toMatch(/^SYN-ITEM-[^~]*~\|0001-S1-S1$/u);
    expect((line?.x ?? 0) + (line?.width ?? 0)).toBeLessThanOrEqual(RIGHT_EDGE);
    expectInside(layoutMaterialLotLabel(fields));
  });

  it('US2-2 · D-16 앞은 칸이 허락하는 만큼 남긴다 — 한 글자 더 남기면 칸을 넘는다', () => {
    const layout = layoutMaterialLotLabel({ ...FIELDS, lotNo: SPLIT_LOT_NO });
    const line = layout.texts.find((each) => each.field === 'lotNo');
    const head = (line?.content ?? '').split('~')[0] ?? '';
    const longer = `${SPLIT_LOT_NO.slice(0, head.length + 1)}~|0001-S1-S1`;

    /* 내장 글꼴 폭 어림(글자 수 × pt × 0.5 × 203/72) — 7pt. */
    expect(Math.ceil(longer.length * 7 * 0.5 * (203 / 72))).toBeGreaterThan(
      layout.column.right - (line?.x ?? 0),
    );
  });

  it('US2-2 · D-16 QR 에는 줄이지 않은 번호 전체가 실린다', () => {
    const lines = buildMaterialLotLabel({ ...FIELDS, lotNo: SPLIT_LOT_NO }).split('\r\n');

    expect(lines.filter((each) => each.startsWith('QRCODE'))).toEqual([
      `QRCODE 32,57,M,6,A,0,M2,"${SPLIT_LOT_NO}"`,
    ]);
    expect(lines.some((each) => each.endsWith('~|0001-S1-S1"'))).toBe(true);
  });

  it('US2-2 · D-16 들어가는 번호는 줄이지 않는다 — 원래 LOT 번호 라벨은 그대로다', () => {
    expect(lotLine(FIELDS)?.content).toBe(FIELDS.lotNo);
    expect(lotLine({ ...FIELDS, lotNo: 'SYN-ITEM-01|300|261117|100330|0001-S1' })?.content).toBe(
      'SYN-ITEM-01|300|261117|100330|0001-S1',
    );
  });

  it('US2-2 · D-16 끝 칸만으로도 넘치면 끝 글자를 남기고 앞에 ~ 를 둔다', () => {
    const lotNo = `SYN|${'S1-'.repeat(20)}S9`;
    const line = lotLine({ ...FIELDS, lotNo });

    expect(line?.content).toMatch(/^~.*-S9$/u);
    expect(lotNo.endsWith((line?.content ?? '').slice(1))).toBe(true);
    expectInside(layoutMaterialLotLabel({ ...FIELDS, lotNo }));
  });
});

/*
 * ⭐ 한글·베트남어 줄을 그림으로(사용자 승인 2026-10-24 · omf-all-around#184). jsdom 에는 Canvas 가
 *    없어 실제 글꼴 모양은 여기서 못 본다 — 손으로 만든 점판을 넣어 «바이트가 그 점판을 제 자리에
 *    싣는지»를 되읽는다. 글자 모양은 실기에서 본다.
 */
describe('buildMaterialLotLabelBytes — ASCII 밖 줄만 그림으로', () => {
  const ascii = (fields: MaterialLotLabelFields): number[] =>
    Array.from(new TextEncoder().encode(buildMaterialLotLabel(fields)));

  it('모든 줄이 ASCII 면 그림을 켜도 TEXT 판과 바이트까지 같다', () => {
    expect(Array.from(buildMaterialLotLabelBytes(FIELDS, fakeRaster))).toEqual(ascii(FIELDS));
  });

  it('한글을 못 그리는 단말이면(그림 없음) 결정 17 대로 ? 로 찍는다', () => {
    expect(Array.from(buildMaterialLotLabelBytes(LOCAL, () => null))).toEqual(ascii(LOCAL));
    /* jsdom 에는 Canvas 가 없다 — 기본값이 이 갈래로 떨어진다. */
    expect(Array.from(buildMaterialLotLabelBytes(LOCAL))).toEqual(ascii(LOCAL));
  });

  it('품명·공급처·입하 줄만 같은 자리의 BITMAP 으로 바뀌고, 나머지 줄과 QR 은 TEXT 그대로다', () => {
    const bytes = buildMaterialLotLabelBytes(LOCAL, fakeRaster);
    const text = latin1(bytes);
    const layout = layoutMaterialLotLabel(LOCAL, materialLotLabelMeasure(fakeRaster));
    const drawn = layout.texts.filter((line) => /[^\x20-\x7e]/u.test(line.content));
    const decoded = decodeBitmaps(bytes);

    expect(drawn.map((line) => line.field)).toEqual(['itemName', 'receipt', 'supplier']);
    expect(decoded).toHaveLength(3);
    drawn.forEach((line, index) => {
      expect(decoded[index]?.x).toBe(line.x);
      expect(decoded[index]?.y).toBe(line.y);
      expect(decoded[index]?.bitmap.height).toBe(lineHeight(line.point));
    });

    /* ? 로 찍던 TEXT 줄은 사라지고, ASCII 줄은 그림 폭으로 잰 자리 그대로 TEXT 다. */
    for (const garbled of ['"V?ng ??m cao su (??)"', '"?? ??? (100330)"', '"?? 2026-09-14"']) {
      expect(text).not.toContain(garbled);
    }
    expect(text).toContain('TEXT 222,27,"0",0,16,16,"SYN-ITEM-01"\r\n');
    expect(text).toContain('TEXT 581,47,"0",0,9,9,"#2"\r\n');
    expect(text).toContain('"10,000 EA"\r\n');
    expect(text).toContain(`QRCODE 32,57,M,6,A,0,M2,"${LOCAL.lotNo}"\r\nPRINT 1,1\r\n`);

    /* 입하 그림은 오른쪽 여백에 붙는다 — 그린 폭(바이트 폭 올림 전)으로 맞춘다. */
    const receipt = drawn.find((line) => line.field === 'receipt');
    const receiptWidth = fakeRaster('입하 2026-09-14', lineHeight(9))?.width ?? 0;

    expect((receipt?.x ?? 0) + receiptWidth).toBe(RIGHT_EDGE);
  });

  it('판 위 여백(rise)만큼 올려 찍어 글자 윗변은 TEXT 줄과 같은 자리다 — 윗획이 깎이지 않게', () => {
    const rise = 4;
    const withRise: LotLabelRasterizer = (content, fontPx) => {
      const drawn = fakeRaster(content, fontPx);

      return drawn === null ? null : { ...drawn, rise };
    };
    const layout = layoutMaterialLotLabel(LOCAL, materialLotLabelMeasure(withRise));
    const name = layout.texts.find((line) => line.field === 'itemName');
    const [decoded] = decodeBitmaps(buildMaterialLotLabelBytes(LOCAL, withRise));

    expect(decoded?.y).toBe((name?.y ?? 0) - rise);
  });

  it('⛔ 그림은 글줄 칸을 넘지 않는다 — 넓으면 크기를 줄이고 그래도 넘치면 뒤를 잘라 ~ 를 남긴다', () => {
    const long: MaterialLotLabelFields = {
      ...LOCAL,
      itemName: 'Vòng đệm cao su chống rung (loại lớn) '.repeat(4),
    };
    const layout = layoutMaterialLotLabel(long, materialLotLabelMeasure(fakeRaster));
    const name = layout.texts.find((line) => line.field === 'itemName');
    const [decoded] = decodeBitmaps(buildMaterialLotLabelBytes(long, fakeRaster));

    expect(name?.point).toBe(7);
    expect(name?.content.endsWith('~')).toBe(true);
    expect(decoded?.x).toBe(layout.column.left);
    expect((decoded?.x ?? 0) + inkedRight(decoded?.bitmap ?? createBitmap(0, 0))).toBeLessThan(
      RIGHT_EDGE,
    );
  });
});

describe('escapeTspl', () => {
  it('⛔ 따옴표·역슬래시가 명령을 가르지 못하게 하고 찍을 수 없는 글자는 ? 로 바꾼다', () => {
    expect(escapeTspl('A"B\\C한')).toBe('A\\"B\\\\C?');
  });
});

/* 공용 `buildLotLabelBytes` 는 위치 라벨만 그림을 켠다(omf-all-around#9) — 생산 LOT 은 결정 17 그대로다. */
describe('buildLotLabelBytes — 기본은 그림을 끈다', () => {
  it('선택 인자가 없으면 buildLotLabel 을 인코딩한 것과 바이트까지 같다(한글은 ?)', () => {
    const rows = [
      { point: 8, content: 'MATERIAL LOT  #1' },
      { point: 10, content: 'ITEM 자재품번' },
    ];

    expect(Array.from(buildLotLabelBytes(rows, 'SYN-LOT'))).toEqual(
      Array.from(new TextEncoder().encode(buildLotLabel(rows, 'SYN-LOT'))),
    );
  });
});
