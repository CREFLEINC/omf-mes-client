
export const GLYPH_W = 5;
export const GLYPH_H = 7;
export const GLYPH_GAP = 1;

const GLYPHS: Record<string, string> = {
  A: '.###.|#...#|#...#|#####|#...#|#...#|#...#',
  B: '####.|#...#|#...#|####.|#...#|#...#|####.',
  C: '.###.|#...#|#....|#....|#....|#...#|.###.',
  D: '####.|#...#|#...#|#...#|#...#|#...#|####.',
  E: '#####|#....|#....|####.|#....|#....|#####',
  F: '#####|#....|#....|####.|#....|#....|#....',
  G: '.###.|#...#|#....|#..##|#...#|#...#|.###.',
  H: '#...#|#...#|#...#|#####|#...#|#...#|#...#',
  I: '#####|..#..|..#..|..#..|..#..|..#..|#####',
  J: '..###|...#.|...#.|...#.|...#.|#..#.|.##..',
  K: '#...#|#..#.|#.#..|##...|#.#..|#..#.|#...#',
  L: '#....|#....|#....|#....|#....|#....|#####',
  M: '#...#|##.##|#.#.#|#...#|#...#|#...#|#...#',
  N: '#...#|##..#|#.#.#|#..##|#...#|#...#|#...#',
  O: '.###.|#...#|#...#|#...#|#...#|#...#|.###.',
  P: '####.|#...#|#...#|####.|#....|#....|#....',
  Q: '.###.|#...#|#...#|#...#|#.#.#|#..#.|.##.#',
  R: '####.|#...#|#...#|####.|#.#..|#..#.|#...#',
  S: '.####|#....|#....|.###.|....#|....#|####.',
  T: '#####|..#..|..#..|..#..|..#..|..#..|..#..',
  U: '#...#|#...#|#...#|#...#|#...#|#...#|.###.',
  V: '#...#|#...#|#...#|#...#|#...#|.#.#.|..#..',
  W: '#...#|#...#|#...#|#...#|#.#.#|##.##|#...#',
  X: '#...#|#...#|.#.#.|..#..|.#.#.|#...#|#...#',
  Y: '#...#|#...#|.#.#.|..#..|..#..|..#..|..#..',
  Z: '#####|....#|...#.|..#..|.#...|#....|#####',
  '0': '.###.|#...#|#..##|#.#.#|##..#|#...#|.###.',
  '1': '..#..|.##..|..#..|..#..|..#..|..#..|.###.',
  '2': '.###.|#...#|....#|...#.|..#..|.#...|#####',
  '3': '#####|...#.|..#..|...#.|....#|#...#|.###.',
  '4': '...#.|..##.|.#.#.|#..#.|#####|...#.|...#.',
  '5': '#####|#....|####.|....#|....#|#...#|.###.',
  '6': '..##.|.#...|#....|####.|#...#|#...#|.###.',
  '7': '#####|....#|...#.|..#..|.#...|.#...|.#...',
  '8': '.###.|#...#|#...#|.###.|#...#|#...#|.###.',
  '9': '.###.|#...#|#...#|.####|....#|...#.|.##..',
  ' ': '.....|.....|.....|.....|.....|.....|.....',
  '.': '.....|.....|.....|.....|.....|.##..|.##..',
  ',': '.....|.....|.....|.....|.##..|.##..|.#...',
  ':': '.....|.##..|.##..|.....|.##..|.##..|.....',
  '-': '.....|.....|.....|#####|.....|.....|.....',
  '/': '....#|....#|...#.|..#..|.#...|#....|#....',
  '(': '..##.|.#...|#....|#....|#....|.#...|..##.',
  ')': '.##..|...#.|....#|....#|....#|...#.|.##..',
  '#': '.#.#.|.#.#.|#####|.#.#.|#####|.#.#.|.#.#.',
  '%': '##..#|##.#.|...#.|..#..|.#...|#.##.|#..##',
  '+': '.....|..#..|..#..|#####|..#..|..#..|.....',
  '*': '.....|#.#.#|.###.|#####|.###.|#.#.#|.....',
  _: '.....|.....|.....|.....|.....|.....|#####',
};

const MISSING = '#####|#...#|#.#.#|#...#|#.#.#|#...#|#####';

const glyphRows = (character: string): string[] =>
  (GLYPHS[character.toUpperCase()] ?? MISSING).split('|');

export const textDots = (text: string, scale: number): number =>
  text.length === 0 ? 0 : (text.length * (GLYPH_W + GLYPH_GAP) - GLYPH_GAP) * scale;

export interface LabelBitmap {
  width: number;
  height: number;
  dots: boolean[];
}

export const createBitmap = (width: number, height: number): LabelBitmap => ({
  width,
  height,
  dots: new Array<boolean>(width * height).fill(false),
});

const setDot = (bitmap: LabelBitmap, x: number, y: number): void => {
  if (x < 0 || y < 0 || x >= bitmap.width || y >= bitmap.height) return;

  bitmap.dots[y * bitmap.width + x] = true;
};

export const readDot = (bitmap: LabelBitmap, x: number, y: number): boolean =>
  x < 0 || y < 0 || x >= bitmap.width || y >= bitmap.height
    ? false
    : (bitmap.dots[y * bitmap.width + x] ?? false);

export const fillRect = (
  bitmap: LabelBitmap,
  x: number,
  y: number,
  width: number,
  height: number,
): void => {
  for (let dy = 0; dy < height; dy += 1) {
    for (let dx = 0; dx < width; dx += 1) setDot(bitmap, x + dx, y + dy);
  }
};

export const strokeRect = (
  bitmap: LabelBitmap,
  x: number,
  y: number,
  width: number,
  height: number,
  thickness: number,
): void => {
  fillRect(bitmap, x, y, width, thickness);
  fillRect(bitmap, x, y + height - thickness, width, thickness);
  fillRect(bitmap, x, y, thickness, height);
  fillRect(bitmap, x + width - thickness, y, thickness, height);
};

export const drawText = (
  bitmap: LabelBitmap,
  text: string,
  x: number,
  y: number,
  scale: number,
): void => {
  let cursor = x;

  for (const character of text) {
    const rows = glyphRows(character);

    for (const [rowIndex, row] of rows.entries()) {
      for (let column = 0; column < row.length; column += 1) {
        if (row[column] !== '#') continue;

        fillRect(bitmap, cursor + column * scale, y + rowIndex * scale, scale, scale);
      }
    }

    cursor += (GLYPH_W + GLYPH_GAP) * scale;
  }
};

export const fitText = (
  text: string,
  available: number,
  maxScale: number,
  minScale = 2,
): { text: string; scale: number } => {
  for (let scale = maxScale; scale >= minScale; scale -= 1) {
    if (textDots(text, scale) <= available) return { text, scale };
  }

  const perGlyph = (GLYPH_W + GLYPH_GAP) * minScale;
  const fits = Math.max(0, Math.floor((available + GLYPH_GAP * minScale) / perGlyph));

  return fits <= 1
    ? { text: text.slice(0, Math.max(0, fits)), scale: minScale }
    : { text: `${text.slice(0, fits - 1)}~`, scale: minScale };
};
