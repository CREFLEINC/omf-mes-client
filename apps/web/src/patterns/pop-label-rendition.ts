import type { ApiClient, paths } from '@omf-mes/api-client';

import { shellPrintsRaw } from './pop-terminal-printers';
import { runRequest } from './request';

type ContractRenditionFormat = NonNullable<
  NonNullable<
    paths['/app/document-issues/{documentIssueLogId}/rendition']['get']['parameters']['query']
  >['format']
>;

export type LabelRenditionFormat = 'png' | 'tspl';

const hasShellPrinter = (): boolean =>
  typeof (globalThis as { pop?: { rendition?: { save?: unknown } } }).pop?.rendition?.save ===
  'function';

export const labelRenditionFormat = (): LabelRenditionFormat =>
  hasShellPrinter() ? 'tspl' : 'png';

export const resolveLabelRenditionFormat = async (): Promise<LabelRenditionFormat> => {
  if (!hasShellPrinter()) return 'png';

  return (await shellPrintsRaw()) ? 'tspl' : 'png';
};

export const LABEL_RENDITION_NOT_READY_REASON =
  '라벨 이미지 생성 기능은 서버가 아직 지원하지 않습니다. 발행 기록은 정상적으로 남았습니다.';

export class LabelRenditionNotReadyError extends Error {
  constructor() {
    super(LABEL_RENDITION_NOT_READY_REASON);
    this.name = 'LabelRenditionNotReadyError';
  }
}

export const READY_RENDITION_DOCUMENT_TYPES = [
  'MATERIAL_LOT_LABEL',
  'PRODUCTION_LOT_LABEL',
  'LOCATION_LABEL',
] as const;

export type ReadyRenditionDocumentType = (typeof READY_RENDITION_DOCUMENT_TYPES)[number];

const isReadyDocumentType = (value: string | undefined): value is ReadyRenditionDocumentType =>
  READY_RENDITION_DOCUMENT_TYPES.some((each) => each === value);

export const fetchLabelRendition = async (
  client: ApiClient['client'],
  documentIssueLogId: number,
  format: LabelRenditionFormat = labelRenditionFormat(),
  readyDocumentTypeCode?: ReadyRenditionDocumentType,
): Promise<ArrayBuffer> => {
  if (import.meta.env.MODE !== 'development' && !isReadyDocumentType(readyDocumentTypeCode)) {
    throw new LabelRenditionNotReadyError();
  }

  const drawn = await runRequest(() =>
    client.GET('/app/document-issues/{documentIssueLogId}/rendition', {
      params: {
        path: { documentIssueLogId },
        query: { format: format as ContractRenditionFormat },
      },
      parseAs: 'arrayBuffer',
    }),
  );

  return drawn as ArrayBuffer;
};
