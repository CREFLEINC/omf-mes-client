import { describe, expect, it } from 'vitest';

import { createBitmap } from '../../patterns/label/bitmap';
import type { LotLabelRasterizer } from '../../patterns/label/lot-label-tspl';
import { PAPER_100X50, PAPER_50X30, type LabelPaperSize } from '../../patterns/label/sheet';
import { buildToolLabel, buildToolLabelBytes } from './label-tspl';

const fields = {
  toolCode: 'MD-SMH-0001',
  toolName: 'INJ MOLD A',
  toolTypeName: 'MOLD',
  issueSeq: 2,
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

/** 글자 수 × 글꼴 크기 절반 폭의 점판 — jsdom 에는 Canvas 가 없어 글꼴 대신 쓴다. */
const fakeRaster: LotLabelRasterizer = (content, fontPx) =>
  createBitmap(Math.ceil(Array.from(content).length * fontPx * 0.5), fontPx);

const latin1 = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');

describe.each([
  ['50 × 30', PAPER_50X30],
  ['100 × 50', PAPER_100X50],
])('툴 QR 라벨 — %s', (_name, paper) => {
  it('그 라벨지 대지를 선언하고, 글이 인쇄 여백 안에 선다', () => {
    const command = buildToolLabel(fields, paper);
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

  it('툴코드를 가장 크게 찍고, 툴명 · 회차를 싣는다', () => {
    const texts = textLines(buildToolLabel(fields, paper));
    const code = texts.find((text) => text.content === 'MD-SMH-0001');

    expect(code).toBeDefined();
    expect(Math.max(...texts.map((text) => text.point))).toBe(code?.point);
    expect(texts.some((text) => text.content === 'INJ MOLD A')).toBe(true);
    expect(texts.some((text) => text.content === '#2')).toBe(true);
  });

  it('⛔ QR 에는 툴코드만 싣는다', () => {
    expect(buildToolLabel(fields, paper)).toMatch(/QRCODE \d+,\d+,M,\d+,A,0,M2,"MD-SMH-0001"/u);
  });

  it('한글 툴명 줄만 BITMAP 으로 바뀌고, 그림이 없으면 ? 로 찍는다', () => {
    const korean = { ...fields, toolName: '사출 금형' };
    const drawn = latin1(buildToolLabelBytes(korean, paper, fakeRaster));
    const plain = latin1(buildToolLabelBytes(korean, paper, undefined));

    expect(drawn).toContain('BITMAP ');
    expect(drawn).toContain('"MD-SMH-0001"');
    expect(plain).toContain('"?? ??"');
    expect(plain).not.toContain('BITMAP ');
  });
});

describe('라벨지가 판을 고른다', () => {
  it('라벨지를 모르면 50 × 30 판이다', () => {
    expect(buildToolLabel(fields)).toContain('SIZE 50 mm,30 mm');
  });

  it('100 × 50 판은 이름표(TOOL CODE · TOOL NAME · TYPE)를 칸 위에 단다', () => {
    const texts = textLines(buildToolLabel(fields, PAPER_100X50)).map((text) => text.content);

    expect(texts).toEqual(expect.arrayContaining(['TOOL CODE', 'TOOL NAME', 'TYPE']));
  });

  it('도구 유형이 없으면 100 × 50 판에서 그 칸을 뺀다', () => {
    const texts = textLines(buildToolLabel({ ...fields, toolTypeName: null }, PAPER_100X50)).map(
      (text) => text.content,
    );

    expect(texts).not.toContain('TYPE');
  });
});
