import { ACCEPTED, REJECTED, type ItemJudgment } from './judgment';

export interface XrfElementLimit {
  elementCode: string;
  upperLimitPpm: number;
}

export interface XrfPart {
  itemId: number;
  name: string;
  materialName: string;
  elements: readonly XrfElementLimit[];
}

export interface XrfItemFields {
  inspectionItemSpecId: number;
  inspectionItemName: string;
  xrfMaterialName?: string | null;
  xrfLimits?: readonly XrfElementLimit[] | null;
}

export const xrfPartOf = (item: XrfItemFields): XrfPart => ({
  itemId: item.inspectionItemSpecId,
  name: item.inspectionItemName,
  materialName: item.xrfMaterialName ?? '',
  elements: item.xrfLimits ?? [],
});

export interface XrfReading {
  text: string;
  nd: boolean;
}

export interface XrfPartInput {
  sampleName: string;
  testedAt: string;
  readings: Record<string, XrfReading>;
}

export type XrfForm = Record<number, XrfPartInput>;

export interface XrfSummary {
  parts: number;
  filledParts: number;
  exceeded: number;
  missing: number;
}

const EMPTY_READING: XrfReading = { text: '', nd: false };

export const emptyXrfPart = (): XrfPartInput => ({ sampleName: '', testedAt: '', readings: {} });

export const ppmOf = (text: string): number | null => {
  const trimmed = text.trim();
  return /^(?:\d+(?:\.\d+)?|\.\d+)$/.test(trimmed) ? Number(trimmed) : null;
};

export const isXrfTextInvalid = (reading: XrfReading | undefined): boolean =>
  reading !== undefined &&
  !reading.nd &&
  reading.text.trim() !== '' &&
  ppmOf(reading.text) === null;

export const judgeXrf = (reading: XrfReading | undefined, limit: number): ItemJudgment => {
  if (reading === undefined) return null;
  if (reading.nd) return ACCEPTED;
  const ppm = ppmOf(reading.text);
  if (ppm === null) return null;
  return ppm > limit ? REJECTED : ACCEPTED;
};

const judgmentsOf = (part: XrfPart, input: XrfPartInput | undefined): ItemJudgment[] =>
  part.elements.map((element) =>
    judgeXrf(input?.readings[element.elementCode], element.upperLimitPpm),
  );

export const xrfSummaryOf = (parts: readonly XrfPart[], form: XrfForm): XrfSummary => {
  const judged = parts.map((part) => judgmentsOf(part, form[part.itemId]));
  const all = judged.flat();
  return {
    parts: parts.length,
    filledParts: judged.filter((row) => row.every((j) => j !== null)).length,
    exceeded: all.filter((j) => j === REJECTED).length,
    missing: all.filter((j) => j === null).length,
  };
};

export const xrfJudgmentOf = (summary: XrfSummary): ItemJudgment | 'NONE' => {
  if (summary.parts === 0) return 'NONE';
  if (summary.exceeded > 0) return REJECTED;
  return summary.missing > 0 ? null : ACCEPTED;
};

export const withXrfPart = (
  form: XrfForm,
  itemId: number,
  patch: Partial<Omit<XrfPartInput, 'readings'>>,
): XrfForm => ({ ...form, [itemId]: { ...(form[itemId] ?? emptyXrfPart()), ...patch } });

export const withXrfReading = (
  form: XrfForm,
  itemId: number,
  elementCode: string,
  patch: Partial<XrfReading>,
): XrfForm => {
  const part = form[itemId] ?? emptyXrfPart();
  const reading = { ...(part.readings[elementCode] ?? EMPTY_READING), ...patch };
  return {
    ...form,
    [itemId]: { ...part, readings: { ...part.readings, [elementCode]: reading } },
  };
};

export const xrfKeyOf = (form: XrfForm): string =>
  JSON.stringify(
    Object.entries(form)
      .map(([itemId, part]) => {
        const readings = Object.entries(part.readings)
          .map(([code, r]) => [code, r.nd ? 'ND' : r.text.trim()] as const)
          .filter(([, value]) => value !== '')
          .sort(([a], [b]) => a.localeCompare(b));
        return [itemId, part.sampleName.trim(), part.testedAt, readings] as const;
      })
      .filter(
        ([, sample, testedAt, readings]) => sample !== '' || testedAt !== '' || readings.length > 0,
      )
      .sort(([a], [b]) => Number(a) - Number(b)),
  );

export const withXrfJudgment = (
  base: 'ACCEPTED' | 'REJECTED' | null,
  xrf: ItemJudgment | 'NONE',
  inspectedQty: number | null,
): 'ACCEPTED' | 'REJECTED' | null => {
  if (xrf === 'NONE') return base;
  if (inspectedQty === null || inspectedQty <= 0) return null;
  if (xrf === REJECTED || base === REJECTED) return REJECTED;
  return xrf === null ? null : base;
};
