
export const DPI = 203;

export const mm = (value: number): number => Math.round((value / 25.4) * DPI);

export const LABEL_WIDTH = mm(80);
export const LABEL_HEIGHT = mm(30);
