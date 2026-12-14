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
