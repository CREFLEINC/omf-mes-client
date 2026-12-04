import { describe, expect, it } from 'vitest';

import { createBitmap } from './bitmap';
import { SMALL_LABEL_PAPER, buildLotLabelBytes } from './lot-label-tspl';
import { parseTspl, renderTsplPreview, tsplPaperMm } from './tspl-preview';

/** 한 줄을 3 × 2 점판으로 그리는 가짜 — 왼쪽 위 한 점만 검다. */
const tinyRaster = () => {
  const bitmap = createBitmap(3, 2);
  bitmap.dots[0] = true;
  return bitmap;
};

describe('라벨 명령을 그림으로 풀기', () => {
  const bytes = buildLotLabelBytes(
    [
      { point: 16, content: '창고 전체' },
      { point: 8, content: 'VV4R-SYS-WHOLE' },
    ],
    'VV4R-SYS-WHOLE',
    { rasterizeNonAscii: tinyRaster, paper: SMALL_LABEL_PAPER },
  );

  it('대지 · 글줄 · 그림 줄 · QR 을 명령 순서대로 읽는다 — 그림 자료 안의 바이트를 줄로 가르지 않는다', () => {
    const commands = parseTspl(bytes);

    expect(commands.map((command) => command.kind)).toEqual(['size', 'bitmap', 'text', 'qr']);
    expect(commands[0]).toEqual({ kind: 'size', widthDots: 400, heightDots: 240 });
    expect(commands[1]).toMatchObject({ kind: 'bitmap', rowBytes: 1, height: 2 });
    expect(commands[2]).toMatchObject({ kind: 'text', content: 'VV4R-SYS-WHOLE' });
    expect(commands[3]).toMatchObject({ kind: 'qr', cell: 4, content: 'VV4R-SYS-WHOLE' });
  });

  it('라벨지 크기를 mm 로 돌려준다 — 브라우저 인쇄의 종이 크기', () => {
    expect(tsplPaperMm(bytes)).toEqual({ widthMm: 50, heightMm: 30 });
  });

  it('Canvas 가 없는 곳에서는 그림을 만들지 않는다', () => {
    expect(renderTsplPreview(bytes)).toBeNull();
  });
});
