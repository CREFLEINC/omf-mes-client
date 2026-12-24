import { encodeQr } from '@omf-mes/ui';

const DPI = 203;

export type TsplCommand =
  | { kind: 'size'; widthDots: number; heightDots: number }
  | { kind: 'text'; x: number; y: number; point: number; content: string }
  | { kind: 'bar'; x: number; y: number; width: number; height: number }
  | { kind: 'qr'; x: number; y: number; cell: number; content: string }
  | { kind: 'bitmap'; x: number; y: number; rowBytes: number; height: number; data: Uint8Array };

const unescape = (value: string): string => value.replace(/\\(.)/gu, '$1');

const BITMAP_HEAD = /^BITMAP (\d+),(\d+),(\d+),(\d+),\d+,/u;
const SIZE = /^SIZE ([\d.]+) mm,([\d.]+) mm$/u;
const TEXT = /^TEXT (\d+),(\d+),"[^"]*",\d+,(\d+),\d+,(?:\d+,)?"((?:[^"\\]|\\.)*)"$/u;
const BAR = /^BAR (\d+),(\d+),(\d+),(\d+)$/u;
const QRCODE = /^QRCODE (\d+),(\d+),\w,(\d+),\w,\d+,\w+,(?:\w+,)?"((?:[^"\\]|\\.)*)"$/u;

const latin1 = (bytes: Uint8Array, from: number, to: number): string =>
  String.fromCharCode(...bytes.subarray(from, to));

export const parseTspl = (bytes: Uint8Array): TsplCommand[] => {
  const commands: TsplCommand[] = [];
  let cursor = 0;

  while (cursor < bytes.length) {
    const bitmap = BITMAP_HEAD.exec(latin1(bytes, cursor, Math.min(bytes.length, cursor + 64)));

    if (bitmap !== null) {
      const [head, x, y, rowBytes, height] = bitmap;
      const start = cursor + head.length;
      const length = Number(rowBytes) * Number(height);

      commands.push({
        kind: 'bitmap',
        x: Number(x),
        y: Number(y),
        rowBytes: Number(rowBytes),
        height: Number(height),
        data: bytes.slice(start, start + length),
      });
      cursor = start + length;
      if (bytes[cursor] === 0x0d && bytes[cursor + 1] === 0x0a) cursor += 2;
      continue;
    }

    let end = cursor;

    while (end < bytes.length && bytes[end] !== 0x0a) end += 1;

    const line = latin1(bytes, cursor, end).replace(/\r$/u, '');
    cursor = end + 1;

    const size = SIZE.exec(line);
    const text = TEXT.exec(line);
    const qr = QRCODE.exec(line);
    const bar = BAR.exec(line);

    if (bar !== null) {
      commands.push({
        kind: 'bar',
        x: Number(bar[1]),
        y: Number(bar[2]),
        width: Number(bar[3]),
        height: Number(bar[4]),
      });
    } else if (size !== null) {
      commands.push({
        kind: 'size',
        widthDots: Math.round((Number(size[1]) / 25.4) * DPI),
        heightDots: Math.round((Number(size[2]) / 25.4) * DPI),
      });
    } else if (text !== null) {
      commands.push({
        kind: 'text',
        x: Number(text[1]),
        y: Number(text[2]),
        point: Number(text[3]),
        content: unescape(text[4] ?? ''),
      });
    } else if (qr !== null) {
      commands.push({
        kind: 'qr',
        x: Number(qr[1]),
        y: Number(qr[2]),
        cell: Number(qr[3]),
        content: unescape(qr[4] ?? ''),
      });
    }
  }

  return commands;
};

export const PRINTER_FONT =
  '"Arial Narrow", "Roboto Condensed", "Helvetica Neue", Arial, sans-serif';

export const renderTsplPreview = (bytes: Uint8Array): string | null => {
  const commands = parseTspl(bytes);
  const size = commands.find((command) => command.kind === 'size');

  if (size?.kind !== 'size') return null;

  const canvas = typeof document === 'undefined' ? null : document.createElement('canvas');
  const context = canvas?.getContext('2d') ?? null;

  if (canvas === null || context === null) return null;

  canvas.width = size.widthDots;
  canvas.height = size.heightDots;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#000';
  context.textBaseline = 'top';

  for (const command of commands) {
    if (command.kind === 'text') {
      const px = command.point * (DPI / 72);

      context.font = `bold ${String(px)}px ${PRINTER_FONT}`;
      context.fillText(command.content, command.x, command.y, command.content.length * px * 0.5);
    } else if (command.kind === 'bar') {
      context.fillRect(command.x, command.y, command.width, command.height);
    } else if (command.kind === 'qr') {
      const { modules } = encodeQr(command.content);

      modules.forEach((row, rowIndex) => {
        row.forEach((on, columnIndex) => {
          if (on) {
            context.fillRect(
              command.x + columnIndex * command.cell,
              command.y + rowIndex * command.cell,
              command.cell,
              command.cell,
            );
          }
        });
      });
    } else if (command.kind === 'bitmap') {
      for (let y = 0; y < command.height; y += 1) {
        for (let x = 0; x < command.rowBytes * 8; x += 1) {
          const byte = command.data[y * command.rowBytes + (x >> 3)] ?? 0xff;

          if ((byte & (0x80 >> (x & 7))) === 0)
            context.fillRect(command.x + x, command.y + y, 1, 1);
        }
      }
    }
  }

  const image = context.getImageData(0, 0, canvas.width, canvas.height);

  for (let index = 0; index < image.data.length; index += 4) {
    const value = (image.data[index] ?? 255) < 140 ? 0 : 255;

    image.data[index] = value;
    image.data[index + 1] = value;
    image.data[index + 2] = value;
  }
  context.putImageData(image, 0, 0);

  return canvas.toDataURL('image/png');
};

export const tsplPaperMm = (bytes: Uint8Array): { widthMm: number; heightMm: number } | null => {
  const head = latin1(bytes, 0, Math.min(bytes.length, 64));
  const size = /SIZE ([\d.]+) mm,([\d.]+) mm/u.exec(head);

  return size === null ? null : { widthMm: Number(size[1]), heightMm: Number(size[2]) };
};
