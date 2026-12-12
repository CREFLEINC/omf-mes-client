
export type LabelMediaKind = 'gap' | 'bline' | 'continuous';

export interface LabelSize {
  widthMm: number;
  heightMm: number;
}

export interface LabelSettings {
  size: LabelSize | null;
  kind: LabelMediaKind;
  gapMm: number;
  offsetMm: number;
  speed: number;
  density: number;
  linerWidthMm: number | null;
}

export type LabelSizeSource = 'saved' | 'env' | 'driver' | 'label' | 'default';

export interface LabelMediaState {
  printer: string | null;
  hasPrinter: boolean;
  media: LabelSize & Omit<LabelSettings, 'size'>;
  sizeSource: LabelSizeSource;
  driver: LabelSize | null;
  saved: LabelSettings | null;
  envPinned: boolean;
}

export interface LabelMediaShell {
  read: (printerName?: string) => Promise<LabelMediaState>;
  save: (settings: LabelSettings | null, printerName?: string) => Promise<LabelMediaState>;
  calibrate: (printerName?: string) => Promise<void>;
}

export const LABEL_MEDIA_LIMITS = {
  widthMm: { min: 10, max: 120 },
  heightMm: { min: 5, max: 300 },
  gapMm: { min: 0, max: 20 },
  offsetMm: { min: 0, max: 20 },
  speed: { min: 1, max: 6 },
  density: { min: 0, max: 15 },
  linerWidthMm: { min: 10, max: 120 },
} as const;

export type LabelMediaField = keyof typeof LABEL_MEDIA_LIMITS;

export const LABEL_SIZE_PRESETS: readonly LabelSize[] = [
  { widthMm: 100, heightMm: 100 },
  { widthMm: 100, heightMm: 50 },
  { widthMm: 50, heightMm: 30 },
];

interface ShellCarrier {
  pop?: { labelMedia?: Partial<LabelMediaShell> };
}

export const labelMediaShell = (): LabelMediaShell | null => {
  const shell = (globalThis as unknown as ShellCarrier).pop?.labelMedia;

  return typeof shell?.read === 'function' &&
    typeof shell.save === 'function' &&
    typeof shell.calibrate === 'function'
    ? (shell as LabelMediaShell)
    : null;
};

export const isInLabelMediaRange = (field: LabelMediaField, value: number): boolean =>
  Number.isFinite(value) &&
  value >= LABEL_MEDIA_LIMITS[field].min &&
  value <= LABEL_MEDIA_LIMITS[field].max;
