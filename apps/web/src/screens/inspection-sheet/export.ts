import type { InspectionSheet } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import opTemplateUrl from './templates/op-ko.xlsx?url';
import ppTemplateUrl from './templates/pp-ko.xlsx?url';
import { fillSheetWorkbook } from './xlsx-form';

const t = messages.inspectionSheet;

const TEMPLATES: Record<InspectionSheet['formLayoutCode'], string> = {
  OP: opTemplateUrl,
  PP: ppTemplateUrl,
};

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

interface SaveFilePicker {
  showSaveFilePicker?: (options: {
    suggestedName: string;
    types: { description: string; accept: Record<string, string[]> }[];
  }) => Promise<{
    createWritable: () => Promise<{
      write: (data: Blob) => Promise<void>;
      close: () => Promise<void>;
    }>;
  }>;
}

export const buildSheetXlsx = async (sheet: InspectionSheet): Promise<Blob> => {
  const [{ default: ExcelJS }, template] = await Promise.all([
    import('exceljs'),
    fetch(TEMPLATES[sheet.formLayoutCode]).then((response) => {
      if (!response.ok) throw new Error(`template ${String(response.status)}`);
      return response.arrayBuffer();
    }),
  ]);
  const content = await fillSheetWorkbook(new ExcelJS.Workbook(), template, sheet);
  return new Blob([content], { type: XLSX_TYPE });
};

export const downloadSheetXlsx = async (sheet: InspectionSheet): Promise<void> => {
  const fileName = t.excel.fileName(sheet.serialNo);
  const picker = (window as unknown as SaveFilePicker).showSaveFilePicker;
  if (picker === undefined) {
    const url = URL.createObjectURL(await buildSheetXlsx(sheet));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    return;
  }
  try {
    const handle = await picker({
      suggestedName: fileName,
      types: [{ description: t.excel.fileType, accept: { [XLSX_TYPE]: ['.xlsx'] } }],
    });
    const writable = await handle.createWritable();
    await writable.write(await buildSheetXlsx(sheet));
    await writable.close();
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return;
    throw error;
  }
};
