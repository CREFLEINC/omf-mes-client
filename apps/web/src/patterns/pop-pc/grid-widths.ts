export const COLUMN_MIN = 28;
export const COLUMN_MAX = 960;
export const FLEX_MIN = 120;

export interface SavedWidths {
  dragged: Readonly<Record<string, number>>;
  held: Readonly<Record<string, number>>;
}

export interface ColumnNeed {
  key: string;
  base: number | undefined;
  content: number;
  isControl: boolean;
  cutTo?: number;
}

export const NO_SAVED: SavedWidths = { dragged: {}, held: {} };

export const clampWidth = (width: number): number =>
  Math.round(Math.min(COLUMN_MAX, Math.max(COLUMN_MIN, width)));

const share = (widths: number[], targets: readonly number[], extra: number, isEven: boolean) => {
  const sum = targets.reduce((total, index) => total + (widths[index] ?? 0), 0);
  let left = extra;

  targets.forEach((index, order) => {
    const width = widths[index] ?? 0;
    const part =
      order === targets.length - 1
        ? left
        : Math.min(left, Math.floor(extra * (isEven ? 1 / targets.length : width / sum)));
    widths[index] = width + part;
    left -= part;
  });
};

const cutFromLast = (
  widths: number[],
  floors: readonly (number | undefined)[],
  over: number,
): void => {
  let left = over;

  for (let index = widths.length - 1; index >= 0 && left > 0; index -= 1) {
    const width = widths[index] ?? 0;
    const cut = Math.min(left, Math.max(0, width - (floors[index] ?? width)));
    widths[index] = width - cut;
    left -= cut;
  }
};

export const gridWidths = (
  needs: readonly ColumnNeed[],
  { dragged, held }: SavedWidths,
  available: number,
): number[] => {
  const widths = needs.map(
    ({ key, base, content, cutTo }) =>
      dragged[key] ??
      (cutTo === undefined ? undefined : held[key]) ??
      Math.max(held[key] ?? base ?? FLEX_MIN, Math.ceil(content)),
  );
  const isFree = ({ key }: ColumnNeed): boolean =>
    dragged[key] === undefined && held[key] === undefined;
  const extra = available - widths.reduce((total, width) => total + width, 0);
  if (available <= 0 || extra === 0) return widths;

  if (extra < 0) {
    const spares = needs.map(({ key, content, isControl }, index) =>
      isControl || dragged[key] !== undefined || held[key] !== undefined
        ? 0
        : Math.max(0, (widths[index] ?? 0) - Math.max(COLUMN_MIN, Math.ceil(content))),
    );
    const spare = spares.reduce((total, width) => total + width, 0);
    const ratio = spare === 0 ? 0 : Math.min(1, -extra / spare);

    const shrunk = widths.map((width, index) => width - Math.ceil((spares[index] ?? 0) * ratio));
    const left = available - shrunk.reduce((total, width) => total + width, 0);
    const widest = spares.indexOf(Math.max(...spares));
    if (left > 0) shrunk[widest] = (shrunk[widest] ?? 0) + left;
    cutFromLast(
      shrunk,
      needs.map((need) => (isFree(need) ? need.cutTo : undefined)),
      -left,
    );

    return shrunk;
  }

  const hasFlex = needs.some(({ base }) => base === undefined);
  const targets = needs.flatMap((need, index) =>
    isFree(need) && (hasFlex ? need.base === undefined : !need.isControl) ? [index] : [],
  );
  share(widths, targets, extra, hasFlex);

  return widths;
};

export const holdOthers = (
  needs: readonly ColumnNeed[],
  { dragged, held }: SavedWidths,
  drawn: readonly number[],
): SavedWidths => ({
  dragged,
  held: {
    ...held,
    ...Object.fromEntries(
      needs.flatMap(({ key }, index) => {
        const width = drawn[index];

        return width === undefined || dragged[key] !== undefined ? [] : [[key, width]];
      }),
    ),
  },
});

const without = (
  widths: Readonly<Record<string, number>>,
  key: string,
): Readonly<Record<string, number>> =>
  Object.fromEntries(Object.entries(widths).filter(([each]) => each !== key));

export const releaseColumn = (saved: SavedWidths, key: string): SavedWidths => {
  const dragged = without(saved.dragged, key);

  return Object.keys(dragged).length === 0 ? NO_SAVED : { dragged, held: without(saved.held, key) };
};

const widthsIn = (value: unknown): Readonly<Record<string, number>> =>
  typeof value !== 'object' || value === null
    ? {}
    : Object.fromEntries(
        Object.entries(value)
          .filter((entry): entry is [string, number] => Number.isFinite(entry[1]))
          .map(([key, width]) => [key, clampWidth(width)]),
      );

export const parseSaved = (text: string | null): SavedWidths => {
  try {
    const raw = JSON.parse(text ?? '{}') as Partial<Record<keyof SavedWidths, unknown>> | null;

    return { dragged: widthsIn(raw?.dragged), held: widthsIn(raw?.held) };
  } catch {
    return NO_SAVED;
  }
};
