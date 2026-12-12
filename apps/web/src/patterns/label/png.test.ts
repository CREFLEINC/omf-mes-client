import { describe, expect, it } from 'vitest';

import { createBitmap, fillRect, readDot, type LabelBitmap } from './bitmap';
import { toPng } from './png';

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const readUint32 = (bytes: Uint8Array, at: number): number =>
  ((bytes[at]! << 24) | (bytes[at + 1]! << 16) | (bytes[at + 2]! << 8) | bytes[at + 3]!) >>> 0;

const crc32 = (bytes: Uint8Array): number => {
  let crc = 0xffffffff;

  for (const byte of bytes) {
    crc ^= byte;

    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc & 1) === 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
    }
  }

  return (crc ^ 0xffffffff) >>> 0;
};

const adler32 = (bytes: Uint8Array): number => {
  let a = 1;
  let b = 0;

  for (const byte of bytes) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }

  return ((b << 16) | a) >>> 0;
};

interface Chunk {
  name: string;
  body: Uint8Array;
}

const chunksOf = (png: Uint8Array): Chunk[] => {
  expect([...png.subarray(0, 8)]).toEqual(SIGNATURE);

  const chunks: Chunk[] = [];
  let at = 8;

  while (at < png.length) {
    const length = readUint32(png, at);
    const named = png.subarray(at + 4, at + 8 + length);
    const name = new TextDecoder().decode(named.subarray(0, 4));

    expect(readUint32(png, at + 8 + length)).toBe(crc32(named));

    chunks.push({ name, body: named.subarray(4) });
    at += 12 + length;
  }

  expect(at).toBe(png.length);

  return chunks;
};

const inflateStored = (zlib: Uint8Array): Uint8Array => {
  expect([zlib[0], zlib[1]]).toEqual([0x78, 0x01]);

  const parts: Uint8Array[] = [];
  let at = 2;
  let final = false;

  while (!final) {
    const header = zlib[at]!;
    final = (header & 1) === 1;
    expect((header >> 1) & 0b11).toBe(0b00);

    const length = zlib[at + 1]! | (zlib[at + 2]! << 8);
    const nlength = zlib[at + 3]! | (zlib[at + 4]! << 8);
    expect(nlength).toBe(~length & 0xffff);

    parts.push(zlib.subarray(at + 5, at + 5 + length));
    at += 5 + length;
  }

  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;

  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }

  expect(readUint32(zlib, at)).toBe(adler32(out));
  expect(at + 4).toBe(zlib.length);

  return out;
};

interface Decoded {
  width: number;
  height: number;
  dark: boolean[];
}

const decode = (png: Uint8Array): Decoded => {
  const chunks = chunksOf(png);

  expect(chunks.map((each) => each.name)).toEqual(['IHDR', 'IDAT', 'IEND']);

  const header = chunks[0]!.body;
  const width = readUint32(header, 0);
  const height = readUint32(header, 4);

  expect([...header.subarray(8)]).toEqual([1, 0, 0, 0, 0]);
  expect(chunks[2]!.body).toHaveLength(0);

  const raster = inflateStored(chunks[1]!.body);
  const bytesPerRow = Math.ceil(width / 8);

  expect(raster).toHaveLength((bytesPerRow + 1) * height);

  const dark: boolean[] = [];

  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (bytesPerRow + 1);

    expect(raster[rowStart]).toBe(0);

    for (let x = 0; x < width; x += 1) {
      const byte = raster[rowStart + 1 + (x >> 3)]!;
      dark.push((byte & (0x80 >> (x & 7))) === 0);
    }
  }

  return { width, height, dark };
};

const sameAs = (bitmap: LabelBitmap, decoded: Decoded): void => {
  expect([decoded.width, decoded.height]).toEqual([bitmap.width, bitmap.height]);

  for (let y = 0; y < bitmap.height; y += 1) {
    for (let x = 0; x < bitmap.width; x += 1) {
      expect(decoded.dark[y * bitmap.width + x]).toBe(readDot(bitmap, x, y));
    }
  }
};

describe('PNG 조립', () => {
  it('되읽은 화소가 점판과 한 칸씩 같다', () => {
    const bitmap = createBitmap(16, 5);
    fillRect(bitmap, 0, 0, 16, 1);
    fillRect(bitmap, 3, 2, 2, 2);
    fillRect(bitmap, 15, 4, 1, 1);

    sameAs(bitmap, decode(toPng(bitmap)));
  });

  it('온통 흰 판도 온통 희게 되읽힌다', () => {
    const bitmap = createBitmap(9, 3);
    const decoded = decode(toPng(bitmap));

    expect(decoded.dark.filter(Boolean)).toHaveLength(0);
  });

  it('폭이 8 의 배수가 아니어도 줄 끝이 새지 않는다', () => {
    const bitmap = createBitmap(11, 2);
    fillRect(bitmap, 10, 0, 1, 1);

    const decoded = decode(toPng(bitmap));

    sameAs(bitmap, decoded);
    expect(decoded.dark.filter(Boolean)).toHaveLength(1);
  });

  it('저장 블록 상한을 넘는 판도 이어 붙여 되읽힌다', () => {
    const bitmap = createBitmap(800, 700);
    expect((Math.ceil(800 / 8) + 1) * 700).toBeGreaterThan(0xffff);

    fillRect(bitmap, 0, 0, 800, 1);
    fillRect(bitmap, 799, 699, 1, 1);
    fillRect(bitmap, 400, 350, 3, 3);

    const decoded = decode(toPng(bitmap));

    expect([decoded.width, decoded.height]).toEqual([800, 700]);
    expect(decoded.dark.filter(Boolean)).toHaveLength(800 + 1 + 9);
    expect(decoded.dark[0]).toBe(true);
    expect(decoded.dark[700 * 800 - 1]).toBe(true);
  });

  it('바이트 배열은 제 버퍼를 갖는다 — Blob 에 그대로 실린다', () => {
    const bytes = toPng(createBitmap(8, 1));

    expect(bytes.byteOffset).toBe(0);
    expect(bytes.buffer.byteLength).toBe(bytes.length);
  });
});
