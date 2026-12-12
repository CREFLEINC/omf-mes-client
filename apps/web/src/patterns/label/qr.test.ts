import { encodeQr } from '@omf-mes/ui';
import { describe, expect, it } from 'vitest';

import { createBitmap, readDot, type LabelBitmap } from './bitmap';
import { QUIET_ZONE, drawQr } from './qr';

const PAYLOAD = 'OMF-GIL|17|GI-20260916-0001|1';

interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const boundsOf = (bitmap: LabelBitmap): Bounds | null => {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (let y = 0; y < bitmap.height; y += 1) {
    for (let x = 0; x < bitmap.width; x += 1) {
      if (!readDot(bitmap, x, y)) continue;

      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }

  return maxX === Number.NEGATIVE_INFINITY ? null : { minX, minY, maxX, maxY };
};

describe('QR 찍기', () => {
  it('찍힌 격자가 `encodeQr` 와 한 칸씩 같다', () => {
    const box = 96;
    const bitmap = createBitmap(box, box);
    drawQr(bitmap, PAYLOAD, 0, 0, box);

    const matrix = encodeQr(PAYLOAD);
    const bounds = boundsOf(bitmap);
    expect(bounds).not.toBeNull();

    const cell = (bounds!.maxX - bounds!.minX + 1) / matrix.size;
    expect(Number.isInteger(cell)).toBe(true);
    expect(cell).toBeGreaterThanOrEqual(1);
    expect(bounds!.maxY - bounds!.minY + 1).toBe(matrix.size * cell);

    for (const [row, cells] of matrix.modules.entries()) {
      for (const [column, isDark] of cells.entries()) {
        expect(readDot(bitmap, bounds!.minX + column * cell, bounds!.minY + row * cell)).toBe(
          isDark,
        );
      }
    }
  });

  it('격자 둘레에 여백이 적어도 네 칸 남는다', () => {
    const box = 96;
    const bitmap = createBitmap(box, box);
    drawQr(bitmap, PAYLOAD, 0, 0, box);

    const matrix = encodeQr(PAYLOAD);
    const bounds = boundsOf(bitmap)!;
    const cell = (bounds.maxX - bounds.minX + 1) / matrix.size;
    const minimumQuietCells = 4;
    const quiet = minimumQuietCells * cell;

    expect(bounds.minX).toBeGreaterThanOrEqual(quiet);
    expect(bounds.minY).toBeGreaterThanOrEqual(quiet);
    expect(box - 1 - bounds.maxX).toBeGreaterThanOrEqual(quiet);
    expect(box - 1 - bounds.maxY).toBeGreaterThanOrEqual(quiet);
  });

  it('여백 상수가 규격 최소 아래로 내려가지 않는다', () => {
    expect(QUIET_ZONE).toBeGreaterThanOrEqual(4);
  });

  it('자리를 옮겨 찍어도 그 자리에 선다', () => {
    const box = 96;
    const at = createBitmap(box + 40, box + 30);
    const origin = createBitmap(box, box);

    drawQr(at, PAYLOAD, 40, 30, box);
    drawQr(origin, PAYLOAD, 0, 0, box);

    const moved = boundsOf(at)!;
    const base = boundsOf(origin)!;

    expect(moved.minX - base.minX).toBe(40);
    expect(moved.minY - base.minY).toBe(30);
  });

  it('상자 안에서 가운데로 선다', () => {
    const box = 100;
    const bitmap = createBitmap(box, box);
    drawQr(bitmap, PAYLOAD, 0, 0, box);

    const bounds = boundsOf(bitmap)!;
    const left = bounds.minX;
    const right = box - 1 - bounds.maxX;

    expect(Math.abs(left - right)).toBeLessThanOrEqual(1);
  });

  it('상자를 조금 키워도 칸 크기는 정수로만 오른다', () => {
    const matrix = encodeQr(PAYLOAD);
    const widthAt = (box: number): number => {
      const bitmap = createBitmap(box, box);
      drawQr(bitmap, PAYLOAD, 0, 0, box);
      const bounds = boundsOf(bitmap)!;

      return (bounds.maxX - bounds.minX + 1) / matrix.size;
    };

    for (const box of [90, 96, 120, 180, 240]) {
      expect(Number.isInteger(widthAt(box))).toBe(true);
    }

    expect(widthAt(240)).toBeGreaterThan(widthAt(90));
  });

  it('상자가 작아도 격자를 찍는다', () => {
    const bitmap = createBitmap(20, 20);
    drawQr(bitmap, PAYLOAD, 0, 0, 20);

    expect(bitmap.dots.filter(Boolean).length).toBeGreaterThan(0);
  });
});
