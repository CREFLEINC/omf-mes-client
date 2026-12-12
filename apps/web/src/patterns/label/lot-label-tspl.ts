
import type { LabelBitmap } from './bitmap';
import { canDrawGlyph, rasterizeTextWithFont } from './text';

const dots = (millimetres: number): number => Math.round((millimetres / 25.4) * 203);

const MARGIN = dots(4);

const LEFT = MARGIN;
const RIGHT = MARGIN;

const SHIFT_UP = dots(2);
const TOP = MARGIN - SHIFT_UP;
const BOTTOM = MARGIN + SHIFT_UP;

export const LABEL_MARGIN = { left: LEFT, right: RIGHT, top: TOP, bottom: BOTTOM } as const;

export const qrModules = (content: string): number => {
  const capacities = [14, 26, 42, 62, 84, 106];
  const index = capacities.findIndex((capacity) => content.length <= capacity);
  const version = index === -1 ? capacities.length + 1 : index + 1;

  return 17 + version * 4;
};

export const escapeTspl = (value: string): string =>
  value
    .replace(/[^\x20-\x7e]/gu, '?')
    .replace(/\\/gu, '\\\\')
    .replace(/"/gu, '\\"');

export type LotLabelRasterizer = (
  text: string,
  fontPx: number,
) => (LabelBitmap & { rise?: number }) | null;

export const HANGUL_FONT_FAMILY =
  '"Malgun Gothic", "맑은 고딕", "Apple SD Gothic Neo", "Noto Sans CJK KR", "Noto Sans KR", sans-serif';

export const canDrawHangul = (): boolean => canDrawGlyph('가', HANGUL_FONT_FAMILY);

export const rasterizeHangul: LotLabelRasterizer = (content, fontPx) =>
  rasterizeTextWithFont(content, fontPx, HANGUL_FONT_FAMILY, true);
