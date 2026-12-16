import { describe, expect, it } from 'vitest';

import { createBitmap } from '../../patterns/label/bitmap';

import { buildProductionLotLabel as buildBytes, type ProductionLotLabelFields } from './label-tspl';

const buildProductionLotLabel = (...args: Parameters<typeof buildBytes>): string =>
  new TextDecoder().decode(buildBytes(...args));

const FIELDS: ProductionLotLabelFields = {
  itemCode: 'SYN-ITEM-01',
  itemName: null,
  lotNo: 'M00000020260916000001SYNTHETIC0001',
  qty: 1000,
  uomCode: 'EA',
  issueSeq: 1,
  wip: null,
  producedOn: '2026-09-16',
};

const WIDTH = 400;
const HEIGHT = 240;
const TOP = 16;
const BOTTOM = 48;
const LEFT = 32;
const RIGHT = 32;

const lineHeight = (point: number): number => Math.ceil(point * (203 / 72));

const textLines = (label: string): { x: number; y: number; point: number; content: string }[] =>
  label
    .split('\r\n')
    .map((line) => /^TEXT (\d+),(\d+),"0",0,(\d+),\d+,"(.*)"$/u.exec(line))
    .filter((matched) => matched !== null)
    .map((matched) => ({
      x: Number(matched[1]),
      y: Number(matched[2]),
      point: Number(matched[3]),
      content: matched[4] ?? '',
    }));

describe('buildProductionLotLabel — 50 × 30 표(12-04 규격)', () => {
  it('50 × 30 mm 대지를 선언하고 글 · 선 · QR 차례로 한 장을 찍는다', () => {
    const lines = buildProductionLotLabel(FIELDS).split('\r\n');

    expect(lines[0]).toBe('SIZE 50 mm,30 mm');
    expect(lines).toContain('CLS');
    expect(lines.some((line) => line.startsWith('BAR '))).toBe(true);
    expect(lines.at(-2)).toBe('PRINT 1,1');
  });

  it('제목 · 품목코드 · 수량 · 생산일 · 회차 · 생산 LOT 번호를 싣고 W/O 는 싣지 않는다', () => {
    const drawn = textLines(buildProductionLotLabel(FIELDS)).map((line) => line.content);

    expect(drawn).toEqual([
      'M00000020260916000001SYNTHETIC0001',
      'PRODUCTION LOT',
      'SYN-ITEM-01',
      'QTY',
      '1,000 EA',
      '2026-09-16',
      '#1',
    ]);
    expect(buildProductionLotLabel(FIELDS)).not.toContain('W/O');
  });

  it('생산 LOT 번호는 맨 아래 행에 한 줄로 작게(6pt) 찍는다', () => {
    const lines = textLines(buildProductionLotLabel(FIELDS));
    const lot = lines.find((line) => line.content === FIELDS.lotNo);
    const others = lines.filter((line) => line !== lot);

    expect(lot?.point).toBe(6);
    expect(Math.max(...others.map((line) => line.y))).toBeLessThan(lot?.y ?? 0);
  });

  it.each([
    ['수량을 적을 때', FIELDS],
    [
      '반제품 · 긴 품목코드 · 긴 수량',
      {
        ...FIELDS,
        itemCode: 'SYN000-00001-A01',
        qty: 750000.125,
        issueSeq: 12,
        wip: { operationSeq: 990 },
      },
    ],
    ['수량을 모를 때', { ...FIELDS, qty: null }],
  ])('⛔ %s 글이 안전 여백 안에서 끝난다', (_name, fields) => {
    for (const line of textLines(buildProductionLotLabel(fields))) {
      expect(line.x).toBeGreaterThanOrEqual(LEFT);
      expect(line.x + line.content.length * line.point * 0.5 * (203 / 72)).toBeLessThanOrEqual(
        WIDTH - RIGHT,
      );
      expect(line.y).toBeGreaterThanOrEqual(TOP);
      expect(line.y + lineHeight(line.point)).toBeLessThanOrEqual(HEIGHT - BOTTOM);
    }
  });

  it('⛔ QR 에는 생산 LOT 번호만 싣는다 — 마감 스캔이 그 값을 그대로 대조한다', () => {
    const qr = buildProductionLotLabel(FIELDS)
      .split('\r\n')
      .find((line) => line.startsWith('QRCODE '));

    expect(qr?.endsWith(`,"${FIELDS.lotNo}"`)).toBe(true);
  });

  it('단위를 모르면 수량만 적는다', () => {
    expect(buildProductionLotLabel({ ...FIELDS, uomCode: null })).toContain('"1,000"');
  });

  it('⛔ 수량을 모르면 0 을 적지 않고 줄을 뺀다', () => {
    const drawn = textLines(buildProductionLotLabel({ ...FIELDS, qty: null }));

    expect(drawn.some((line) => line.content === 'QTY')).toBe(false);
  });

  it('생산일을 모르면 날짜 자리를 비우고 회차만 찍는다', () => {
    const drawn = textLines(buildProductionLotLabel({ ...FIELDS, producedOn: null })).map(
      (line) => line.content,
    );

    expect(drawn).not.toContain('2026-09-16');
    expect(drawn).toContain('#1');
  });

  describe('피처 016 공정 반제품 LOT', () => {
    const title = (label: string): string => textLines(label)[1]?.content ?? '';

    it('US1-5·Q5 반제품 LOT 라벨 제목은 WIP LOT OP{공정 순번}', () => {
      expect(title(buildProductionLotLabel({ ...FIELDS, wip: { operationSeq: 10 } }))).toBe(
        'WIP LOT OP10',
      );
    });

    it('US1-5 공정 순번을 모르는 반제품은 WIP LOT 만 적는다', () => {
      expect(title(buildProductionLotLabel({ ...FIELDS, wip: { operationSeq: null } }))).toBe(
        'WIP LOT',
      );
    });

    it('US1-5·Q5 ⛔ 라벨 글줄은 모두 ASCII — 내장 글꼴이 한글을 찍지 못한다(결정 17)', () => {
      const label = buildProductionLotLabel({ ...FIELDS, wip: { operationSeq: 20 } });

      expect(/^[\x20-\x7e\r\n]*$/u.test(label)).toBe(true);
    });
  });
});

describe('buildProductionLotLabel — 걸린 용지에 맞춘 판', () => {
  it('100 × 50 용지면 100 × 50 대지를 선언하고 QR 에는 생산 LOT 번호만 싣는다', () => {
    const lines = buildProductionLotLabel(FIELDS, { widthMm: 100, heightMm: 50 }).split('\r\n');

    expect(lines[0]).toBe('SIZE 100 mm,50 mm');
    expect(lines.find((line) => line.startsWith('QRCODE '))?.endsWith(`,"${FIELDS.lotNo}"`)).toBe(
      true,
    );
  });

  it('100 × 50 의 한글 품목명은 그림으로 찍고 나머지 글줄은 내장 글꼴로 둔다', () => {
    const rasterize = (content: string, fontPx: number) =>
      createBitmap(Array.from(content).length * fontPx, fontPx);
    const label = new TextDecoder('latin1').decode(
      buildBytes({ ...FIELDS, itemName: '합성 하우징' }, { widthMm: 100, heightMm: 50 }, rasterize),
    );

    expect(label).toContain('BITMAP ');
    expect(label).toContain('"SYN-ITEM-01"');
    expect(label).not.toContain('합성');
  });

  it('용지를 모르면 50 × 30 으로 찍는다', () => {
    expect(buildProductionLotLabel(FIELDS, null).split('\r\n')[0]).toBe('SIZE 50 mm,30 mm');
  });
});
