import { describe, expect, it } from 'vitest';

import { createBitmap } from '../../patterns/label/bitmap';
import type { LotLabelRasterizer } from '../../patterns/label/lot-label-tspl';
import { PAPER_100X50, PAPER_50X30, type LabelPaperSize } from '../../patterns/label/sheet';
import { buildLocationLabel, buildLocationLabelBytes } from './label-tspl';

const fields = {
  warehouseCode: 'S230',
  locationCode: 'S230-A-01-02',
  aliasName: 'RACK A1',
  issueSeq: 3,
};

interface TextLine {
  x: number;
  y: number;
  point: number;
  content: string;
}

const textLines = (command: string): TextLine[] =>
  [...command.matchAll(/^TEXT (\d+),(\d+),"0",0,(\d+),\d+,"([^"]*)"\r$/gmu)].map((match) => ({
    x: Number(match[1]),
    y: Number(match[2]),
    point: Number(match[3]),
    content: match[4] ?? '',
  }));

const dotsOf = (paper: LabelPaperSize) => ({
  width: Math.round((paper.widthMm / 25.4) * 203),
  height: Math.round((paper.heightMm / 25.4) * 203),
});

const fakeRaster: LotLabelRasterizer = (content, fontPx) =>
  createBitmap(Math.ceil(Array.from(content).length * fontPx * 0.5), fontPx);

const latin1 = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');

describe.each([
  ['50 × 30', PAPER_50X30],
  ['100 × 50', PAPER_100X50],
])('창고 적재 위치 라벨 — %s', (_name, paper) => {
  it('그 라벨지 대지를 선언하고, 글이 인쇄 여백 안에 선다', () => {
    const command = buildLocationLabel(fields, paper);
    const { width, height } = dotsOf(paper);

    expect(command).toContain(`SIZE ${String(paper.widthMm)} mm,${String(paper.heightMm)} mm`);
    for (const text of textLines(command)) {
      expect(text.x).toBeGreaterThanOrEqual(32);
      expect(
        text.x + Math.ceil(text.content.length * text.point * 0.5 * (203 / 72)),
      ).toBeLessThanOrEqual(width - 32);
      expect(text.y).toBeGreaterThanOrEqual(16);
      expect(text.y + Math.ceil(text.point * (203 / 72))).toBeLessThanOrEqual(height - 48);
    }
  });

  it('별칭과 창고를 같은 크기로 크게 찍고, 별칭이 있으면 위치 코드 글은 싣지 않는다', () => {
    const texts = textLines(buildLocationLabel(fields, paper));
    const alias = texts.find((text) => text.content === 'RACK A1');
    const warehouse = texts.find((text) => text.content.endsWith('S230'));

    expect(alias).toBeDefined();
    expect(warehouse?.point).toBe(alias?.point);
    expect(Math.max(...texts.map((text) => text.point))).toBe(alias?.point);
    expect(texts.some((text) => text.content === 'S230-A-01-02')).toBe(false);
    expect(texts.some((text) => text.content === '#3')).toBe(true);
  });

  it('별칭이 없거나 비었으면 위치 코드를 크게 찍고 같은 코드를 두 번 싣지 않는다', () => {
    for (const aliasName of [null, '   ']) {
      const texts = textLines(buildLocationLabel({ ...fields, aliasName }, paper));
      const codes = texts.filter((text) => text.content === 'S230-A-01-02');

      expect(codes).toHaveLength(1);
      expect(Math.max(...texts.map((text) => text.point))).toBe(codes[0]?.point);
    }
  });

  it('별칭이 없을 때 긴 위치 코드(셀까지 간 21자)도 자르지 않는다', () => {
    const long = { ...fields, aliasName: null, locationCode: 'S230-Z01-R001-L01-C01' };

    expect(
      textLines(buildLocationLabel(long, paper))
        .map((text) => text.content)
        .join(''),
    ).toContain('S230-Z01-R001-L01-C01');
  });

  it('⛔ QR 에는 위치 코드만 싣는다 — 별칭이 있어도', () => {
    expect(buildLocationLabel(fields, paper)).toMatch(
      /QRCODE \d+,\d+,M,\d+,A,0,M2,"S230-A-01-02"/u,
    );
  });

  it('한글 별칭 줄만 BITMAP 으로 바뀌고, 그림이 없으면 결정 17 대로 ? 로 찍는다', () => {
    const korean = { ...fields, aliasName: 'A구역 01열' };
    const drawn = latin1(buildLocationLabelBytes(korean, paper, fakeRaster));
    const plain = latin1(buildLocationLabelBytes(korean, paper, undefined));

    expect(drawn).toContain('BITMAP ');
    expect(drawn).not.toContain('"A?? 01?"');
    expect(drawn).toMatch(/QRCODE [^\r]*"S230-A-01-02"/u);
    expect(plain).toContain('"A?? 01?"');
    expect(plain).not.toContain('BITMAP ');
  });
});

describe('라벨지가 판을 고른다', () => {
  it('라벨지를 모르면 50 × 30 판이다', () => {
    expect(buildLocationLabel(fields)).toContain('SIZE 50 mm,30 mm');
  });

  it('100 × 50 판은 이름표(ALIAS · WAREHOUSE) 두 칸을 단다', () => {
    const texts = textLines(buildLocationLabel(fields, PAPER_100X50)).map((text) => text.content);

    expect(texts).toEqual(expect.arrayContaining(['ALIAS', 'WAREHOUSE']));
    expect(texts).not.toContain('LOCATION CODE');
  });
});
