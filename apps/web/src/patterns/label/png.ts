
import type { LabelBitmap } from './bitmap';

const CRC_TABLE = ((): Uint32Array => {
  const table = new Uint32Array(256);

  for (let index = 0; index < 256; index += 1) {
    let value = index;

    for (let bit = 0; bit < 8; bit += 1) {
      value = (value & 1) === 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }

    table[index] = value >>> 0;
  }

  return table;
})();

const crc32 = (bytes: Uint8Array): number => {
  let crc = 0xffffffff;

  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8);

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

const uint32 = (value: number): Uint8Array =>
  new Uint8Array([(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff]);

const concat = (parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> => {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;

  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }

  return out;
};

const chunk = (name: string, body: Uint8Array): Uint8Array => {
  const named = concat([new TextEncoder().encode(name), body]);

  return concat([uint32(body.length), named, uint32(crc32(named))]);
};

const STORED_BLOCK_MAX = 0xffff;

const zlibStored = (data: Uint8Array): Uint8Array => {
  const parts: Uint8Array[] = [new Uint8Array([0x78, 0x01])];

  for (let offset = 0; offset < data.length || offset === 0; offset += STORED_BLOCK_MAX) {
    const slice = data.subarray(offset, offset + STORED_BLOCK_MAX);
    const isLast = offset + STORED_BLOCK_MAX >= data.length;
    const length = slice.length;

    parts.push(
      new Uint8Array([
        isLast ? 1 : 0,
        length & 0xff,
        (length >>> 8) & 0xff,
        ~length & 0xff,
        (~length >>> 8) & 0xff,
      ]),
      slice,
    );

    if (isLast) break;
  }

  parts.push(uint32(adler32(data)));

  return concat(parts);
};

const PNG_SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const toRaster = (bitmap: LabelBitmap): Uint8Array => {
  const bytesPerRow = Math.ceil(bitmap.width / 8);
  const raster = new Uint8Array((bytesPerRow + 1) * bitmap.height);

  for (let y = 0; y < bitmap.height; y += 1) {
    const rowStart = y * (bytesPerRow + 1);
    raster[rowStart] = 0;

    for (let x = 0; x < bitmap.width; x += 1) {
      if (bitmap.dots[y * bitmap.width + x] === true) continue;

      const index = rowStart + 1 + (x >> 3);
      raster[index] = (raster[index] ?? 0) | (0x80 >> (x & 7));
    }
  }

  return raster;
};

export const toPng = (bitmap: LabelBitmap): Uint8Array<ArrayBuffer> => {
  const header = concat([
    uint32(bitmap.width),
    uint32(bitmap.height),
    new Uint8Array([1, 0, 0, 0, 0]),
  ]);

  return concat([
    PNG_SIGNATURE,
    chunk('IHDR', header),
    chunk('IDAT', zlibStored(toRaster(bitmap))),
    chunk('IEND', new Uint8Array(0)),
  ]);
};
