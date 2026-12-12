import {
  Button,
  Dialog,
  EmptyState,
  Icon,
  IconButton,
  SearchInput,
  Table,
  type Column,
} from '@crefle/web-ui';
import { createIdempotencyKey, type components, type paths } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useRef, useState, type ChangeEvent, type ReactNode } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { useFitColumns } from '../../patterns/column-fit';
import { useClientPage } from '../../patterns/client-page';
import { useColumnOrder } from '../../patterns/column-grip-order';
import { useColumnWidths } from '../../patterns/column-resize';
import { FilterChips } from '../../patterns/filter-chips';
import { SaveErrorBanner, useMasterWrite } from '../../patterns/master';
import { PageNav } from '../../patterns/page-nav';
import { runRequest } from '../../patterns/request';

import { uniqueNames, zipStore } from './zip-store';

type Attachment = components['schemas']['Attachment'];
type AttachmentTargetType = NonNullable<
  NonNullable<paths['/app/attachments']['get']['parameters']['query']>['targetTypeCode']
>;
type AttachmentUpload = NonNullable<
  Parameters<ReturnType<typeof useApiClient>['client']['POST']>[1]
>['body'];

const t = messages.inspectionDocuments;
const MAX_BYTES = 10 * 1024 * 1024;
export const ACCEPT = '.pdf,.png,.jpg,.jpeg,.webp,.xlsx,.xls,.docx,.doc,.pptx,.ppt,.csv,.txt';
const ACCEPTED_EXTENSIONS = ACCEPT.split(',');

export const precheck = (file: File): string | null => {
  const dot = file.name.lastIndexOf('.');
  const extension = dot < 0 ? '' : file.name.slice(dot).toLowerCase();
  if (!ACCEPTED_EXTENSIONS.includes(extension)) return t.unsupported;
  if (file.size > MAX_BYTES) return t.tooLarge;
  return null;
};

export const sizeText = (bytes: number): string =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`;

const formatAt = (iso: string): string => {
  const at = new Date(iso);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${String(at.getFullYear())}-${pad(at.getMonth() + 1)}-${pad(at.getDate())} ${pad(at.getHours())}:${pad(at.getMinutes())}`;
};

const fileTypeOf = (row: Attachment): string => {
  const dot = row.fileName.lastIndexOf('.');
  return dot < 0 ? row.contentType : row.fileName.slice(dot + 1).toUpperCase();
};

const SELECT_COLUMN_WIDTH = 48;

const FILE_KINDS = ['image', 'pdf', 'excel', 'word', 'other'] as const;
type FileKind = (typeof FILE_KINDS)[number];
const KIND_EXTENSIONS: Record<Exclude<FileKind, 'other'>, readonly string[]> = {
  image: ['PNG', 'JPG', 'JPEG', 'WEBP'],
  pdf: ['PDF'],
  excel: ['XLSX', 'XLS', 'CSV'],
  word: ['DOCX', 'DOC'],
};
const kindOf = (row: Attachment): FileKind => {
  const type = fileTypeOf(row);
  return (
    FILE_KINDS.find((kind) => kind !== 'other' && KIND_EXTENSIONS[kind].includes(type)) ?? 'other'
  );
};

export const attachmentKeys = {
  list: (targetTypeCode: AttachmentTargetType, targetId: number) =>
    ['inspection-documents', targetTypeCode, targetId] as const,
};

export const useAttachments = (
  targetTypeCode: AttachmentTargetType,
  targetId: number,
  enabled = true,
) => {
  const { client } = useApiClient();
  return useQuery({
    enabled,
    queryKey: attachmentKeys.list(targetTypeCode, targetId),
    queryFn: () =>
      runRequest(() =>
        client.GET('/app/attachments', { params: { query: { targetTypeCode, targetId } } }),
      ).then((response) => response.items),
  });
};

export interface AttachmentPanelProps {
  targetTypeCode: 'LOT' | 'INSPECTION_RESULT';
  targetId: number;
  scrollX?: boolean;
  paged?: boolean;
  bulkDownload?: boolean;
  toolbarStart?: ReactNode;
}

export const AttachmentPanel = ({
  targetTypeCode,
  targetId,
  scrollX = false,
  paged = false,
  bulkDownload = false,
  toolbarStart,
}: AttachmentPanelProps) => {
  const { client } = useApiClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selected, setSelected] = useState<File[]>([]);
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [zipping, setZipping] = useState<'checked' | 'all' | null>(null);
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState<FileKind | null>(null);
  const [preview, setPreview] = useState<{
    row: Attachment;
    blob: Blob | null;
    url: string | null;
    text: string | null;
  } | null>(null);
  const queryClient = useQueryClient();
  const listKey = attachmentKeys.list(targetTypeCode, targetId);

  const list = useAttachments(targetTypeCode, targetId);

  const send = (file: File) => {
    const form = new FormData();
    form.append('targetTypeCode', targetTypeCode);
    form.append('targetId', String(targetId));
    form.append('file', file);
    return client.POST('/app/attachments', {
      params: { header: { 'Idempotency-Key': createIdempotencyKey() } },
      body: form as unknown as AttachmentUpload,
    });
  };

  const upload = useMasterWrite<{ files: File[] }, Attachment>({
    request: async ({ files }) => {
      for (const [index, file] of files.entries()) {
        const result = await send(file);
        if (result.error !== undefined) {
          void queryClient.invalidateQueries({ queryKey: listKey });
          return result;
        }
        setSelected((prev) => prev.filter((picked) => picked !== file));
        if (index === files.length - 1) return result;
      }
      throw new Error('올릴 파일이 없습니다.');
    },
    etagPath: null,
    invalidateKeys: [listKey],
    knownFields: ['file'],
    onSuccess: () => {
      setNotice(t.uploaded);
    },
  });

  const pick = (event: ChangeEvent<HTMLInputElement>): void => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;
    upload.reset();
    setNotice(null);
    setSelected((prev) => [
      ...prev,
      ...files.filter(
        (file) =>
          !prev.some(
            (picked) =>
              picked.name === file.name &&
              picked.size === file.size &&
              picked.lastModified === file.lastModified,
          ),
      ),
    ]);
  };

  const removeSelected = (file: File): void => {
    upload.reset();
    setSelected((prev) => prev.filter((picked) => picked !== file));
  };

  const hasSelectError = selected.some((file) => precheck(file) !== null);

  const contentOf = async (row: Attachment): Promise<Blob> =>
    (await runRequest(() =>
      client.GET('/app/attachments/{attachmentId}/content', {
        params: { path: { attachmentId: row.attachmentId } },
        parseAs: 'blob',
      }),
    )) as Blob;

  const save = (blob: Blob, fileName: string): void => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
  };

  const open = async (row: Attachment): Promise<void> => {
    setNotice(null);
    try {
      const blob = await contentOf(row);
      if (blob.type === 'application/pdf') {
        const url = URL.createObjectURL(blob);
        if (window.open(url, '_blank') !== null) {
          window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
          return;
        }
        URL.revokeObjectURL(url);
      }
      save(blob, row.fileName);
    } catch {
      setNotice(t.openFailed);
    }
  };

  const previewTurn = useRef(0);

  const openPreview = async (row: Attachment): Promise<void> => {
    const turn = ++previewTurn.current;
    setNotice(null);
    setPreview({ row, blob: null, url: null, text: null });
    try {
      const blob = await contentOf(row);
      const isText = blob.type.startsWith('text/') || /\.(txt|csv)$/i.test(row.fileName);
      const text = isText ? await blob.text() : null;
      if (turn !== previewTurn.current) return;
      setPreview({ row, blob, url: isText ? null : URL.createObjectURL(blob), text });
    } catch {
      if (turn !== previewTurn.current) return;
      setPreview(null);
      setNotice(t.openFailed);
    }
  };

  const closePreview = (): void => {
    previewTurn.current += 1;
    if (preview?.url != null) URL.revokeObjectURL(preview.url);
    setPreview(null);
  };

  const previewLoadingId = useId();
  const previewBody = (): ReactNode => {
    if (preview === null || preview.blob === null) {
      return (
        <p id={previewLoadingId} className="field-note">
          {t.previewLoading}
        </p>
      );
    }
    if (preview.text !== null) {
      return <pre className="inspection-documents-preview-text">{preview.text}</pre>;
    }
    if (preview.url !== null && preview.blob.type.startsWith('image/')) {
      return (
        <img
          className="inspection-documents-preview-image"
          src={preview.url}
          alt={preview.row.fileName}
        />
      );
    }
    if (preview.url !== null && preview.blob.type === 'application/pdf') {
      return (
        <iframe
          className="inspection-documents-preview-frame"
          src={preview.url}
          title={t.preview(preview.row.fileName)}
        />
      );
    }
    return <p className="field-note">{t.previewUnsupported}</p>;
  };

  const checkedRows = (list.data ?? []).filter((row) =>
    checkedIds.includes(String(row.attachmentId)),
  );
  const downloadZip = async (scope: 'checked' | 'all'): Promise<void> => {
    const rows = scope === 'checked' ? checkedRows : (list.data ?? []);
    setNotice(null);
    setZipping(scope);
    try {
      const names = uniqueNames(rows.map((row) => row.fileName));
      const files = [];
      for (const [index, row] of rows.entries()) {
        files.push({
          name: names[index] as string,
          data: new Uint8Array(await (await contentOf(row)).arrayBuffer()),
        });
      }
      const stamp = new Date().toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
      save(zipStore(files), `${t.zipName}-${stamp}.zip`);
    } catch {
      setNotice(t.zipFailed);
    } finally {
      setZipping(null);
    }
  };

  const hasUploader = (list.data ?? []).some((row) => row.uploadedBy != null);
  const users = useQuery({
    queryKey: ['inspection-documents', 'users'],
    queryFn: () => runRequest(() => client.GET('/app/users', { params: { query: {} } })),
    enabled: hasUploader,
    retry: false,
    staleTime: 5 * 60_000,
  });
  const userNameOf = (id: number | null | undefined): string =>
    (id == null ? undefined : users.data?.items.find((user) => user.appUserId === id)?.userName) ??
    t.emptyValue;

  const baseColumns: Column<Attachment>[] = [
    {
      key: 'fileName',
      header: t.columns.fileName,
      width: '280px',
      render: (row) => (
        <span className="inspection-documents-file-cell">
          <Button
            variant="text"
            size="sm"
            className="inspection-documents-file-name"
            title={row.fileName}
            aria-label={t.preview(row.fileName)}
            onClick={() => void openPreview(row)}
          >
            {row.fileName}
          </Button>
          <IconButton
            icon="download"
            size="sm"
            aria-label={t.download(row.fileName)}
            title={t.download(row.fileName)}
            onClick={() => void open(row)}
          />
        </span>
      ),
    },
    {
      key: 'fileType',
      header: t.columns.fileType,
      width: '96px',
      align: 'center',
      render: fileTypeOf,
    },
    {
      key: 'size',
      header: t.columns.size,
      width: '96px',
      align: 'end',
      render: (row) => sizeText(row.byteSize),
    },
    {
      key: 'uploadedBy',
      header: t.columns.uploadedBy,
      width: '120px',
      render: (row) => userNameOf(row.uploadedBy),
    },
    {
      key: 'uploadedAt',
      header: t.columns.uploadedAt,
      width: '150px',
      align: 'center',
      sortable: true,
      sortAccessor: (row) => row.uploadedAt,
      render: (row) => formatAt(row.uploadedAt),
    },
  ];
  const ordered = useColumnOrder('omf-mes:inspection-documents:columns:order', baseColumns);
  const resizable = useColumnWidths('omf-mes:inspection-documents:columns', ordered, {
    fitContent: scrollX,
  });
  const fit = useFitColumns(resizable.columns, {
    scrollX,
    reserve: bulkDownload ? SELECT_COLUMN_WIDTH : 0,
  });
  const all = list.data ?? [];
  const keyword = search.trim().toLowerCase();
  const filtered = all.filter(
    (row) =>
      (kind === null || kindOf(row) === kind) &&
      (keyword === '' || row.fileName.toLowerCase().includes(keyword)),
  );
  const paging = useClientPage(filtered, { uploadedAt: (row) => row.uploadedAt });
  const hasToolbar = toolbarStart !== undefined;

  const buttonSize = toolbarStart === undefined ? 'md' : 'sm';
  const uploadButtons = (
    <>
      <Button
        variant="outlined"
        size={buttonSize}
        disabled={upload.isSaving}
        onClick={() => inputRef.current?.click()}
      >
        {t.upload}
      </Button>
      <Button
        size={buttonSize}
        loading={upload.isSaving}
        disabled={selected.length === 0 || hasSelectError || upload.isSaving}
        onClick={() => upload.write({ files: selected })}
      >
        {upload.isSaving
          ? t.uploading
          : selected.length > 1
            ? t.submitCount(selected.length)
            : t.submit}
      </Button>
    </>
  );
  const downloadCheckedButton = (
    <div className="inspection-documents-bulk">
      <Button
        variant="outlined"
        size={buttonSize}
        leadingIcon={<Icon name="download" size={16} aria-hidden />}
        loading={zipping === 'checked'}
        disabled={checkedRows.length === 0 || zipping !== null}
        onClick={() => void downloadZip('checked')}
      >
        {zipping === 'checked' ? t.downloading : t.downloadSelected(checkedRows.length)}
      </Button>
      <Button
        variant="outlined"
        size={buttonSize}
        leadingIcon={<Icon name="download" size={16} aria-hidden />}
        loading={zipping === 'all'}
        disabled={(list.data ?? []).length === 0 || zipping !== null}
        onClick={() => void downloadZip('all')}
      >
        {zipping === 'all' ? t.downloading : t.downloadAll((list.data ?? []).length)}
      </Button>
    </div>
  );
  const pendingList = (
    <>
      {selected.length > 0 && (
        <div className="inspection-documents-selected-list" aria-label={t.selected} role="group">
          <span className="field-label">{t.pending(selected.length)}</span>
          {selected.map((file) => {
            const error = precheck(file);
            return (
              <div
                className="inspection-documents-selected"
                key={`${file.name}-${String(file.size)}-${String(file.lastModified)}`}
              >
                <span className="inspection-documents-selected-name" title={file.name}>
                  {file.name}
                </span>
                <span className="inspection-documents-selected-size">{sizeText(file.size)}</span>
                <IconButton
                  icon="delete"
                  size="md"
                  aria-label={t.removeFile(file.name)}
                  title={t.removeFile(file.name)}
                  disabled={upload.isSaving}
                  onClick={() => removeSelected(file)}
                />
                {error !== null && <span className="field-error">{error}</span>}
              </div>
            );
          })}
        </div>
      )}
    </>
  );

  return (
    <section aria-label={t.heading} className="inspection-documents">
      {hasToolbar && (
        <>
          <div className="inspection-documents-toolbar">
            {toolbarStart}
            <div className="inspection-documents-toolbar-actions">{uploadButtons}</div>
          </div>
          {pendingList}
          {all.length > 0 && (
            <>
              <div className="inspection-documents-filters">
                <SearchInput
                  size="sm"
                  aria-label={t.search}
                  placeholder={t.searchPlaceholder}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  onClear={() => setSearch('')}
                  clearLabel={messages.common.clear}
                />
                {bulkDownload && downloadCheckedButton}
              </div>
              <FilterChips
                label={t.kindLabel}
                options={FILE_KINDS.map((option) => ({
                  value: option,
                  label: t.kinds[option],
                }))}
                value={kind}
                countOf={(option) => all.filter((row) => kindOf(row) === option).length}
                onChange={(next) => setKind(next as FileKind | null)}
              />
            </>
          )}
        </>
      )}
      {list.isError ? (
        <p className="field-note">{t.loadFailed}</p>
      ) : (
        <div ref={fit.ref} className="inspection-queue-table" style={resizable.style}>
          <Table
            caption={t.caption}
            density="compact"
            columns={fit.columns}
            rows={paged ? paging.rows : all}
            {...(paged ? { sort: paging.sort, onSortChange: paging.onSortChange } : {})}
            {...(bulkDownload
              ? {
                  selectable: true,
                  selectedIds: checkedRows.map((row) => String(row.attachmentId)),
                  onSelectionChange: setCheckedIds,
                }
              : {})}
            getRowId={(row) => String(row.attachmentId)}
            empty={
              list.isPending ? (
                <p className="field-note">{t.loading}</p>
              ) : (
                <EmptyState
                  size="sm"
                  icon={<Icon name="contract_delete" size={32} />}
                  title={t.emptyTitle}
                  description={t.emptyHint}
                />
              )
            }
          />
        </div>
      )}
      {paged && <PageNav {...paging.nav} />}
      <SaveErrorBanner error={upload.error} />
      {upload.fieldErrors.file !== undefined && (
        <p className="field-note">{upload.fieldErrors.file}</p>
      )}
      {notice !== null && <p className="field-note">{notice}</p>}
      {!hasToolbar && pendingList}
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        multiple
        hidden
        aria-label={t.upload}
        onChange={pick}
      />
      {!hasToolbar && (
        <div className="form-actions">
          {bulkDownload && downloadCheckedButton}
          {uploadButtons}
        </div>
      )}
      <Dialog
        className="dialog-icon-view"
        open={preview !== null}
        onClose={closePreview}
        size="lg"
        title={preview?.row.fileName}
        showCloseButton={false}
        footer={
          <>
            <Button variant="outlined" size="md" onClick={closePreview}>
              {t.previewClose}
            </Button>
            <Button
              size="md"
              disabled={preview?.blob == null}
              aria-describedby={preview?.blob == null ? previewLoadingId : undefined}
              onClick={() => {
                if (preview?.blob != null) save(preview.blob, preview.row.fileName);
              }}
            >
              {t.previewDownload}
            </Button>
          </>
        }
      >
        <div className="inspection-documents-preview">{previewBody()}</div>
      </Dialog>
    </section>
  );
};
