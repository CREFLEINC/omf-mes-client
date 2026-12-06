import { describe, expect, it } from 'vitest';

import { createBitmap } from './bitmap';
import { layoutLocationSheet } from './location-sheet';
import { PAPER_50X30, sheetBytes } from './sheet';
import { parseTspl, renderTsplPreview, tsplPaperMm } from './tspl-preview';

/** 한 줄을 3 × 2 점판으로 그리는 가짜 — 왼쪽 위 한 점만 검다. */
const tinyRaster = () => {
  const bitmap = createBitmap(3, 2);
  bitmap.dots[0] = true;
  return bitmap;
};

describe('라벨 명령을 그림으로 풀기', () => {
  const sheet = layoutLocationSheet(
    { warehouseCode: 'W001', locationCode: 'VV4R-SYS-WHOLE', aliasName: '창고 전체', issueSeq: 1 },
    PAPER_50X30,
  );
  const bytes = sheetBytes(sheet, tinyRaster);

  it('대지 · 글줄 · 그림 줄 · 선 · QR 을 명령 순서대로 읽는다 — 그림 자료 안의 바이트를 줄로 가르지 않는다', () => {
    const commands = parseTspl(bytes);
    const kinds = commands.map((command) => command.kind);

    expect(kinds[0]).toBe('size');
    expect(commands[0]).toEqual({ kind: 'size', widthDots: 400, heightDots: 240 });
    expect(commands.find((command) => command.kind === 'bitmap')).toMatchObject({
      rowBytes: 1,
      height: 2,
    });
    expect(
      commands.filter((command) => command.kind === 'text').map((command) => command.content),
    ).toEqual(
      sheet.texts.filter((text) => !/[^\x20-\x7e]/u.test(text.content)).map((text) => text.content),
    );
    expect(commands.filter((command) => command.kind === 'bar')).toHaveLength(sheet.bars.length);
    expect(commands.find((command) => command.kind === 'bar')).toEqual({
      kind: 'bar',
      ...sheet.bars[0],
    });
    expect(kinds.at(-1)).toBe('qr');
    expect(commands.at(-1)).toMatchObject({ kind: 'qr', cell: 4, content: 'VV4R-SYS-WHOLE' });
  });

  it('라벨지 크기를 mm 로 돌려준다 — 브라우저 인쇄의 종이 크기', () => {
    expect(tsplPaperMm(bytes)).toEqual({ widthMm: 50, heightMm: 30 });
  });

  it('Canvas 가 없는 곳에서는 그림을 만들지 않는다', () => {
    expect(renderTsplPreview(bytes)).toBeNull();
  });
});
