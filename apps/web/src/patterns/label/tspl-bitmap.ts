
import type { LabelBitmap } from './bitmap';

const ascii = (text: string): number[] => Array.from(text, (character) => character.charCodeAt(0));

const packBitmap = (bitmap: LabelBitmap): { rowBytes: number; data: Uint8Array } => {
  const rowBytes = Math.ceil(bitmap.width / 8);
  const data = new Uint8Array(rowBytes * bitmap.height).fill(0xff);

  for (let y = 0; y < bitmap.height; y += 1) {
    for (let x = 0; x < bitmap.width; x += 1) {
      if (bitmap.dots[y * bitmap.width + x] !== true) continue;

      const index = y * rowBytes + (x >> 3);
      data[index] = (data[index] ?? 0) & ~(0x80 >> (x & 7));
    }
  }

  return { rowBytes, data };
};

export const tsplBitmapCommand = (bitmap: LabelBitmap, x: number, y: number): Uint8Array => {
  const { rowBytes, data } = packBitmap(bitmap);
  const head = ascii(
    `BITMAP ${String(x)},${String(y)},${String(rowBytes)},${String(bitmap.height)},0,`,
  );
  const bytes = new Uint8Array(head.length + data.length);
  bytes.set(head, 0);
  bytes.set(data, head.length);

  return bytes;
};

export const toTsplBitmap = (bitmap: LabelBitmap): Uint8Array<ArrayBuffer> => {
  const { rowBytes, data } = packBitmap(bitmap);

  const head = ascii(
    [
      `SIZE ${String(Math.round((bitmap.width / 203) * 25.4))} mm,${String(Math.round((bitmap.height / 203) * 25.4))} mm`,
      'GAP 2 mm,0 mm',
      'DIRECTION 1',
      'REFERENCE 0,0',
      'CLS',
      `BITMAP 0,0,${String(rowBytes)},${String(bitmap.height)},0,`,
    ].join('\r\n'),
  );
  const tail = ascii('\r\nPRINT 1,1\r\n');

  const bytes = new Uint8Array(head.length + data.length + tail.length);
  bytes.set(head, 0);
  bytes.set(data, head.length);
  bytes.set(tail, head.length + data.length);

  return bytes;
};
