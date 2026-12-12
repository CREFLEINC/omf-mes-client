import type {
  InspectionSheet,
  InspectionSheetJudgment,
  InspectionSheetStep,
} from '@omf-mes/api-client';

export type PrintLang = 'ko' | 'vi';

export const LEFT_ITEM_ROWS = { OP: 49, PP: 33 } as const;
export const NG_SLOTS = { OP: 3, PP: 5 } as const;

export interface PrintItemRow {
  step: { label: string; span: number } | null;
  code: string;
  name: string;
  full: InspectionSheetJudgment | null;
  sample: InspectionSheetJudgment | null;
}

const nameIn = (lang: PrintLang, names: { nameKo: string; nameVi: string | null }): string =>
  lang === 'vi' ? (names.nameVi ?? names.nameKo) : names.nameKo;

const flatten = (steps: readonly InspectionSheetStep[], lang: PrintLang) =>
  steps.flatMap((step) =>
    step.items.map((item) => ({
      stepLabel: nameIn(lang, step),
      code: item.checkItemCode,
      name: nameIn(lang, item),
      full: item.methodCode === 'FULL' ? item.judgmentCode : null,
      sample: item.methodCode === 'SAMPLE' ? item.judgmentCode : null,
    })),
  );

const group = (rows: ReturnType<typeof flatten>): PrintItemRow[] =>
  rows.map((row, index) => {
    if (index > 0 && rows[index - 1]?.stepLabel === row.stepLabel) {
      return { step: null, code: row.code, name: row.name, full: row.full, sample: row.sample };
    }
    let span = 1;
    while (rows[index + span]?.stepLabel === row.stepLabel) span += 1;
    return {
      step: { label: row.stepLabel, span },
      code: row.code,
      name: row.name,
      full: row.full,
      sample: row.sample,
    };
  });

export const itemColumns = (
  sheet: InspectionSheet,
  lang: PrintLang,
): { left: PrintItemRow[]; right: PrintItemRow[] } => {
  const rows = flatten(sheet.steps, lang);
  const size = LEFT_ITEM_ROWS[sheet.formLayoutCode];
  return { left: group(rows.slice(0, size)), right: group(rows.slice(size)) };
};

const box = (on: boolean, label: string): string => `${on ? '■' : '□'}${label}`;

export const stepJudgment = (step: InspectionSheetStep): string => {
  const first = step.result?.firstJudgmentCode ?? null;
  const recheckOk = first === 'NG' && step.result?.finalJudgmentCode === 'OK';
  return `${box(first === 'OK', 'OK')} ${box(first === 'NG', 'NG')}\n↳ ${box(recheckOk, 'OK')}`;
};

/** 항목 판정 표시 — 양식 주의 ①② 대로 합격은 √, 불량은 ×. */
export const itemMark = (judgment: InspectionSheetJudgment | null): string =>
  judgment === 'OK' ? '√' : judgment === 'NG' ? '×' : '';

export const ngSlots = (sheet: InspectionSheet) => {
  const size = NG_SLOTS[sheet.formLayoutCode];
  return {
    slots: Array.from({ length: size }, (_, index) => sheet.ngs[index] ?? null),
    more: Math.max(0, sheet.ngs.length - size),
  };
};
