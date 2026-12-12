import { describe, expect, it } from 'vitest';

import {
  GLYPH_GAP,
  GLYPH_W,
  createBitmap,
  drawText,
  fillRect,
  fitText,
  readDot,
  strokeRect,
  textDots,
} from './bitmap';

const dotCount = (bitmap: ReturnType<typeof createBitmap>): number =>
  bitmap.dots.filter(Boolean).length;

describe('점판', () => {
  it('새 판은 온통 흰색이다 — 라벨지는 흰 종이다', () => {
    const bitmap = createBitmap(4, 3);

    expect(bitmap.dots).toHaveLength(12);
    expect(dotCount(bitmap)).toBe(0);
  });

  it('찍은 자리만 검어진다', () => {
    const bitmap = createBitmap(4, 3);
    fillRect(bitmap, 1, 1, 2, 1);

    expect(readDot(bitmap, 1, 1)).toBe(true);
    expect(readDot(bitmap, 2, 1)).toBe(true);
    expect(readDot(bitmap, 0, 1)).toBe(false);
    expect(readDot(bitmap, 1, 0)).toBe(false);
    expect(dotCount(bitmap)).toBe(2);
  });

  it('판 밖은 버린다 — 그리고 옆줄로 새지 않는다', () => {
    const bitmap = createBitmap(4, 3);

    fillRect(bitmap, -2, -2, 2, 2);
    fillRect(bitmap, 4, 0, 2, 2);
    fillRect(bitmap, 0, 3, 2, 2);

    expect(dotCount(bitmap)).toBe(0);
  });

  it('판 밖을 읽으면 흰색이다', () => {
    const bitmap = createBitmap(2, 2);
    fillRect(bitmap, 0, 0, 2, 2);

    expect(readDot(bitmap, -1, 0)).toBe(false);
    expect(readDot(bitmap, 2, 0)).toBe(false);
    expect(readDot(bitmap, 0, 2)).toBe(false);
  });

  it('테두리는 안쪽으로 자라고 속은 비운다', () => {
    const bitmap = createBitmap(6, 6);
    strokeRect(bitmap, 0, 0, 6, 6, 1);

    expect(readDot(bitmap, 0, 0)).toBe(true);
    expect(readDot(bitmap, 5, 5)).toBe(true);
    expect(readDot(bitmap, 1, 1)).toBe(false);
    expect(dotCount(bitmap)).toBe(20);
  });
});

describe('점 글꼴', () => {
  it('글 너비는 글자 사이 빈 칸을 «사이에만» 둔다', () => {
    expect(textDots('', 3)).toBe(0);
    expect(textDots('A', 1)).toBe(GLYPH_W);
    expect(textDots('AB', 1)).toBe(GLYPH_W * 2 + GLYPH_GAP);
    expect(textDots('AB', 2)).toBe((GLYPH_W * 2 + GLYPH_GAP) * 2);
  });

  it('찍은 글이 제 자리에서 시작한다', () => {
    const bitmap = createBitmap(20, 12);
    drawText(bitmap, 'I', 3, 2, 1);

    for (let x = 3; x < 3 + GLYPH_W; x += 1) expect(readDot(bitmap, x, 2)).toBe(true);
    expect(readDot(bitmap, 2, 2)).toBe(false);
    expect(readDot(bitmap, 3, 1)).toBe(false);
  });

  it('배율은 점 하나를 정사각형으로 키운다', () => {
    const one = createBitmap(40, 20);
    const two = createBitmap(40, 20);
    drawText(one, 'I', 0, 0, 1);
    drawText(two, 'I', 0, 0, 2);

    expect(dotCount(two)).toBe(dotCount(one) * 4);
  });

  it('글꼴에 없는 글자는 «보이는» 상자로 나간다 — 빈칸이 아니다', () => {
    const blank = createBitmap(20, 12);
    const missing = createBitmap(20, 12);

    drawText(blank, ' ', 0, 0, 1);
    drawText(missing, '한', 0, 0, 1);

    expect(dotCount(blank)).toBe(0);
    expect(dotCount(missing)).toBeGreaterThan(0);
  });

  it('소문자는 대문자로 찍힌다 — 글꼴에 대문자만 있다', () => {
    const upper = createBitmap(20, 12);
    const lower = createBitmap(20, 12);
    drawText(upper, 'A', 0, 0, 1);
    drawText(lower, 'a', 0, 0, 1);

    expect(lower.dots).toEqual(upper.dots);
  });
});

describe('폭 맞추기', () => {
  it('자리가 넉넉하면 가장 큰 배율을 쓴다', () => {
    expect(fitText('AB', 1000, 4)).toEqual({ text: 'AB', scale: 4 });
  });

  it('넘치면 배율을 한 단씩 줄인다', () => {
    const text = 'ABCDEF';
    const fitted = fitText(text, textDots(text, 3), 5);

    expect(fitted).toEqual({ text, scale: 3 });
    expect(textDots(fitted.text, fitted.scale)).toBeLessThanOrEqual(textDots(text, 3));
  });

  it('최소 배율에서도 넘치면 잘리고, 잘린 사실을 `~` 로 남긴다', () => {
    const fitted = fitText('ABCDEFGH', 50, 5);

    expect(fitted.scale).toBe(2);
    expect(fitted.text.endsWith('~')).toBe(true);
    expect(fitted.text.length).toBeLessThan('ABCDEFGH'.length);
    expect(textDots(fitted.text, fitted.scale)).toBeLessThanOrEqual(50);
  });

  it('한 글자도 못 들어가면 빈 글이 된다 — `~` 만 남기지 않는다', () => {
    const fitted = fitText('ABCDEFGH', 5, 5);

    expect(fitted.text).toBe('');
  });

  it.each([12, 24, 37, 60, 121])('폭 %i 에서도 결과가 그 폭을 넘지 않는다', (available) => {
    const fitted = fitText('LOT-SEED-S230-0003', available, 4);

    expect(textDots(fitted.text, fitted.scale)).toBeLessThanOrEqual(available);
  });
});
