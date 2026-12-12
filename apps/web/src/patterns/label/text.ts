
import { GLYPH_H, createBitmap, drawText, fitText, textDots, type LabelBitmap } from './bitmap';

const DEFAULT_THRESHOLD = 96;

const fontSizeOf = (scale: number): number => GLYPH_H * scale;

const RASTER_HEIGHT_RATIO = 1.4;

const FONT_FAMILY = 'sans-serif';

interface TextMetricsLike {
  width: number;
  actualBoundingBoxAscent?: number;
  actualBoundingBoxDescent?: number;
  fontBoundingBoxAscent?: number;
}

interface TextContext {
  measureText: (text: string) => TextMetricsLike;
  fillText: (text: string, x: number, y: number) => void;
  getImageData: (x: number, y: number, width: number, height: number) => { data: Uint8ClampedArray };
  clearRect: (x: number, y: number, width: number, height: number) => void;
  font: string;
  textBaseline: string;
  fillStyle: string;
}

interface TextCanvas {
  width: number;
  height: number;
  context: TextContext;
}

const openCanvas = (width: number, height: number): TextCanvas | null => {
  const factory = (globalThis as { OffscreenCanvas?: new (w: number, h: number) => unknown })
    .OffscreenCanvas;

  if (factory === undefined) return null;

  try {
    const sized = new factory(width, height) as {
      width: number;
      height: number;
      getContext: (kind: string) => unknown;
    };
    sized.width = width;
    sized.height = height;

    const context = sized.getContext('2d') as TextContext | null;

    if (
      context === null ||
      typeof context.fillText !== 'function' ||
      typeof context.getImageData !== 'function' ||
      typeof context.measureText !== 'function'
    ) {
      return null;
    }

    return { width, height, context };
  } catch {
    return null;
  }
};

export const hasTextCanvas = (): boolean => openCanvas(1, 1) !== null;

export const toDots = (
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  threshold = DEFAULT_THRESHOLD,
): LabelBitmap => {
  const bitmap = createBitmap(width, height);

  for (let index = 0; index < width * height; index += 1) {
    const alpha = rgba[index * 4 + 3] ?? 0;

    if (alpha >= threshold) bitmap.dots[index] = true;
  }

  return bitmap;
};

export const blit = (target: LabelBitmap, source: LabelBitmap, x: number, y: number): void => {
  for (let sy = 0; sy < source.height; sy += 1) {
    for (let sx = 0; sx < source.width; sx += 1) {
      if (source.dots[sy * source.width + sx] !== true) continue;

      const tx = x + sx;
      const ty = y + sy;

      if (tx < 0 || ty < 0 || tx >= target.width || ty >= target.height) continue;

      target.dots[ty * target.width + tx] = true;
    }
  }
};

export type LabelTextRaster = LabelBitmap & { rise: number };

export const headroomOf = (metrics: TextMetricsLike): number =>
  Math.ceil(Math.max(0, metrics.actualBoundingBoxAscent ?? 0, metrics.fontBoundingBoxAscent ?? 0)) +
  1;

export const rasterizeTextWithFont = (
  text: string,
  fontPx: number,
  family: string,
  headroom = false,
): LabelTextRaster | null => {
  if (text === '') return { ...createBitmap(0, 0), rise: 0 };

  const probe = openCanvas(1, Math.ceil(fontPx * RASTER_HEIGHT_RATIO));

  if (probe === null) return null;

  probe.context.font = `${String(fontPx)}px ${family}`;
  probe.context.textBaseline = 'top';
  const metrics = probe.context.measureText(text);
  const width = Math.ceil(metrics.width);
  const rise = headroom ? headroomOf(metrics) : 0;
  const height =
    rise +
    Math.ceil(
      Math.max(
        fontPx * RASTER_HEIGHT_RATIO,
        headroom ? (metrics.actualBoundingBoxDescent ?? 0) + 1 : 0,
      ),
    );

  if (width <= 0) return { ...createBitmap(0, 0), rise: 0 };

  const canvas = openCanvas(width, height);

  if (canvas === null) return null;

  canvas.context.clearRect(0, 0, width, height);
  canvas.context.font = `${String(fontPx)}px ${family}`;
  canvas.context.textBaseline = 'top';
  canvas.context.fillStyle = '#000';
  canvas.context.fillText(text, 0, rise);

  return { ...toDots(canvas.context.getImageData(0, 0, width, height).data, width, height), rise };
};

export const rasterizeText = (text: string, scale: number): LabelBitmap | null =>
  rasterizeTextWithFont(text, fontSizeOf(scale), FONT_FAMILY);

const MISSING_GLYPH = String.fromCharCode(0xffff);

export const canDrawGlyph = (probe: string, family: string, fontPx = 24): boolean => {
  const drawn = rasterizeTextWithFont(probe, fontPx, family);
  const missing = rasterizeTextWithFont(MISSING_GLYPH, fontPx, family);

  if (drawn === null || missing === null) return false;
  if (!drawn.dots.some(Boolean)) return false;

  return (
    drawn.width !== missing.width ||
    drawn.height !== missing.height ||
    drawn.dots.some((dot, index) => dot !== missing.dots[index])
  );
};

export const measureLabelText = (text: string, scale: number): number => {
  const raster = rasterizeText(text, scale);

  return raster === null ? textDots(text, scale) : raster.width;
};

export const fitLabelText = (
  text: string,
  available: number,
  maxScale: number,
  minScale = 2,
): { text: string; scale: number } => {
  if (!hasTextCanvas()) return fitText(text, available, maxScale, minScale);

  for (let scale = maxScale; scale >= minScale; scale -= 1) {
    if (measureLabelText(text, scale) <= available) return { text, scale };
  }

  for (let length = text.length - 1; length > 0; length -= 1) {
    const cut = `${text.slice(0, length)}~`;

    if (measureLabelText(cut, minScale) <= available) return { text: cut, scale: minScale };
  }

  return { text: '', scale: minScale };
};

export const drawLabelText = (
  bitmap: LabelBitmap,
  text: string,
  x: number,
  y: number,
  scale: number,
): void => {
  const raster = rasterizeText(text, scale);

  if (raster === null) {
    drawText(bitmap, text, x, y, scale);

    return;
  }

  blit(bitmap, raster, x, y);
};
