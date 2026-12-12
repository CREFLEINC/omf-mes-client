const STORED_SCALE = 1e6;

export const exactQty = (compute: (scale: (value: number) => number) => number): number =>
  compute((value) => Math.round(value * STORED_SCALE)) / STORED_SCALE;
