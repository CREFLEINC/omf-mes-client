import type { ApiClient, components, MaterialPackage } from '@omf-mes/api-client';
import { createIdempotencyKey } from '@omf-mes/api-client';

import { readLabelPaper } from './label/label-paper';
import { buildMaterialLotLabelBytes, type MaterialLotLabelFields } from './label/material-sheet';
import { LabelOverflowError, type LabelPaperSize } from './label/sheet';
import { formatPackage } from './package-qty';
import { formatPlantDateTime } from './plant-time';
import type { renditionShell } from './pop-print';
import { runRequest } from './request';

type Client = ApiClient['client'];

export type DocumentIssueCreateBody = components['schemas']['DocumentIssueCreate'];
export type PrintOutcomeReportBody = components['schemas']['PrintOutcomeReport'];

export const DOCUMENT_TYPE_CODE = 'MATERIAL_LOT_LABEL';

export const DOCUMENT_TARGET_TYPE_CODE = 'LOT';

export interface DocumentIssueInput {
  lotId: number;
  printerName: string | null;
  reissueReasonCode: string | null;
}

export const toDocumentIssueBody = ({
  lotId,
  printerName,
  reissueReasonCode,
}: DocumentIssueInput): DocumentIssueCreateBody => ({
  documentTypeCode: DOCUMENT_TYPE_CODE,
  targets: [{ targetTypeCode: DOCUMENT_TARGET_TYPE_CODE, targetId: lotId, lotId }],
  ...(reissueReasonCode === null ? {} : { reissueReasonCode }),
  ...(printerName === null ? {} : { printerName }),
});

export const toPrintReportBody = (failureReason: string | null): PrintOutcomeReportBody =>
  failureReason === null ? { outcome: 'SUCCEEDED' } : { outcome: 'FAILED', failureReason };

type DocumentIssueResponse = components['schemas']['DocumentIssue'];

export type PrintOutcome = DocumentIssueResponse['printOutcome'];

export interface IssueView {
  documentIssueLogId: number;
  issueSeq: number;
  lotNo: string | null;
  printOutcome: PrintOutcome;
}

export const toIssueView = (data: DocumentIssueResponse): IssueView => ({
  documentIssueLogId: data.documentIssueLogId,
  issueSeq: data.issueSeq,
  lotNo: data.lotNo ?? null,
  printOutcome: data.printOutcome,
});

export const createLabelIssue = async (
  client: Client,
  body: DocumentIssueCreateBody,
  workerNo: string,
  idempotencyKey: string,
): Promise<IssueView> => {
  const data = await runRequest(() =>
    client.POST('/app/document-issues', {
      params: {
        header: { 'Idempotency-Key': idempotencyKey, 'X-Worker-No': workerNo },
      },
      body,
    }),
  );

  const created = data.items[0];

  if (created === undefined) throw new Error('발행 기록이 비어 왔습니다.');

  return toIssueView(created);
};

export const createMaterialLotLabelIssue = (
  client: Client,
  input: DocumentIssueInput,
  workerNo: string,
  idempotencyKey: string,
): Promise<IssueView> =>
  createLabelIssue(client, toDocumentIssueBody(input), workerNo, idempotencyKey);

export interface MaterialLotLabelLot {
  itemCode: string;
  itemName: string;
  lotNo: string;
  lotQty: number;
  labelQty?: number;
  uomCode: string;
  supplierCode: string | null;
  supplierName: string | null;
  package: MaterialPackage | null;
  supplierLotNo?: string | null;
  createdAt?: string | null;
  lineCodes?: readonly string[];
}

export const materialLotLabelFieldsOf = (
  lot: MaterialLotLabelLot,
  issueSeq: number,
  lotNo: string = lot.lotNo,
): MaterialLotLabelFields => {
  const qty = lot.labelQty ?? lot.lotQty;
  const pkg = qty === lot.lotQty ? lot.package : null;

  return {
    itemCode: lot.itemCode,
    itemName: lot.itemName,
    lotNo,
    qty,
    uomCode: lot.uomCode,
    qtyKind: qty === lot.lotQty ? 'initial' : 'current',
    issueSeq,
    supplier:
      lot.supplierName === null || lot.supplierCode === null
        ? null
        : `${lot.supplierName} (${lot.supplierCode})`,
    supplierLotNo: lot.supplierLotNo ?? null,
    createdAt: formatPlantDateTime(lot.createdAt ?? null),
    packing: formatPackage(pkg === null ? null : { ...pkg, uomName: null }),
    ...(lot.lineCodes === undefined ? {} : { lineCodes: lot.lineCodes }),
  };
};

export const drawMaterialLotLabel = (
  input: { lot: MaterialLotLabelLot; issue: IssueView },
  paper: LabelPaperSize | null = null,
): Uint8Array => {
  const { lot, issue } = input;

  return buildMaterialLotLabelBytes(
    materialLotLabelFieldsOf(lot, issue.issueSeq, issue.lotNo ?? lot.lotNo),
    paper,
  );
};

export type LabelDraw = (paper: LabelPaperSize | null) => Uint8Array;

export const NO_SHELL_REASON = '이 단말에서는 인쇄할 수 없습니다.';

export const printMaterialLotLabel = async (
  shell: ReturnType<typeof renditionShell>,
  label: Uint8Array | LabelDraw,
  name: string,
  shellPrinterName?: string | null,
): Promise<string | null> => {
  if (shell === null) return NO_SHELL_REASON;

  let bytes: Uint8Array;

  if (typeof label === 'function') {
    try {
      bytes = label(await readLabelPaper(shellPrinterName));
    } catch (cause) {
      if (cause instanceof LabelOverflowError) return cause.message;
      throw cause;
    }
  } else bytes = label;

  const printerArgs: [] | [string] =
    shellPrinterName === null || shellPrinterName === undefined ? [] : [shellPrinterName];

  return shell
    .save(bytes, name, new Date().toISOString(), 'tspl', ...printerArgs)
    .then(() => null)
    .catch((cause: unknown) =>
      cause instanceof Error ? cause.message : '셸 인쇄가 실패했습니다.',
    );
};

export const reportMaterialLotLabelPrint = async (
  client: Client,
  documentIssueLogId: number,
  failureReason: string | null,
  workerNo: string,
): Promise<void> => {
  await runRequest(() =>
    client.POST('/app/document-issues/{documentIssueLogId}:report-print', {
      params: {
        path: { documentIssueLogId },
        header: { 'Idempotency-Key': createIdempotencyKey(), 'X-Worker-No': workerNo },
      },
      body: toPrintReportBody(failureReason),
    }),
  );
};
