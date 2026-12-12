import {
  AlertBanner,
  Button,
  Dialog,
  EmptyState,
  Icon,
  IconButton,
  Table,
  useToast,
  type Column,
} from '@crefle/web-ui';
import {
  createIdempotencyKey,
  type components,
  type InspectionLotForward,
  type paths,
} from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type ChangeEvent, type ReactNode } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { useFitColumns } from '../../patterns/column-fit';
import { useColumnOrder } from '../../patterns/column-grip-order';
import { useColumnWidths } from '../../patterns/column-resize';
import { InfoTip } from '../../patterns/info-tip';
import { runRequest } from '../../patterns/request';
import {
  ACCEPT,
  attachmentKeys,
  precheck,
  sizeText,
} from '../inspection-documents/attachment-panel';
import { LotMatchField, LotNo } from './lot-match-field';

type Attachment = components['schemas']['Attachment'];
type AttachmentUpload = NonNullable<
  Parameters<ReturnType<typeof useApiClient>['client']['POST']>[1]
>['body'];

const t = messages.iqcInboundLot.attachments;
const td = messages.inspectionDocuments;

interface FileRow {
  key: string;
  first: Attachment;
  lotNos: string[];
}

const fileKeyOf = (row: Attachment): string =>
  [
    row.fileName,
    String(row.byteSize),
    String(row.uploadedBy ?? ''),
    row.uploadedAt.slice(0, 16),
  ].join('|');

export const useLotAttachments = (
  inspectionRequestId: number,
  lots: readonly InspectionLotForward[],
) => {
  const { client } = useApiClient();
  const targets: { type: 'LOT' | 'INSPECTION_REQUEST'; id: number; lotNo: string | null }[] = [
    { type: 'INSPECTION_REQUEST', id: inspectionRequestId, lotNo: null },
    ...lots.map((lot) => ({ type: 'LOT' as const, id: lot.lotId, lotNo: lot.lotNo })),
  ];
  const queries = useQueries({
    queries: targets.map((target) => ({
      queryKey: attachmentKeys.list(target.type, target.id),
      queryFn: () =>
        runRequest(() =>
          client.GET('/app/attachments', {
            params: { query: { targetTypeCode: target.type, targetId: target.id } },
          }),
        ).then((response) => response.items),
    })),
  });
  const rows = new Map<string, FileRow>();
  queries.forEach((query, index) => {
    const target = targets[index];
    if (target === undefined) return;
    for (const item of query.data ?? []) {
      const key = target.lotNo === null ? `request|${String(item.attachmentId)}` : fileKeyOf(item);
      const row = rows.get(key);
      if (row === undefined)
        rows.set(key, { key, first: item, lotNos: target.lotNo === null ? [] : [target.lotNo] });
      else if (target.lotNo !== null && !row.lotNos.includes(target.lotNo))
        row.lotNos.push(target.lotNo);
    }
  });

  return {
    rows: [...rows.values()].sort((a, b) => b.first.uploadedAt.localeCompare(a.first.uploadedAt)),
    isPending: queries.some((query) => query.isPending),
    isError: queries.some((query) => query.isError),
  };
};

export const InboundAttachmentTable = ({
  inspectionRequestId,
  lots,
  uomCode,
  canLink,
  action,
}: {
  inspectionRequestId: number;
  lots: readonly InspectionLotForward[];
  uomCode: string;
  canLink: boolean;
  action?: ReactNode;
}) => {
  const { client } = useApiClient();
  const list = useLotAttachments(inspectionRequestId, lots);
  const [notice, setNotice] = useState<string | null>(null);
  const [linking, setLinking] = useState<Attachment | null>(null);

  const download = async (row: Attachment): Promise<void> => {
    setNotice(null);
    try {
      const blob = (await runRequest(() =>
        client.GET('/app/attachments/{attachmentId}/content', {
          params: { path: { attachmentId: row.attachmentId } },
          parseAs: 'blob',
        }),
      )) as Blob;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = row.fileName;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setNotice(t.downloadFailed);
    }
  };

  const baseColumns: Column<FileRow>[] = [
    {
      key: 'fileName',
      header: t.columns.fileName,
      width: '280px',
      render: (row) => (
        <span className="inspection-documents-file-cell">
          <span className="iqc-inbound-attach-name" title={row.first.fileName}>
            {row.first.fileName}
          </span>
          <IconButton
            icon="download"
            size="sm"
            aria-label={t.download(row.first.fileName)}
            title={t.download(row.first.fileName)}
            onClick={() => void download(row.first)}
          />
        </span>
      ),
    },
    {
      key: 'lots',
      header: t.columns.lots,
      width: '220px',
      render: (row) =>
        row.lotNos.length === 0 ? (
          canLink ? (
            <Button
              variant="outlined"
              size="sm"
              aria-label={t.linkLabel(row.first.fileName)}
              onClick={() => setLinking(row.first)}
            >
              {t.link}
            </Button>
          ) : (
            '-'
          )
        ) : (
          <span className="iqc-inbound-attach-lots">
            {row.lotNos.map((lotNo) => (
              <LotNo key={lotNo} lotNo={lotNo} />
            ))}
          </span>
        ),
    },
    {
      key: 'size',
      header: t.columns.size,
      width: '96px',
      align: 'end',
      render: (row) => sizeText(row.first.byteSize),
    },
  ];
  const ordered = useColumnOrder('omf-mes:iqc-inbound-attachments:columns:order', baseColumns);
  const resizable = useColumnWidths('omf-mes:iqc-inbound-attachments:columns', ordered);
  const fit = useFitColumns(resizable.columns, { scrollX: true });

  return (
    <div className="iqc-inbound-attachments">
      <div className="parts-iqc-block-head">
        <h4 className="parts-iqc-sub-title">
          {t.tableTitle} <span className="parts-iqc-muted">{t.count(list.rows.length)}</span>
        </h4>
        <span className="parts-iqc-footer-gap" />
        {action}
      </div>
      {list.isError ? (
        <p className="field-note">{t.loadFailed}</p>
      ) : (
        <div ref={fit.ref} className="inspection-queue-table" style={resizable.style}>
          <Table
            caption={t.tableTitle}
            density="compact"
            columns={fit.columns}
            rows={list.rows}
            getRowId={(row) => row.key}
            empty={
              list.isPending ? (
                <p className="field-note">{td.loading}</p>
              ) : (
                <EmptyState
                  size="sm"
                  icon={
                    <span className="inspection-standard-empty-icon">
                      <Icon name="attach_file" size={20} />
                    </span>
                  }
                  title={t.empty}
                />
              )
            }
          />
        </div>
      )}
      {notice === null ? null : <p className="field-note">{notice}</p>}
      {linking === null ? null : (
        <LinkLotsDialog
          attachment={linking}
          inspectionRequestId={inspectionRequestId}
          lots={lots}
          uomCode={uomCode}
          onClose={() => setLinking(null)}
        />
      )}
    </div>
  );
};

const LinkLotsDialog = ({
  attachment,
  inspectionRequestId,
  lots,
  uomCode,
  onClose,
}: {
  attachment: Attachment;
  inspectionRequestId: number;
  lots: readonly InspectionLotForward[];
  uomCode: string;
  onClose: () => void;
}) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [lotIds, setLotIds] = useState<number[]>(lots.map((lot) => lot.lotId));
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const idempotencyKey = useRef(createIdempotencyKey());

  const save = async (): Promise<void> => {
    setTried(true);
    if (lotIds.length === 0) return;
    setSaving(true);
    setFailed(false);
    const result = await client.POST('/app/attachments/{attachmentId}:link-lots', {
      params: {
        path: { attachmentId: attachment.attachmentId },
        header: { 'Idempotency-Key': idempotencyKey.current },
      },
      body: { lotIds },
    });
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: attachmentKeys.list('INSPECTION_REQUEST', inspectionRequestId),
      }),
      ...lots.map((lot) =>
        queryClient.invalidateQueries({ queryKey: attachmentKeys.list('LOT', lot.lotId) }),
      ),
    ]);
    setSaving(false);
    if (result.error !== undefined) {
      idempotencyKey.current = createIdempotencyKey();
      setFailed(true);
      return;
    }
    toast.show({ variant: 'success', description: t.linked(lotIds.length) });
    onClose();
  };

  return (
    <Dialog
      className="dialog-icon-link"
      open
      size="md"
      showCloseButton={false}
      closeOnBackdropClick={false}
      title={t.linkTitle}
      onClose={() => {
        if (!saving) onClose();
      }}
      footer={
        <>
          <Button variant="outlined" disabled={saving} onClick={onClose}>
            {t.cancel}
          </Button>
          <Button loading={saving} onClick={() => void save()}>
            {t.save}
          </Button>
        </>
      }
    >
      <div className="iqc-inbound-attach-dialog">
        <p className="iqc-inbound-link-file">{attachment.fileName}</p>
        <LotMatchField
          lots={lots}
          uomCode={uomCode}
          value={lotIds}
          heading={t.lotHeading}
          disabled={saving}
          onChange={setLotIds}
        />
        {tried && lotIds.length === 0 ? (
          <p className="field-error" role="alert">
            {t.lotRequired}
          </p>
        ) : null}
        {failed ? <AlertBanner variant="error">{t.linkFailed}</AlertBanner> : null}
      </div>
    </Dialog>
  );
};

export const DirectAttachButton = ({
  inspectionRequestId,
  lots,
  lotIds,
  disabled = false,
}: {
  inspectionRequestId: number;
  lots: readonly InspectionLotForward[];
  lotIds: readonly number[];
  disabled?: boolean;
}) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);

  const upload = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const picked = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (picked.length === 0) return;
    const rejected = picked.filter((file) => precheck(file) !== null);
    const files = picked.filter((file) => precheck(file) === null);
    if (rejected.length > 0) {
      toast.show({
        variant: 'error',
        description: rejected.map((file) => `${file.name}: ${precheck(file) ?? ''}`).join('\n'),
      });
    }
    if (files.length === 0) return;
    const matched = lots.map((lot) => lot.lotId).filter((id) => lotIds.includes(id));
    const targets: { type: 'LOT' | 'INSPECTION_REQUEST'; id: number }[] =
      matched.length === 0
        ? [{ type: 'INSPECTION_REQUEST', id: inspectionRequestId }]
        : matched.map((lotId) => ({ type: 'LOT', id: lotId }));
    setSaving(true);
    let ok = true;
    for (const file of files) {
      for (const target of targets) {
        const form = new FormData();
        form.append('targetTypeCode', target.type);
        form.append('targetId', String(target.id));
        form.append('file', file);
        const result = await client.POST('/app/attachments', {
          params: { header: { 'Idempotency-Key': createIdempotencyKey() } },
          body: form as unknown as AttachmentUpload,
        });
        if (result.error !== undefined) {
          ok = false;
          break;
        }
      }
      if (!ok) break;
    }
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: attachmentKeys.list('INSPECTION_REQUEST', inspectionRequestId),
      }),
      ...lots.map((lot) =>
        queryClient.invalidateQueries({ queryKey: attachmentKeys.list('LOT', lot.lotId) }),
      ),
    ]);
    setSaving(false);
    toast.show(
      ok
        ? { variant: 'success', description: t.saved(files.length) }
        : { variant: 'error', description: t.failed },
    );
  };

  return (
    <>
      <Button
        variant="outlined"
        size="sm"
        disabled={disabled}
        loading={saving}
        leadingIcon={<Icon name="attach_file" size={16} aria-hidden />}
        onClick={() => inputRef.current?.click()}
      >
        {t.open}
      </Button>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        multiple
        hidden
        aria-label={t.pick}
        data-testid="direct-attach-input"
        onChange={(event) => void upload(event)}
      />
    </>
  );
};

export const InboundAttachDialog = ({
  inspectionRequestId,
  lots,
  uomCode,
  scannedLotId = null,
  preselectedLotIds,
  onClose,
}: {
  inspectionRequestId: number;
  lots: readonly InspectionLotForward[];
  uomCode: string;
  scannedLotId?: number | null;
  preselectedLotIds?: readonly number[];
  onClose: () => void;
}) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [lotIds, setLotIds] = useState<number[]>(() => {
    const wanted = preselectedLotIds ?? (scannedLotId === null ? [] : [scannedLotId]);
    return lots.map((lot) => lot.lotId).filter((id) => wanted.includes(id));
  });
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const sent = useRef(new Set<string>());

  const fileId = (file: File): string =>
    `${file.name}-${String(file.size)}-${String(file.lastModified)}`;

  const pick = (event: ChangeEvent<HTMLInputElement>): void => {
    const picked = Array.from(event.target.files ?? []);
    event.target.value = '';
    setFiles((prev) => [
      ...prev,
      ...picked.filter((file) => !prev.some((each) => fileId(each) === fileId(file))),
    ]);
  };

  const fileError = tried && files.length === 0 ? t.fileRequired : null;
  const hasPrecheckError = files.some((file) => precheck(file) !== null);

  const save = async (): Promise<void> => {
    setTried(true);
    if (files.length === 0 || hasPrecheckError) return;
    const targets: { type: 'LOT' | 'INSPECTION_REQUEST'; id: number }[] =
      lotIds.length === 0
        ? [{ type: 'INSPECTION_REQUEST', id: inspectionRequestId }]
        : lotIds.map((lotId) => ({ type: 'LOT', id: lotId }));
    setSaving(true);
    setFailed(false);
    let ok = true;
    for (const file of files) {
      for (const target of targets) {
        const key = `${fileId(file)}@${target.type}:${String(target.id)}`;
        if (sent.current.has(key)) continue;
        const form = new FormData();
        form.append('targetTypeCode', target.type);
        form.append('targetId', String(target.id));
        form.append('file', file);
        const result = await client.POST('/app/attachments', {
          params: { header: { 'Idempotency-Key': createIdempotencyKey() } },
          body: form as unknown as AttachmentUpload,
        });
        if (result.error !== undefined) {
          ok = false;
          break;
        }
        sent.current.add(key);
      }
      if (!ok) break;
    }
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: attachmentKeys.list('INSPECTION_REQUEST', inspectionRequestId),
      }),
      ...lots.map((lot) =>
        queryClient.invalidateQueries({ queryKey: attachmentKeys.list('LOT', lot.lotId) }),
      ),
    ]);
    setSaving(false);
    if (!ok) {
      setFailed(true);
      return;
    }
    toast.show({ variant: 'success', description: t.saved(files.length) });
    onClose();
  };

  return (
    <Dialog
      className="dialog-icon-upload"
      open
      size="md"
      showCloseButton={false}
      closeOnBackdropClick={false}
      title={t.title}
      onClose={() => {
        if (!saving) onClose();
      }}
      footer={
        <>
          <Button variant="outlined" disabled={saving} onClick={onClose}>
            {t.cancel}
          </Button>
          <Button loading={saving} disabled={hasPrecheckError} onClick={() => void save()}>
            {t.save}
          </Button>
        </>
      }
    >
      <div className="iqc-inbound-attach-dialog">
        <section className="parts-iqc-card" aria-labelledby="iqc-inbound-attach-files">
          <div className="parts-iqc-block-head">
            <span className="info-label">
              <h3 id="iqc-inbound-attach-files" className="parts-iqc-sub-title">
                {t.fileHeading}{' '}
                <span className="required-mark" aria-hidden="true">
                  *
                </span>
              </h3>
              <InfoTip text={td.help} />
            </span>
            <span className="parts-iqc-footer-gap" />
            <Button
              variant="outlined"
              size="sm"
              disabled={saving}
              leadingIcon={<Icon name="attach_file" size={16} aria-hidden />}
              onClick={() => inputRef.current?.click()}
            >
              {t.pick}
            </Button>
          </div>
          {files.length === 0 ? null : (
            <div
              className="inspection-documents-selected-list"
              role="group"
              aria-label={t.fileHeading}
            >
              {files.map((file) => {
                const error = precheck(file);
                return (
                  <div className="inspection-documents-selected" key={fileId(file)}>
                    <span className="inspection-documents-selected-name" title={file.name}>
                      {file.name}
                    </span>
                    <span className="inspection-documents-selected-size">
                      {sizeText(file.size)}
                    </span>
                    <IconButton
                      icon="delete"
                      size="md"
                      aria-label={t.removeFile(file.name)}
                      title={t.removeFile(file.name)}
                      disabled={saving}
                      onClick={() =>
                        setFiles((prev) => prev.filter((each) => fileId(each) !== fileId(file)))
                      }
                    />
                    {error === null ? null : <span className="field-error">{error}</span>}
                  </div>
                );
              })}
            </div>
          )}
          {fileError === null ? null : (
            <p className="field-error" role="alert">
              {fileError}
            </p>
          )}
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT}
            multiple
            hidden
            aria-label={t.pick}
            onChange={pick}
          />
        </section>
        <LotMatchField
          lots={lots}
          uomCode={uomCode}
          value={lotIds}
          heading={t.lotHeading}
          required={false}
          disabled={saving}
          onChange={setLotIds}
        />
        {failed ? <AlertBanner variant="error">{t.failed}</AlertBanner> : null}
      </div>
    </Dialog>
  );
};
