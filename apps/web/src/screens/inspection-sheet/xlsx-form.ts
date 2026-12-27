import type { InspectionSheet, InspectionSheetNg } from '@omf-mes/api-client';
import { ko } from '@omf-mes/i18n/locales';
import type { Workbook, Worksheet } from 'exceljs';

import { formatPlantDateTime } from '../../patterns/plant-time';
import { itemColumns, itemMark, ngSlots, type PrintItemRow } from './print-layout';

const l = ko.inspectionSheetPrint;

interface FormCells {
  head: {
    model: string;
    spec: string;
    destination: string;
    serial: string;
    writtenAt: string;
    approved: string;
    checked: string;
    writer: string;
  };
  ngColumns: readonly string[];
  ngHeaderRow: number;
  ngRows: Partial<Record<NgRowKey, number>>;
  stepSlots: readonly (readonly [string, string, string])[];
  items: readonly {
    step: string;
    code: string;
    name: string;
    full: string;
    sample: string;
    rows: readonly [number, number];
  }[];
}

type NgRowKey =
  | 'foundDepartment'
  | 'foundStep'
  | 'occurrence'
  | 'standardNo'
  | 'itemNo'
  | 'content'
  | 'investigation'
  | 'ngType'
  | 'repairDepartment'
  | 'repairWorker'
  | 'repairedAt'
  | 'recheckResult'
  | 'recheckWorker'
  | 'recheckedAt';

const FORMS: Record<InspectionSheet['formLayoutCode'], FormCells> = {
  OP: {
    head: {
      model: 'B2',
      spec: 'B3',
      destination: 'B4',
      serial: 'B5',
      writtenAt: 'H3',
      approved: 'I3',
      checked: 'J3',
      writer: 'L3',
    },
    ngColumns: ['B', 'D', 'F'],
    ngHeaderRow: 17,
    ngRows: {
      foundDepartment: 19,
      foundStep: 20,
      occurrence: 21,
      standardNo: 22,
      itemNo: 23,
      content: 24,
      investigation: 30,
      ngType: 36,
      repairDepartment: 37,
      repairWorker: 38,
      repairedAt: 41,
      recheckResult: 44,
      recheckWorker: 47,
      recheckedAt: 50,
    },
    stepSlots: [19, 23, 27, 31, 35, 39, 42].map((r) => [`H${r}`, `I${r}`, `K${r}`] as const),
    items: [
      { step: 'N', code: 'O', name: 'P', full: 'S', sample: 'T', rows: [4, 52] },
      { step: 'V', code: 'W', name: 'X', full: 'AA', sample: 'AB', rows: [4, 55] },
    ],
  },
  PP: {
    head: {
      model: 'B2',
      spec: 'B3',
      destination: 'B4',
      serial: 'B5',
      writtenAt: 'F3',
      approved: 'G3',
      checked: 'H3',
      writer: 'I3',
    },
    ngColumns: ['B', 'C', 'D', 'E', 'F'],
    ngHeaderRow: 14,
    ngRows: {
      foundStep: 15,
      standardNo: 16,
      itemNo: 17,
      occurrence: 18,
      content: 19,
      investigation: 24,
      ngType: 29,
      repairDepartment: 30,
      repairWorker: 31,
      repairedAt: 32,
      recheckWorker: 33,
      recheckResult: 34,
      recheckedAt: 35,
    },
    stepSlots: [15, 17, 19, 21, 23, 25, 27, 29].map((r) => [`G${r}`, `H${r}`, `I${r}`] as const),
    items: [
      { step: 'J', code: 'K', name: 'L', full: 'N', sample: 'O', rows: [4, 36] },
      { step: 'P', code: 'Q', name: 'R', full: 'Z', sample: 'AA', rows: [4, 30] },
    ],
  },
};

const day = (iso: string | null): string =>
  iso === null ? '' : (formatPlantDateTime(iso) ?? '').slice(0, 10);

const box = (on: boolean, label: string): string => `${on ? '■' : '□'} ${label}`;

const judgmentBoxes = (step: InspectionSheet['steps'][number]): string => {
  const first = step.result?.firstJudgmentCode ?? null;
  const recheckOk = first === 'NG' && step.result?.finalJudgmentCode === 'OK';
  return `${box(first === 'OK', 'OK')}\n${box(first === 'NG', 'NG')}\n　→ ${box(recheckOk, 'OK')}`;
};

const set = (ws: Worksheet, address: string, value: string | null | undefined): void => {
  const cell = ws.getCell(address);
  (cell.isMerged ? cell.master : cell).value = value ?? '';
};

const setIf = (ws: Worksheet, address: string, value: string | null | undefined): void => {
  if (value !== null && value !== undefined && value !== '') set(ws, address, value);
};
const labeled = (label: string, value: string | null): string | null =>
  value === null || value === '' ? null : `${label} : ${value}`;

const fillHead = (ws: Worksheet, sheet: InspectionSheet, form: FormCells): void => {
  const h = form.head;
  set(ws, h.model, sheet.modelText);
  set(ws, h.spec, sheet.specText);
  set(ws, h.destination, sheet.destinationText);
  set(ws, h.serial, `*${sheet.serialNo}*`);
  set(ws, h.writtenAt, day(sheet.createdAt));
  set(ws, h.approved, sheet.approvedByName);
  set(ws, h.checked, sheet.checkedByName);
  set(ws, h.writer, sheet.writtenWorkerName);
  const rohs = `${box(sheet.rohsFlag, l.rohsYes)} ${box(!sheet.rohsFlag, l.rohsNo)}`;
  if (sheet.formLayoutCode === 'OP') {
    setIf(ws, 'B9', sheet.materialText);
    setIf(ws, 'A10', labeled(l.structure, sheet.structureText));
    set(ws, 'C11', sheet.pcbLotNo);
    set(ws, 'C13', sheet.fwProductionVersion);
    set(ws, 'J13', sheet.fwQualityVersion);
    set(ws, 'C15', sheet.sdLotNo);
    set(ws, 'J15', sheet.stapleLotNo);
    set(ws, 'H45', `${l.rohs} : ${rohs}`);
    set(ws, 'H48', sheet.tempPackNote);
    set(ws, 'J50', sheet.overallResultCode);
  } else {
    setIf(ws, 'A8', labeled(l.productName, sheet.productNameText));
    setIf(ws, 'A9', labeled(l.power, sheet.powerText));
    setIf(ws, 'E9', labeled(l.motor, sheet.motorText));
    setIf(ws, 'B10', sheet.materialText);
    setIf(ws, 'A11', labeled(l.structure, sheet.structureText));
    set(ws, 'G11', rohs);
    set(ws, 'A12', `${l.inputTime} : ${formatPlantDateTime(sheet.createdAt) ?? ''}`);
    set(ws, 'C13', sheet.fwProductionVersion);
    set(ws, 'H13', sheet.fwQualityVersion);
    set(ws, 'H31', sheet.tempPackNote);
    set(ws, 'H33', rohs);
    set(ws, 'H35', sheet.overallResultCode);
  }
};

const fillNgs = (ws: Worksheet, sheet: InspectionSheet, form: FormCells): void => {
  const dept = (code: string | null): string =>
    code === null ? '' : (l.departments[code] ?? code);
  const stepName = (code: string | null): string =>
    sheet.steps.find((s) => s.stepCode === code)?.nameKo ?? code ?? '';
  const values: Record<NgRowKey, (ng: InspectionSheetNg) => string> = {
    foundDepartment: (ng) =>
      `${box(ng.foundDepartmentCode === 'PRODUCTION', l.departments.PRODUCTION ?? '')}\n${box(ng.foundDepartmentCode === 'QUALITY', l.departments.QUALITY ?? '')}`,
    foundStep: (ng) => stepName(ng.foundStepCode),
    occurrence: (ng) => ng.occurrenceProcessText ?? '',
    standardNo: (ng) => ng.standardNo ?? '',
    itemNo: (ng) => ng.checkItemCode ?? '',
    content: (ng) => ng.ngContent,
    investigation: (ng) => ng.investigationText ?? '',
    ngType: (ng) =>
      `${box(ng.ngTypeCode === 'WORK', l.types.WORK ?? '')}\n${box(ng.ngTypeCode === 'PART', l.types.PART ?? '')}`,
    repairDepartment: (ng) =>
      sheet.formLayoutCode === 'OP'
        ? `${box(ng.repairDepartmentCode === 'PRODUCTION', l.departments.PRODUCTION ?? '')}\n${box(ng.repairDepartmentCode === 'TECH', l.departments.TECH ?? '')}`
        : dept(ng.repairDepartmentCode),
    repairWorker: (ng) => ng.repairWorkerName ?? ng.repairWorkerNo ?? '',
    repairedAt: (ng) => day(ng.repairedAt),
    recheckResult: (ng) => ng.recheckResultCode ?? '',
    recheckWorker: (ng) => ng.recheckWorkerName ?? ng.recheckWorkerNo ?? '',
    recheckedAt: (ng) => day(ng.recheckedAt),
  };
  const { slots, more } = ngSlots(sheet);
  const lastColumn = form.ngColumns[slots.length - 1];
  if (more > 0 && lastColumn !== undefined)
    set(
      ws,
      `${lastColumn}${String(form.ngHeaderRow)}`,
      `${l.ngTitle(slots.length)} · ${l.overflowNg(more)}`,
    );
  slots.forEach((ng, index) => {
    const column = form.ngColumns[index];
    if (ng === null || column === undefined) return;
    for (const [key, row] of Object.entries(form.ngRows) as [NgRowKey, number][]) {
      set(ws, `${column}${String(row)}`, values[key](ng));
    }
  });
};

const fillSteps = (ws: Worksheet, sheet: InspectionSheet, form: FormCells): void => {
  const overflow = sheet.steps.length > form.stepSlots.length;
  form.stepSlots.forEach(([name, judgment, sign], index) => {
    if (overflow && index === form.stepSlots.length - 1) {
      set(ws, name, l.overflowSteps(sheet.steps.length - index));
      set(ws, judgment, l.overflowSee);
      set(ws, sign, '');
      return;
    }
    const step = sheet.steps[index];
    if (step === undefined) return;
    set(ws, name, step.nameKo);
    set(ws, judgment, judgmentBoxes(step));
    set(ws, sign, step.result?.signedByName ?? '');
  });
};

const fillItems = (ws: Worksheet, sheet: InspectionSheet, form: FormCells): void => {
  const { left, right } = itemColumns(sheet, 'ko');
  const write = (rows: PrintItemRow[], area: FormCells['items'][number]) => {
    const [first, lastRow] = area.rows;
    const capacity = lastRow - first + 1;
    const overflow = rows.length > capacity;
    const last = overflow ? lastRow - 1 : lastRow;
    if (overflow) {
      set(ws, `${area.name}${String(lastRow)}`, l.overflowItems(rows.length - (capacity - 1)));
    }
    rows.slice(0, last - first + 1).forEach((row, index) => {
      const r = first + index;
      if (row.step !== null) {
        set(ws, `${area.step}${String(r)}`, row.step.label);
        const end = Math.min(last, r + row.step.span - 1);
        if (end > r) ws.mergeCells(`${area.step}${String(r)}:${area.step}${String(end)}`);
      }
      set(ws, `${area.code}${String(r)}`, row.code);
      set(ws, `${area.name}${String(r)}`, row.name);
      set(ws, `${area.full}${String(r)}`, itemMark(row.full));
      set(ws, `${area.sample}${String(r)}`, itemMark(row.sample));
    });
  };
  const [leftArea, rightArea] = form.items;
  if (leftArea !== undefined) write(left, leftArea);
  if (rightArea !== undefined) write(right, rightArea);
};

export const fillSheetWorkbook = async (
  workbook: Workbook,
  template: ArrayBuffer,
  sheet: InspectionSheet,
): Promise<ArrayBuffer> => {
  await workbook.xlsx.load(template);
  const ws = workbook.worksheets[0];
  if (ws === undefined) throw new Error('template has no sheet');
  const form = FORMS[sheet.formLayoutCode];
  fillHead(ws, sheet, form);
  fillNgs(ws, sheet, form);
  fillSteps(ws, sheet, form);
  fillItems(ws, sheet, form);
  return workbook.xlsx.writeBuffer();
};
