import { describe, expect, it } from 'vitest';

import { createBitmap, type LabelBitmap } from '../../patterns/label/bitmap';
import {
  SMALL_LABEL_PAPER,
  layoutLotLabel,
  type LotLabelRasterizer,
} from '../../patterns/label/lot-label-tspl';
import { buildLocationLabel, buildLocationLabelBytes } from './label-tspl';

const fields = {
  warehouseCode: 'S230',
  locationCode: 'S230-A-01-02',
  aliasName: 'RACK A1',
  issueSeq: 3,
};

/** 50 × 30 mm 를 203 dpi 로 옮긴 점 수. */
const WIDTH = 400;
const HEIGHT = 240;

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

const qrBox = (locationCode: string) => layoutLotLabel([], locationCode, SMALL_LABEL_PAPER).qr;

describe('창고 적재 위치 라벨 — 작은 용지 50 × 30 mm', () => {
  it('대지는 50 × 30 mm 이고, 글줄과 QR 이 라벨지 안에 선다', () => {
    const command = buildLocationLabel(fields);

    expect(command).toContain('SIZE 50 mm,30 mm');

    const texts = textLines(command);

    expect(texts).toHaveLength(3);
    for (const text of texts) {
      expect(text.x).toBeGreaterThan(0);
      /* 글줄 아래 끝까지 본다 — 시작점만 보면 잘림을 못 잡는다. */
      expect(text.y + Math.ceil(text.point * (203 / 72))).toBeLessThan(HEIGHT);
    }

    const qr = /^QRCODE (\d+),(\d+),M,(\d+),/mu.exec(command);
    const box = qrBox(fields.locationCode);

    expect(box.x).toBe(Number(qr?.[1]));
    expect(box.y).toBe(Number(qr?.[2]));
    expect(box.y).toBeGreaterThanOrEqual(0);
    /* QR 은 끝점까지 본다 — 잘림은 오른쪽·아래 끝에서 났다. */
    expect(box.x + box.side).toBeLessThanOrEqual(WIDTH);
    expect(box.y + box.side).toBeLessThanOrEqual(HEIGHT);
  });

  it('별칭이 첫 줄에 가장 크게, 위치 코드는 그 아래 작게, 끝 줄은 창고와 회차다', () => {
    const [alias, code, footer] = textLines(buildLocationLabel(fields));

    expect(alias?.content).toBe('RACK A1');
    expect(code?.content).toBe('S230-A-01-02');
    expect(footer?.content).toBe('WH S230  #3');
    expect(alias?.point).toBe(16);
    expect(code?.point).toBeLessThan(alias?.point ?? 0);
    expect(footer?.point).toBeLessThan(alias?.point ?? 0);
  });

  it('별칭이 없거나 비었으면 위치 코드를 크게 찍고 같은 코드를 두 번 싣지 않는다', () => {
    for (const aliasName of [null, '', '   ']) {
      const texts = textLines(buildLocationLabel({ ...fields, aliasName }));

      expect(texts.map((text) => text.content)).toEqual(['S230-A-01-02', 'WH S230  #3']);
      /* 큰 줄은 16pt 에서 시작해 칸에 맞춰 줄어든다 — 그래도 끝 줄보다 크다. */
      expect(texts[0]?.point).toBeGreaterThan(texts[1]?.point ?? 0);
    }
  });

  it('긴 위치 코드(셀까지 간 21자)도 자르지 않고 글줄 칸에 맞춰 줄여 찍는다', () => {
    const locationCode = 'K7PM-Z01-R001-L01-C01';

    for (const aliasName of [null, 'NG-52-3-01']) {
      const texts = textLines(buildLocationLabel({ ...fields, locationCode, aliasName }));
      const code = texts.find((text) => text.content.startsWith('K7PM'));
      const { x: qrX } = qrBox(locationCode);

      /* 글자가 잘리지 않는다(`~` 없음). */
      expect(code?.content).toBe(locationCode);
      /* 내장 글꼴 자폭 어림(point × 0.5 × 203/72)으로 QR 왼쪽 2 mm 앞에서 끝난다. */
      const width = locationCode.length * (code?.point ?? 0) * 0.5 * (203 / 72);
      expect((code?.x ?? 0) + width).toBeLessThanOrEqual(qrX - 16);
    }
  });

  it('QR 에는 위치 코드만 싣는다 — 별칭이 있어도', () => {
    expect(buildLocationLabel(fields)).toMatch(/^QRCODE [^\r\n]*,"S230-A-01-02"\r$/mu);
  });

  it('별칭이 한글이어도 줄을 지키고, 못 그리는 글자만 ? 로 찍는다(결정 17)', () => {
    const command = buildLocationLabel({ ...fields, aliasName: '자재 랙 1단' });

    expect(textLines(command)).toHaveLength(3);
    expect(command).toContain('"?? ? 1?"');
  });
});

/*
 * ⭐ 한글 줄을 그림으로(사용자 지시 2026-09-18 · omf-all-around#9). jsdom 에는 Canvas 가 없어
 *    실제 글꼴 모양은 여기서 못 본다 — 손으로 만든 점판을 넣어 «바이트가 그 점판을 그대로
 *    싣는지»를 되읽는다. 글자 모양은 실기에서 본다.
 */
const KOREAN = { ...fields, aliasName: 'A구역 01열 01단' };

/** 글자 수 × 글꼴 크기 절반 폭의 체크무늬 점판 — 폭이 글꼴 크기를 따라가 줄이기를 시험할 수 있다. */
const fakeRaster: LotLabelRasterizer = (text, fontPx) => {
  const bitmap = createBitmap(Math.ceil(text.length * fontPx * 0.9), fontPx);

  bitmap.dots.forEach((_, index) => {
    bitmap.dots[index] = (index + Math.floor(index / bitmap.width)) % 3 === 0;
  });

  return bitmap;
};

const latin1 = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');

interface DecodedBitmap {
  x: number;
  y: number;
  bitmap: LabelBitmap;
}

/** 바이트에서 `BITMAP` 명령을 찾아 점판으로 되읽는다 — 비트 0 이 검은 점이다. */
const decodeBitmaps = (bytes: Uint8Array): DecodedBitmap[] => {
  const text = latin1(bytes);
  const found: DecodedBitmap[] = [];
  const pattern = /BITMAP (\d+),(\d+),(\d+),(\d+),0,/gu;

  for (let match = pattern.exec(text); match !== null; match = pattern.exec(text)) {
    const [x, y, rowBytes, height] = match.slice(1, 5).map(Number) as [
      number,
      number,
      number,
      number,
    ];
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

describe('창고 적재 위치 라벨 — 한글 줄을 그림으로 (omf-all-around#9)', () => {
  it('한글이 없으면 그림을 켜도 지금 명령과 바이트까지 같다', () => {
    expect(Array.from(buildLocationLabelBytes(fields, fakeRaster))).toEqual(
      Array.from(new TextEncoder().encode(buildLocationLabel(fields))),
    );
  });

  it('한글 별칭 줄만 같은 자리의 BITMAP 으로 바뀌고, 나머지 줄과 QR 은 그대로다', () => {
    const bytes = buildLocationLabelBytes(KOREAN, fakeRaster);
    const text = latin1(bytes);
    const plain = buildLocationLabel(KOREAN).split('\r\n');
    const nameLine = plain.find((line) => line.includes('"A?? 01? 01?"'));

    expect(nameLine).toBeDefined();
    /* ? 로 찍던 TEXT 줄은 사라지고 다른 줄은 한 글자도 바뀌지 않는다. */
    expect(text).not.toContain('"A?? 01? 01?"');
    for (const line of plain.filter((each) => each !== nameLine && each !== '')) {
      expect(text).toContain(`${line}\r\n`);
    }

    const [decoded, ...rest] = decodeBitmaps(bytes);
    const [, x, y] = /^TEXT (\d+),(\d+),/u.exec(nameLine ?? '') ?? [];

    expect(rest).toHaveLength(0);
    expect(decoded?.x).toBe(Number(x));
    expect(decoded?.y).toBe(Number(y));

    /* 되읽은 점판이 넣은 점판과 같다(바이트 폭을 채운 끝 비트는 흰색). */
    /* 칸에 맞춰 줄인 크기로 그렸다 — 되읽은 높이가 그 글꼴 크기다(가짜 점판은 높이 = 글꼴 크기). */
    const expected = fakeRaster('A구역 01열 01단', decoded?.bitmap.height ?? 0);

    expect(expected).not.toBeNull();
    for (let row = 0; row < (expected?.height ?? 0); row += 1) {
      for (let col = 0; col < (decoded?.bitmap.width ?? 0); col += 1) {
        const want =
          col < (expected?.width ?? 0) && expected?.dots[row * expected.width + col] === true;
        expect(decoded?.bitmap.dots[row * decoded.bitmap.width + col]).toBe(want);
      }
    }
  });

  it('판 위 여백(rise)만큼 올려 찍어 글자 윗변은 TEXT 줄과 같은 자리다 — 윗획이 깎이지 않게', () => {
    const rise = 5;
    const withRise: LotLabelRasterizer = (text, fontPx) => {
      const drawn = fakeRaster(text, fontPx);

      return drawn === null ? null : { ...drawn, rise };
    };
    const nameLine = buildLocationLabel(KOREAN)
      .split('\r\n')
      .find((line) => line.includes('"A?? 01? 01?"'));
    const [, y] = /^TEXT \d+,(\d+),/u.exec(nameLine ?? '') ?? [];
    const [decoded] = decodeBitmaps(buildLocationLabelBytes(KOREAN, withRise));

    expect(decoded?.y).toBe(Math.max(0, Number(y) - rise));

    /* 올려 찍어도 라벨지 위 끝 안이고, 아래 줄(위치 코드) 윗변을 넘지 않는다. */
    const lines = buildLocationLabel(KOREAN).split('\r\n');
    const code = /^TEXT \d+,(\d+),/u.exec(
      lines.find((line) => line.includes('"S230-A-01-02"')) ?? '',
    );

    expect(decoded?.y).toBeGreaterThanOrEqual(0);
    expect((decoded?.y ?? 0) + (decoded?.bitmap.height ?? 0)).toBeLessThanOrEqual(
      Number(code?.[1]),
    );
  });

  it('그림은 글줄 칸을 넘지 않는다 — 넓으면 크기를 줄이고 그래도 넘치면 뒤를 자른다', () => {
    const long = {
      ...fields,
      aliasName: '아주 긴 한글 별칭입니다 아주 긴 한글 별칭입니다',
    };
    const qr = qrBox(fields.locationCode);
    const [decoded] = decodeBitmaps(buildLocationLabelBytes(long, fakeRaster));

    expect(decoded).toBeDefined();
    /* 칸 폭 = QR 왼쪽 - 왼쪽 여백 - 2 mm. 그림의 바이트 폭 올림(최대 7점)만큼은 흰 점이다. */
    const column = qr.x - (decoded?.x ?? 0) - Math.round((2 / 25.4) * 203);
    const inked = (decoded?.bitmap.dots ?? []).reduce(
      (right, dot, index) => (dot ? Math.max(right, index % (decoded?.bitmap.width ?? 1)) : right),
      0,
    );

    expect(inked).toBeLessThan(column);
  });

  it('한글을 못 그리는 단말이면(그림 없음) 결정 17 대로 ? 로 찍는다', () => {
    expect(Array.from(buildLocationLabelBytes(KOREAN, () => null))).toEqual(
      Array.from(new TextEncoder().encode(buildLocationLabel(KOREAN))),
    );
    /* jsdom 에는 Canvas 가 없다 — 기본값이 이 갈래로 떨어진다. */
    expect(Array.from(buildLocationLabelBytes(KOREAN))).toEqual(
      Array.from(new TextEncoder().encode(buildLocationLabel(KOREAN))),
    );
  });
});
