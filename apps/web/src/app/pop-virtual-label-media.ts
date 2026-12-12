import {
  isInLabelMediaRange,
  type LabelMediaShell,
  type LabelMediaState,
  type LabelSettings,
  type LabelSize,
} from '../patterns/pop-label-media';

const BASE = {
  widthMm: 100,
  heightMm: 60,
  kind: 'gap',
  gapMm: 2,
  offsetMm: 0,
  speed: 4,
  density: 8,
  linerWidthMm: null,
} as const;

export const VIRTUAL_LABEL_MEDIA_KEY = 'omf.pop.dev.labelMedia';

export interface VirtualLabelMediaOptions {
  okName: string;
  offName: string;
  driver: LabelSize | null;
  storage: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
}

const parseSettings = (value: unknown): LabelSettings | null => {
  if (typeof value !== 'object' || value === null) return null;

  const raw = value as Partial<Record<keyof LabelSettings, unknown>>;
  const num = (field: Parameters<typeof isInLabelMediaRange>[0], v: unknown): v is number =>
    typeof v === 'number' && isInLabelMediaRange(field, v);

  let size: LabelSize | null = null;
  if (raw.size !== null) {
    const s = raw.size as Partial<Record<keyof LabelSize, unknown>> | undefined;
    if (typeof s !== 'object' || !num('widthMm', s.widthMm) || !num('heightMm', s.heightMm)) {
      return null;
    }
    size = { widthMm: s.widthMm, heightMm: s.heightMm };
  }

  if (raw.kind !== 'gap' && raw.kind !== 'bline' && raw.kind !== 'continuous') return null;
  if (
    !num('gapMm', raw.gapMm) ||
    !num('offsetMm', raw.offsetMm) ||
    !num('speed', raw.speed) ||
    !num('density', raw.density)
  ) {
    return null;
  }

  let liner: number | null = null;
  if (size !== null && raw.linerWidthMm !== null && raw.linerWidthMm !== undefined) {
    if (!num('linerWidthMm', raw.linerWidthMm) || raw.linerWidthMm < size.widthMm) return null;
    liner = raw.linerWidthMm;
  }

  return {
    size,
    kind: raw.kind,
    gapMm: raw.gapMm,
    offsetMm: raw.offsetMm,
    speed: raw.speed,
    density: raw.density,
    linerWidthMm: liner,
  };
};

export const createVirtualLabelMedia = ({
  okName,
  offName,
  driver,
  storage,
}: VirtualLabelMediaOptions): LabelMediaShell => {
  const memory = new Map<string, LabelSettings | null>();
  const keyOf = (printer: string): string => `${VIRTUAL_LABEL_MEDIA_KEY}.${printer}`;

  const reachable = (printerName?: string): string => {
    const to = printerName ?? okName;
    if (to === offName) throw new Error('가상 프린터 2가 꺼져 있어 응답하지 않습니다.');
    if (to !== okName) throw new Error(`가상 프린터 「${to}」를 찾을 수 없습니다.`);
    return to;
  };

  const readSaved = (printer: string): LabelSettings | null => {
    try {
      const raw = storage().getItem(keyOf(printer));
      return raw === null ? null : parseSettings(JSON.parse(raw));
    } catch {
      return memory.get(printer) ?? null;
    }
  };

  const writeSaved = (printer: string, settings: LabelSettings | null): void => {
    memory.set(printer, settings);
    try {
      if (settings === null) storage().removeItem(keyOf(printer));
      else storage().setItem(keyOf(printer), JSON.stringify(settings));
    } catch {
    }
  };

  const stateOf = (printer: string): LabelMediaState => {
    const saved = readSaved(printer);
    const rest =
      saved === null
        ? BASE
        : {
            ...BASE,
            kind: saved.kind,
            gapMm: saved.gapMm,
            offsetMm: saved.offsetMm,
            speed: saved.speed,
            density: saved.density,
          };

    if (saved?.size != null) {
      return {
        printer,
        hasPrinter: true,
        media: { ...rest, ...saved.size, linerWidthMm: saved.linerWidthMm },
        sizeSource: 'saved',
        driver,
        saved,
        envPinned: false,
      };
    }

    return {
      printer,
      hasPrinter: true,
      media: driver === null ? rest : { ...rest, ...driver },
      sizeSource: driver === null ? 'default' : 'driver',
      driver,
      saved,
      envPinned: false,
    };
  };

  return {
    read: async (printerName) => stateOf(reachable(printerName)),
    save: async (settings, printerName) => {
      const printer = reachable(printerName);
      const parsed = settings === null ? null : parseSettings(settings);
      if (settings !== null && parsed === null) {
        throw new Error('라벨지 설정 값이 범위를 벗어났습니다.');
      }
      writeSaved(printer, parsed);
      return stateOf(printer);
    },
    calibrate: async (printerName) => {
      reachable(printerName);
    },
  };
};

export type VirtualLabelMedia = LabelMediaState['media'];

const sizeLine = (media: VirtualLabelMedia): string =>
  `SIZE ${String(media.linerWidthMm ?? media.widthMm)} mm,${String(media.heightMm)} mm`;

const separator = (media: VirtualLabelMedia): string => {
  if (media.kind === 'bline') return `BLINE ${String(media.gapMm)} mm,${String(media.offsetMm)} mm`;
  if (media.kind === 'continuous') return 'GAP 0 mm,0 mm';

  return `GAP ${String(media.gapMm)} mm,${String(media.offsetMm)} mm`;
};

const MEDIA_HEADS = ['SIZE ', 'GAP ', 'BLINE ', 'REFERENCE ', 'SPEED ', 'DENSITY ', 'DIRECTION '];

export const applyVirtualLabelMedia = (commands: string, media: VirtualLabelMedia): string => {
  const body = commands.split(/\r?\n/u).filter((line) => {
    const head = line.trim().toUpperCase();

    return !MEDIA_HEADS.some((prefix) => head.startsWith(prefix));
  });

  const header = [
    sizeLine(media),
    separator(media),
    `SPEED ${String(media.speed)}`,
    `DENSITY ${String(media.density)}`,
    'DIRECTION 1',
    'REFERENCE 0,0',
  ];

  const isStart = (line: string): boolean => line.trim().toUpperCase() === 'CLS';

  if (!body.some(isStart)) return [...header, ...body].join('\r\n');

  return body.flatMap((line) => (isStart(line) ? [...header, line] : [line])).join('\r\n');
};
