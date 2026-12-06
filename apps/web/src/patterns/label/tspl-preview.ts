/**
 * 라벨 명령(TSPL)을 **그림으로 푼다** — POP 이 프린터로 보낼 바이트를 그대로 읽어 같은 자리에 그린다.
 *
 * ⭐ **왜 있는가.** 위치 라벨 양식은 POP 것 하나로 정했다(사용자 결정 2026-12-03). 관리웹 창고 · Location 은
 *    라벨 프린터로 명령을 보낼 통로가 없어 그림을 브라우저 인쇄로 찍는다 — 그 그림을 서버에 따로 그리게 하면
 *    양식이 다시 둘로 갈린다. 그래서 **POP 과 같은 명령**을 짜서 여기서 그림으로 바꾼다.
 *
 * ⚠ 글자 모양만 다르다 — 프린터 내장 글꼴(`"0"`) 대신 굵은 좁은 고딕으로 그린다. 줄 자리 · 크기 · QR 자리와
 *   그림으로 보낸 줄(`BITMAP`, 한글 등)은 명령 그대로다.
 *
 * ⛔ 이 파일은 라벨 종류를 모른다. 읽는 명령은 우리 라벨이 쓰는 다섯(`SIZE` · `TEXT` · `BAR` · `QRCODE` · `BITMAP`)뿐이고,
 *    나머지 줄은 건너뛴다.
 */
import { encodeQr } from '@omf-mes/ui';

/** 203 dpi — `geometry` 와 같은 자. */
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

/**
 * 명령 바이트를 줄로 읽는다. `BITMAP` 은 머리 뒤에 적힌 길이만큼 바이너리가 붙는다 — 줄바꿈으로 가르지 않는다
 * (셸 `label-media` 의 `splitLabelCommands` 와 같은 규약).
 */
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

/** 내장 글꼴 `"0"` 에 가까운 굵은 좁은 고딕. */
const PRINTER_FONT = '"Arial Narrow", "Roboto Condensed", "Helvetica Neue", Arial, sans-serif';

/**
 * 명령을 PNG 주소(`data:`)로 그린다 — **흑백 두 값**이라 감열 인쇄와 같은 모양이 된다.
 * Canvas 가 없는 곳(시험 환경)이면 `null`.
 *
 * ⚠ 글줄 폭은 프린터가 쓰는 어림(글자당 point × 0.5 를 203 dpi 로)을 넘지 않게 눌러 그린다 — 글꼴이 넓어도
 *   QR 위로 넘치지 않는다.
 */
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
      /* 비트 0 이 검은 점(`tspl-bitmap`). */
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

/** 명령이 적은 라벨지 크기(mm) — 브라우저 인쇄의 `@page` 크기로 쓴다. 없으면 `null`. */
export const tsplPaperMm = (bytes: Uint8Array): { widthMm: number; heightMm: number } | null => {
  const head = latin1(bytes, 0, Math.min(bytes.length, 64));
  const size = /SIZE ([\d.]+) mm,([\d.]+) mm/u.exec(head);

  return size === null ? null : { widthMm: Number(size[1]), heightMm: Number(size[2]) };
};
