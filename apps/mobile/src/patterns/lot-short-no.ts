import { parseMaterialLotNo, type MaterialLotSegments } from './material-lot-no';

const SHAPES: readonly ((segments: MaterialLotSegments) => string)[] = [
  (segments) => segments.serial,
  (segments) => `${segments.qty}-${segments.serial}`,
  (segments) => `${segments.date}|${segments.serial}`,
  (segments) => `${segments.qty}-${segments.date}|${segments.serial}`,
];

export const shortLotNos = (lotNos: readonly string[]): ReadonlyMap<string, string> => {
  const full = new Map(lotNos.map((lotNo) => [lotNo, lotNo]));
  const parsed = lotNos.map((lotNo) => parseMaterialLotNo(lotNo));

  if (parsed.some((segments) => segments === null)) return full;

  for (const shape of SHAPES) {
    const shorts = parsed.map((segments) => shape(segments as MaterialLotSegments));

    if (new Set(shorts).size === shorts.length) {
      return new Map(lotNos.map((lotNo, index) => [lotNo, shorts[index] as string]));
    }
  }

  return full;
};

const SPLIT_SUFFIX = /^(.*?)(-S\d+)?$/u;
const TAIL_LENGTH = 6;

export const lotTail = (lotNo: string): string => {
  const [, base = lotNo, suffix = ''] = SPLIT_SUFFIX.exec(lotNo) ?? [];
  const serial = base.includes('|') ? (base.split('|').at(-1) ?? base) : base.slice(-TAIL_LENGTH);

  return `${serial}${suffix}`;
};

export const lotLabelOf = (lotNo: string, shorts: ReadonlyMap<string, string>): string => {
  const short = shorts.get(lotNo) ?? lotNo;

  return short === lotNo && parseMaterialLotNo(lotNo) === null ? lotTail(lotNo) : short;
};

const LABEL_LOT_NO = /^M\d{6}\d{4}(\d{4})(\d{6})[A-Z0-9]{13}(-S\d+)?$/u;

export const labelLotNoOf = (lotNo: string): string | null => {
  const match = LABEL_LOT_NO.exec(lotNo);

  if (match === null) return null;

  const [, monthDay = '', serial = '', split = ''] = match;

  return `${monthDay}-${String(Number(serial))}${split}`;
};

export const listLotNos = (lotNos: readonly string[]): ReadonlyMap<string, string> => {
  const unique = [...new Set(lotNos)];
  const others = shortLotNos(unique.filter((lotNo) => labelLotNoOf(lotNo) === null));
  const shorts = unique.map((lotNo) => labelLotNoOf(lotNo) ?? others.get(lotNo) ?? lotNo);
  const seen = new Map<string, number>();

  for (const short of shorts) seen.set(short, (seen.get(short) ?? 0) + 1);

  return new Map(
    unique.map((lotNo, index) => {
      const short = shorts[index] ?? lotNo;

      return [lotNo, seen.get(short) === 1 ? short : lotNo];
    }),
  );
};

const LONG_LABEL = 14;

export const isLongLotLabel = (label: string): boolean => label.length > LONG_LABEL;
