import type { components } from '@omf-mes/api-client';

import { PLANT_UTC_OFFSET, toPlantDateTimeParts } from '../../patterns/plant-time';
import { ACCEPTED, REJECTED, type ItemJudgment } from './judgment';

type MeasurementInput = components['schemas']['InspectionMeasurementInput'];
type XrfReadingInput = components['schemas']['XrfReadingInput'];
type SavedXrfReading = components['schemas']['XrfReading'];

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

export const XRF_DATA_TYPE = 'XRF';

export const xrfPartsOfSpecs = (
  specs: readonly (XrfItemFields & { dataTypeCode: string; sequenceNo: number })[],
): XrfPart[] =>
  specs
    .filter((spec) => spec.dataTypeCode === XRF_DATA_TYPE)
    .sort((a, b) => a.sequenceNo - b.sequenceNo)
    .map(xrfPartOf);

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

const elementValuesOf = (
  part: XrfPart,
  input: XrfPartInput | undefined,
): XrfReadingInput['elements'] =>
  part.elements.flatMap((element): XrfReadingInput['elements'] => {
    const reading = input?.readings[element.elementCode];
    if (reading?.nd === true) return [{ elementCode: element.elementCode, notDetected: true }];
    const ppm = reading === undefined ? null : ppmOf(reading.text);
    return ppm === null ? [] : [{ elementCode: element.elementCode, contentPpm: ppm }];
  });

const toOffset = (local: string): string => `${local}:00${PLANT_UTC_OFFSET}`;

export const xrfMeasurementsOf = (
  parts: readonly XrfPart[],
  form: XrfForm,
  fallbackMeasuredAt: string,
): MeasurementInput[] =>
  parts.flatMap((part) => {
    const input = form[part.itemId];
    const elements = elementValuesOf(part, input);
    const sampleName = input?.sampleName.trim() ?? '';
    if (elements.length === 0 && sampleName === '') return [];
    const exceeded = judgmentsOf(part, input).includes(REJECTED);
    return [
      {
        inspectionItemSpecId: part.itemId,
        sampleNo: 1,
        judgmentCode: exceeded ? REJECTED : ACCEPTED,
        measuredAt:
          input === undefined || input.testedAt === ''
            ? fallbackMeasuredAt
            : toOffset(input.testedAt),
        xrf: { ...(sampleName === '' ? {} : { sampleName }), elements },
      },
    ];
  });

export const xrfPartInputOf = (
  xrf: SavedXrfReading,
  measuredAt: string | null | undefined,
): XrfPartInput => {
  const parts = toPlantDateTimeParts(measuredAt);
  return {
    sampleName: xrf.sampleName ?? '',
    testedAt: parts === null ? '' : `${parts.date}T${parts.time}`,
    readings: Object.fromEntries(
      xrf.elements.map((element) => [
        element.elementCode,
        element.notDetected === true
          ? { text: '', nd: true }
          : {
              text:
                element.contentPpm === null || element.contentPpm === undefined
                  ? ''
                  : String(element.contentPpm),
              nd: false,
            },
      ]),
    ),
  };
};

export const hasInvalidXrf = (form: XrfForm): boolean =>
  Object.values(form).some((part) => Object.values(part.readings).some(isXrfTextInvalid));

export const xrfFormOf = (
  measurements: readonly {
    inspectionItemSpecId: number;
    measuredAt?: string | null;
    xrf?: SavedXrfReading | null;
  }[],
): XrfForm =>
  Object.fromEntries(
    measurements.flatMap((row) =>
      row.xrf === null || row.xrf === undefined
        ? []
        : [[row.inspectionItemSpecId, xrfPartInputOf(row.xrf, row.measuredAt)] as const],
    ),
  );

export const xrfExceededPartCount = (parts: readonly XrfPart[], form: XrfForm): number =>
  parts.filter((part) => judgmentsOf(part, form[part.itemId]).includes(REJECTED)).length;

export interface XrfInput {
  parts: readonly XrfPart[];
  form: XrfForm;
  onChange: (next: XrfForm) => void;
}
