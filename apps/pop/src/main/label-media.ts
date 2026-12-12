
const numberFromEnv = (key: string, fallback: number): number => {
  const raw = process.env[key];

  if (raw === undefined || raw.trim() === '') return fallback;

  const parsed = Number(raw);

  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

export type MediaKind = 'gap' | 'bline' | 'continuous';

const mediaKind = (): MediaKind => {
  const raw = (process.env.POP_LABEL_MEDIA ?? 'gap').trim().toLowerCase();

  return raw === 'bline' || raw === 'continuous' ? raw : 'gap';
};

export interface LabelMedia {
  widthMm: number;
  heightMm: number;
  kind: MediaKind;
  gapMm: number;
  offsetMm: number;
  speed: number;
  density: number;
  linerWidthMm: number | null;
}

export const readLabelMedia = (): LabelMedia => ({
  widthMm: numberFromEnv('POP_LABEL_WIDTH_MM', 100),
  heightMm: numberFromEnv('POP_LABEL_HEIGHT_MM', 60),
  kind: mediaKind(),
  gapMm: numberFromEnv('POP_LABEL_GAP_MM', 3),
  offsetMm: numberFromEnv('POP_LABEL_OFFSET_MM', 0),
  speed: numberFromEnv('POP_LABEL_SPEED', 4),
  density: numberFromEnv('POP_LABEL_DENSITY', 8),
  linerWidthMm: null,
});

const sizeLine = (media: LabelMedia): string =>
  `SIZE ${String(media.linerWidthMm ?? media.widthMm)} mm,${String(media.heightMm)} mm`;

const separator = (media: LabelMedia): string => {
  if (media.kind === 'bline') return `BLINE ${String(media.gapMm)} mm,${String(media.offsetMm)} mm`;
  if (media.kind === 'continuous') return 'GAP 0 mm,0 mm';

  return `GAP ${String(media.gapMm)} mm,${String(media.offsetMm)} mm`;
};

export const splitLabelCommands = (commands: string): string[] => {
  const lines: string[] = [];
  let cursor = 0;

  for (;;) {
    const bitmap = /^BITMAP\s+\d+\s*,\s*\d+\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*\d+\s*,/iu.exec(
      commands.slice(cursor, cursor + 64),
    );

    if (bitmap !== null) {
      const end = Math.min(
        commands.length,
        cursor + bitmap[0].length + Number(bitmap[1]) * Number(bitmap[2]),
      );
      lines.push(commands.slice(cursor, end));

      if (commands.startsWith('\r\n', end)) cursor = end + 2;
      else if (commands.startsWith('\n', end)) cursor = end + 1;
      else {
        cursor = end;
        if (cursor >= commands.length) return lines;
        continue;
      }

      continue;
    }

    const newline = commands.indexOf('\n', cursor);

    if (newline === -1) {
      lines.push(commands.slice(cursor));
      return lines;
    }

    lines.push(commands.slice(cursor, newline).replace(/\r$/u, ''));
    cursor = newline + 1;
  }
};

export const applyLabelMedia = (commands: string, media: LabelMedia): string => {
  const lines = splitLabelCommands(commands);

  const body = lines.filter((line) => {
    const head = line.trim().toUpperCase();

    return !(
      head.startsWith('SIZE ') ||
      head.startsWith('GAP ') ||
      head.startsWith('BLINE ') ||
      head.startsWith('REFERENCE ') ||
      head.startsWith('SPEED ') ||
      head.startsWith('DENSITY ') ||
      head.startsWith('DIRECTION ')
    );
  });

  const header = [
    sizeLine(media),
    separator(media),
    `SPEED ${String(media.speed)}`,
    `DENSITY ${String(media.density)}`,
    'DIRECTION 1',
    'REFERENCE 0,0',
  ];

  const starts = body.filter((line) => line.trim().toUpperCase() === 'CLS').length;

  if (starts === 0) return [...header, ...body].join('\r\n');

  const laid = body.flatMap((line) =>
    line.trim().toUpperCase() === 'CLS' ? [...header, line] : [line],
  );

  return laid.join('\r\n');
};

export const calibrationCommands = (media: LabelMedia): string =>
  [sizeLine(media), separator(media), 'GAPDETECT', ''].join('\r\n');

export const buildMediaProbeScript = (deviceName?: string): string =>
  [
    '$ErrorActionPreference = "Stop"',
    'try {',
    '  Add-Type -AssemblyName System.Drawing',
    '  $s = New-Object System.Drawing.Printing.PrinterSettings',
    deviceName === undefined
      ? '  # 이름을 주지 않으면 OS 기본 프린터의 설정을 본다'
      : `  $s.PrinterName = ${JSON.stringify(deviceName)}`,
    '  $p = $s.DefaultPageSettings.PaperSize',
    '  Write-Output ("{0} {1}" -f $p.Width, $p.Height)',
    '} catch { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }',
  ].join('\n');

export const declaredLabelSize = (
  commands: string,
): { widthMm: number; heightMm: number } | null => {
  const matched = /^\s*SIZE\s+(\d+(?:\.\d+)?)\s*mm\s*,\s*(\d+(?:\.\d+)?)\s*mm/imu.exec(commands);

  if (matched === null) return null;

  const widthMm = Number(matched[1]);
  const heightMm = Number(matched[2]);

  return widthMm > 0 && heightMm > 0 ? { widthMm, heightMm } : null;
};

export const isLabelSizePinned = (): boolean =>
  process.env.POP_LABEL_WIDTH_MM !== undefined || process.env.POP_LABEL_HEIGHT_MM !== undefined;

export const createMediaMemory = (ttlMs: number, now: () => number = Date.now) => {
  const known = new Map<
    string,
    { at: number; size: { widthMm: number; heightMm: number } | null }
  >();

  return {
    recall: (device: string): { widthMm: number; heightMm: number } | null | undefined => {
      const entry = known.get(device);

      return entry !== undefined && now() - entry.at < ttlMs ? entry.size : undefined;
    },
    remember: (device: string, size: { widthMm: number; heightMm: number } | null): void => {
      known.set(device, { at: now(), size });
    },
    forget: (): void => {
      known.clear();
    },
  };
};

const toMillimetres = (hundredthsOfInch: number): number =>
  Math.round(hundredthsOfInch * 0.254 * 10) / 10;

export const parseMediaProbe = (output: string): { widthMm: number; heightMm: number } | null => {
  const matched = /(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/u.exec(output.trim());

  if (matched === null) return null;

  const widthMm = toMillimetres(Number(matched[1]));
  const heightMm = toMillimetres(Number(matched[2]));

  return widthMm > 0 && heightMm > 0 ? { widthMm, heightMm } : null;
};

export const withProbedSize = (
  media: LabelMedia,
  probed: { widthMm: number; heightMm: number } | null,
): LabelMedia => {
  if (probed === null) return media;

  const pinned =
    process.env.POP_LABEL_WIDTH_MM !== undefined || process.env.POP_LABEL_HEIGHT_MM !== undefined;

  return pinned ? media : { ...media, ...probed };
};
