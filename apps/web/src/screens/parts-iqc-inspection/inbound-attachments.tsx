import {
  AlertBanner,
  Button,
  Chip,
  Dialog,
  EmptyState,
  Icon,
  IconButton,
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
import { CutHint } from '../../patterns/cut-hint';
import { InfoTip } from '../../patterns/info-tip';
import { ListTable } from '../../patterns/list-table';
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
  /** 이 파일이 LOT 마다 가진 첨부 행 — [LOT 수정]이 보낸다. */
  lotAttachmentIds: number[];
}

interface StagedRow {
  key: string;
  file: File;
  index: number;
  lotNos: string[];
}

type TableRow = FileRow | StagedRow;

interface LinkTarget {
  attachmentId: number | null;
  fileName: string;
}

interface Relink {
  ids: number[];
  lotIds: number[];
}

const fileKeyOf = (row: Attachment): string =>
  [
    row.fileName,
    String(row.byteSize),
    String(row.uploadedBy ?? ''),
    row.uploadedAt.slice(0, 16),
  ].join('|');

export const hasFileOnLots = (
  rows: readonly { lotNos: readonly string[] }[],
  lots: readonly InspectionLotForward[],
  lotIds: readonly number[],
): boolean => {
  const lotNos = lots.filter((lot) => lotIds.includes(lot.lotId)).map((lot) => lot.lotNo);
  return rows.some((row) => row.lotNos.some((lotNo) => lotNos.includes(lotNo)));
};

export interface AttachmentOwner {
  type: 'INSPECTION_REQUEST' | 'INSPECTION_RESULT';
  id: number;
}

const ownerOf = (inspectionRequestId: number, owner?: AttachmentOwner): AttachmentOwner =>
  owner ?? { type: 'INSPECTION_REQUEST', id: inspectionRequestId };

export const useLotAttachments = (
  inspectionRequestId: number,
  lots: readonly InspectionLotForward[],
  owner?: AttachmentOwner,
) => {
  const { client } = useApiClient();
  const self = ownerOf(inspectionRequestId, owner);
  const targets: { type: AttachmentOwner['type'] | 'LOT'; id: number; lotNo: string | null }[] = [
    { type: self.type, id: self.id, lotNo: null },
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
        rows.set(key, {
          key,
          first: item,
          lotNos: target.lotNo === null ? [] : [target.lotNo],
          lotAttachmentIds: target.lotNo === null ? [] : [item.attachmentId],
        });
      else if (target.lotNo !== null) {
        if (!row.lotNos.includes(target.lotNo)) row.lotNos.push(target.lotNo);
        row.lotAttachmentIds.push(item.attachmentId);
      }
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
  requestLabel = '-',
  staged,
  followMatch = false,
  owner,
}: {
  owner?: AttachmentOwner;
  inspectionRequestId: number;
  lots: readonly InspectionLotForward[];
  uomCode: string;
  canLink: boolean;
  action?: ReactNode;
  requestLabel?: string;
  staged?: {
    files: readonly File[];
    lotIds: readonly number[];
    onRemove: (index: number) => void;
    /** 결과 창 — 고른 파일마다의 연결 LOT 과 고치기(#493). */
    fileLots?: readonly (readonly number[])[];
    onFileLots?: (index: number, lotIds: number[]) => void;
  };
  /** 결과 창 — 파일이 한 건뿐이면 연결 LOT 칸에 매칭한 LOT(`staged.lotIds`)을 보인다(저장할 때 그대로 연결 · #493). */
  followMatch?: boolean;
}) => {
  const { client } = useApiClient();
  const list = useLotAttachments(inspectionRequestId, lots, owner);
  const [notice, setNotice] = useState<string | null>(null);
  const [linking, setLinking] = useState<{
    file: LinkTarget;
    relink: Relink | null;
    local?: (lotIds: number[]) => void;
  } | null>(null);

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

  const stagedLotNos = lots
    .filter((lot) => staged?.lotIds.includes(lot.lotId) === true)
    .map((lot) => lot.lotNo);
  const perFile = followMatch && staged?.onFileLots !== undefined;
  const lotNosOf = (lotIds: readonly number[]) =>
    lots.filter((lot) => lotIds.includes(lot.lotId)).map((lot) => lot.lotNo);
  const stagedRows: StagedRow[] = (staged?.files ?? []).map((file, index) => ({
    key: `staged|${String(index)}`,
    file,
    index,
    lotNos: perFile ? lotNosOf(staged?.fileLots?.[index] ?? []) : stagedLotNos,
  }));
  const pickLocal = (row: StagedRow) => {
    const current = staged?.fileLots?.[row.index] ?? [];
    setLinking({
      file: { attachmentId: null, fileName: row.file.name },
      relink: current.length === 0 ? null : { ids: [], lotIds: [...current] },
      local: (lotIds) => staged?.onFileLots?.(row.index, lotIds),
    });
  };
  const rows: TableRow[] = [...stagedRows, ...list.rows];

  const baseColumns: Column<TableRow>[] = [
    {
      key: 'fileName',
      header: t.columns.fileName,
      width: '280px',
      render: (row) =>
        'file' in row ? (
          <span className="inspection-documents-file-cell">
            <CutHint className="iqc-inbound-attach-name" text={row.file.name}>
              {row.file.name}
            </CutHint>
            <Chip size="sm" status="info">
              {t.staged}
            </Chip>
            <IconButton
              icon="close"
              size="sm"
              aria-label={t.removeFile(row.file.name)}
              title={t.removeFile(row.file.name)}
              onClick={() => staged?.onRemove(row.index)}
            />
          </span>
        ) : (
          <span className="inspection-documents-file-cell">
            <CutHint className="iqc-inbound-attach-name" text={row.first.fileName}>
              {row.first.fileName}
            </CutHint>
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
      align: 'center',
      render: (row) =>
        row.lotNos.length === 0 ? (
          canLink && !('file' in row) ? (
            <Button
              size="sm"
              className="iqc-inbound-attach-lot-button"
              aria-label={t.linkLabel(row.first.fileName)}
              onClick={() => setLinking({ file: row.first, relink: null })}
            >
              {t.link}
            </Button>
          ) : canLink && perFile && 'file' in row ? (
            <Button
              size="sm"
              className="iqc-inbound-attach-lot-button"
              aria-label={t.linkLabel(row.file.name)}
              onClick={() => pickLocal(row)}
            >
              {t.link}
            </Button>
          ) : (
            requestLabel
          )
        ) : (
          <span className="inspection-documents-file-cell">
            <span className="iqc-inbound-attach-lot-list">
              {row.lotNos.map((lotNo) => (
                <CutHint key={lotNo} className="cut-hint-text" text={lotNo}>
                  <LotNo lotNo={lotNo} />
                </CutHint>
              ))}
            </span>
            {canLink && 'first' in row ? (
              <Button
                variant="outlined"
                size="sm"
                className="iqc-inbound-attach-lot-button"
                aria-label={t.relinkLabel(row.first.fileName)}
                onClick={() =>
                  setLinking({
                    file: row.first,
                    relink: {
                      ids: row.lotAttachmentIds,
                      lotIds: lots
                        .filter((lot) => row.lotNos.includes(lot.lotNo))
                        .map((lot) => lot.lotId),
                    },
                  })
                }
              >
                {t.relink}
              </Button>
            ) : canLink && perFile && 'file' in row ? (
              <Button
                variant="outlined"
                size="sm"
                className="iqc-inbound-attach-lot-button"
                aria-label={t.relinkLabel(row.file.name)}
                onClick={() => pickLocal(row)}
              >
                {t.relink}
              </Button>
            ) : null}
          </span>
        ),
    },
    {
      key: 'size',
      header: t.columns.size,
      width: '96px',
      align: 'end',
      render: (row) => sizeText('file' in row ? row.file.size : row.first.byteSize),
    },
  ];

  return (
    <div className="iqc-inbound-attachments">
      <div className="parts-iqc-block-head">
        <h4 className="parts-iqc-sub-title">
          {t.tableTitle} <span className="parts-iqc-muted">{t.count(rows.length)}</span>
        </h4>
        <span className="parts-iqc-footer-gap" />
        {action}
      </div>
      {list.isError ? (
        <p className="field-note">{t.loadFailed}</p>
      ) : (
        <ListTable
          label={t.tableTitle}
          storageKey="omf-mes:iqc-inbound-attachments:columns"
          columns={baseColumns}
          rows={rows}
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
      )}
      {notice === null ? null : <p className="field-note">{notice}</p>}
      {linking === null ? null : (
        <LinkLotsDialog
          file={linking.file}
          relink={linking.relink}
          quiet={followMatch}
          {...(linking.local === undefined ? {} : { local: linking.local })}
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
  file,
  inspectionRequestId,
  lots,
  uomCode,
  relink = null,
  local,
  quiet = false,
  initialLotIds = [],
  onClose,
}: {
  file: LinkTarget;
  relink?: Relink | null;
  /** 처음 골라 둘 LOT — 스캔해 온 LOT(#493). */
  initialLotIds?: readonly number[];
  /** 아직 올리지 않은 파일 — 서버에 보내지 않고 고른 LOT 만 돌려준다(#493). */
  local?: (lotIds: number[]) => void;
  /** 검사 결과 창 안 — 연결 완료 알림(우측 하단)을 띄우지 않는다(#493). */
  quiet?: boolean;
  inspectionRequestId: number;
  lots: readonly InspectionLotForward[];
  uomCode: string;
  onClose: () => void;
}) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [lotIds, setLotIds] = useState<number[]>(() => [...(relink?.lotIds ?? initialLotIds)]);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const idempotencyKey = useRef(createIdempotencyKey());

  const save = async (): Promise<void> => {
    if (lotIds.length === 0 && relink === null) return;
    if (local !== undefined) {
      local(lotIds);
      onClose();
      return;
    }
    setSaving(true);
    setFailed(false);
    const result =
      relink === null
        ? await client.POST('/app/attachments/{attachmentId}:link-lots', {
            params: {
              path: { attachmentId: file.attachmentId ?? 0 },
              header: { 'Idempotency-Key': idempotencyKey.current },
            },
            body: { lotIds },
          })
        : await client.POST('/app/attachments:relink-lots', {
            params: { header: { 'Idempotency-Key': idempotencyKey.current } },
            body: { inspectionRequestId, attachmentIds: relink.ids, lotIds },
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
    if (!quiet)
      toast.show({
        variant: 'success',
        description: lotIds.length === 0 ? t.unlinked : t.linked(lotIds.length),
      });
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
          <Button
            loading={saving}
            disabled={relink === null && lotIds.length === 0}
            onClick={() => void save()}
          >
            {t.save}
          </Button>
        </>
      }
    >
      <div className="iqc-inbound-attach-dialog">
        <p className="iqc-inbound-link-file">{file.fileName}</p>
        <LotMatchField
          lots={lots}
          uomCode={uomCode}
          value={lotIds}
          heading={t.lotHeading}
          required={relink === null}
          disabled={saving}
          onChange={setLotIds}
        />
        {relink !== null && lotIds.length === 0 ? (
          <p
            className="iqc-inspection-action-note attach-confirm-note"
            data-tone="info"
            role="status"
          >
            <Icon name="info" size={16} aria-hidden />
            {t.unlinkNote}
          </p>
        ) : null}
        {failed ? <AlertBanner variant="error">{t.linkFailed}</AlertBanner> : null}
      </div>
    </Dialog>
  );
};

/** 결과 창에서 고른 파일 — 결과를 저장할 때(임시 저장 · 제출 · 판정 확정) 올린다(#493). */
export const useStagedAttachments = (
  inspectionRequestId: number,
  lots: readonly InspectionLotForward[],
  /** IQC 결과 창 — 고른 파일마다 연결 LOT 을 따로 고른다(고를 때 묻는다 · #493). 아니면 모두 매칭한 LOT 에 올린다. */
  perFile = false,
) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [files, setFiles] = useState<File[]>([]);
  const [fileLots, setFileLotsState] = useState<number[][]>([]);
  const [uploading, setUploading] = useState(false);
  const uploadingRef = useRef(false);
  /** 일부 대상에만 올라간 파일 — 다시 저장할 때 남은 대상에만 올린다(같은 파일이 겹쳐 붙지 않게 · #493 리뷰). */
  const remainingTargets = useRef(new Map<File, UploadTarget[]>());
  const existing = useLotAttachments(inspectionRequestId, lots);

  const add = (picked: readonly File[], lotIds: readonly number[] = []): void => {
    if (uploadingRef.current) return;
    setFiles((current) => [...current, ...picked]);
    setFileLotsState((current) => [...current, ...picked.map(() => [...lotIds])]);
  };
  const remove = (index: number): void => {
    if (uploadingRef.current) return;
    setFiles((current) => current.filter((_, at) => at !== index));
    setFileLotsState((current) => current.filter((_, at) => at !== index));
  };
  const setFileLots = (index: number, lotIds: readonly number[]): void => {
    if (uploadingRef.current) return;
    setFileLotsState((current) => current.map((each, at) => (at === index ? [...lotIds] : each)));
  };

  /** 매칭한 LOT 마다, 매칭이 없으면 검사 의뢰에 올린다. 못 올린 파일은 남기고 false. */
  const upload = async (lotIds: readonly number[]): Promise<boolean> => {
    if (files.length === 0) return true;
    uploadingRef.current = true;
    setUploading(true);
    const left: File[] = [];
    const leftLots: number[][] = [];
    try {
      for (const [index, file] of files.entries()) {
        if (left.length > 0) {
          left.push(file);
          leftLots.push(fileLots[index] ?? []);
          continue;
        }
        const targets =
          remainingTargets.current.get(file) ??
          uploadTargetsOf(
            lots,
            ownerOf(inspectionRequestId),
            perFile ? (fileLots[index] ?? []) : lotIds,
          );
        const notDone = await postToTargets(client, file, targets);
        if (notDone.length === 0) {
          remainingTargets.current.delete(file);
        } else {
          remainingTargets.current.set(file, notDone);
          left.push(file);
          leftLots.push(fileLots[index] ?? []);
        }
      }
    } finally {
      await invalidateAttachmentLists(queryClient, ownerOf(inspectionRequestId), lots);
      setFiles(left);
      setFileLotsState(leftLots);
      uploadingRef.current = false;
      setUploading(false);
    }
    if (left.length > 0) toast.show({ variant: 'error', description: t.failed });
    return left.length === 0;
  };

  /** 저장하면 매칭한 LOT 에 파일이 붙어 있는가 — 종합 판정 잠금 해제(#493). 올라간 파일의 연결 LOT 은 매칭을 따라가지 않는다. */
  const fileAfterSync = (to: readonly number[]): boolean => {
    if (to.length === 0 || existing.isPending) return false;
    if (!perFile) return files.length > 0 || hasFileOnLots(existing.rows, lots, to);
    return (
      hasFileOnLots(existing.rows, lots, to) ||
      fileLots.some((each) => each.some((id) => to.includes(id)))
    );
  };

  /** 첨부 파일(올라간 것 + 고른 것)이 연결된 LOT — 매칭이 비면 결과를 이 LOT 에 적용한다(#493). */
  const linkedLotIds = lots
    .filter(
      (lot) =>
        existing.rows.some((row) => row.lotNos.includes(lot.lotNo)) ||
        fileLots.some((each) => each.includes(lot.lotId)),
    )
    .map((lot) => lot.lotId);

  return {
    files,
    fileLots,
    linkedLotIds,
    add,
    remove,
    setFileLots,
    upload,
    fileAfterSync,
    uploading,
  };
};

export type StagedAttachments = ReturnType<typeof useStagedAttachments>;

/** 결과 창 [파일 첨부] — 파일을 고르면 바로 연결할 LOT 을 묻는다. LOT 없이도 첨부된다(검사 건 전체 · #493). */
export const AttachWithLotsButton = ({
  inspectionRequestId,
  lots,
  uomCode,
  disabled = false,
  onAdd,
}: {
  inspectionRequestId: number;
  lots: readonly InspectionLotForward[];
  uomCode: string;
  disabled?: boolean;
  onAdd: (files: File[], lotIds: number[]) => void;
}) => {
  const [pending, setPending] = useState<File[] | null>(null);
  return (
    <>
      <DirectAttachButton onPick={setPending} disabled={disabled} />
      {pending === null ? null : (
        <LinkLotsDialog
          file={{ attachmentId: null, fileName: pending.map((file) => file.name).join(', ') }}
          relink={{ ids: [], lotIds: [] }}
          local={(lotIds) => onAdd(pending, lotIds)}
          inspectionRequestId={inspectionRequestId}
          lots={lots}
          uomCode={uomCode}
          onClose={() => setPending(null)}
        />
      )}
    </>
  );
};

/**
 * 첨부 파일 탭 [파일 첨부] — 파일을 먼저 고르고, 연결할 LOT 을 물은 뒤 바로 올린다(#493).
 * LOT 을 안 고르면 검사 건 전체에 붙는다. 판정 확정 뒤에는 LOT 을 하나 이상 골라야 한다.
 */
export const UploadWithLotsButton = ({
  inspectionRequestId,
  lots,
  uomCode,
  initialLotIds = [],
  lotRequired = false,
  disabled = false,
  owner,
}: {
  owner?: AttachmentOwner;
  inspectionRequestId: number;
  lots: readonly InspectionLotForward[];
  uomCode: string;
  initialLotIds?: readonly number[];
  lotRequired?: boolean;
  disabled?: boolean;
}) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [pending, setPending] = useState<File[] | null>(null);
  const [uploading, setUploading] = useState(false);

  const upload = async (files: readonly File[], lotIds: readonly number[]): Promise<void> => {
    const targets = uploadTargetsOf(lots, ownerOf(inspectionRequestId, owner), lotIds);
    setUploading(true);
    let ok = true;
    try {
      for (const file of files) {
        if ((await postToTargets(client, file, targets)).length > 0) {
          ok = false;
          break;
        }
      }
    } finally {
      await invalidateAttachmentLists(queryClient, ownerOf(inspectionRequestId, owner), lots);
      setUploading(false);
    }
    toast.show(
      ok
        ? { variant: 'success', description: t.saved(files.length) }
        : { variant: 'error', description: t.failed },
    );
  };

  return (
    <>
      <DirectAttachButton
        primary
        onPick={(files) => {
          if (owner !== undefined && lots.length === 0) void upload(files, []);
          else setPending(files);
        }}
        disabled={disabled || uploading}
      />
      {pending === null ? null : (
        <LinkLotsDialog
          file={{ attachmentId: null, fileName: pending.map((file) => file.name).join(', ') }}
          relink={lotRequired ? null : { ids: [], lotIds: [...initialLotIds] }}
          initialLotIds={initialLotIds}
          local={(lotIds) => void upload(pending, lotIds)}
          inspectionRequestId={inspectionRequestId}
          lots={lots}
          uomCode={uomCode}
          onClose={() => setPending(null)}
        />
      )}
    </>
  );
};

export const DirectAttachButton = ({
  onPick,
  disabled = false,
  primary = false,
}: {
  onPick: (files: File[]) => void;
  disabled?: boolean;
  /** 첨부 파일 탭의 큰 빨간 단추 모양(#493). */
  primary?: boolean;
}) => {
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);

  const pick = (event: ChangeEvent<HTMLInputElement>): void => {
    const picked = Array.from(event.target.files ?? []);
    event.target.value = '';
    const rejected = picked.filter((file) => precheck(file) !== null);
    if (rejected.length > 0) {
      toast.show({
        variant: 'error',
        description: rejected.map((file) => `${file.name}: ${precheck(file) ?? ''}`).join('\n'),
      });
    }
    const files = picked.filter((file) => precheck(file) === null);
    if (files.length > 0) onPick(files);
  };

  return (
    <>
      <Button
        variant={primary ? 'filled' : 'outlined'}
        size={primary ? 'md' : 'sm'}
        disabled={disabled}
        leadingIcon={<Icon name="attach_file" size={primary ? 18 : 16} aria-hidden />}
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
        onChange={pick}
      />
    </>
  );
};

type UploadTarget = { type: 'LOT' | AttachmentOwner['type']; id: number };

/** 고른 LOT 마다, 고른 LOT 이 없으면 검사 의뢰(검사 건 전체)에 올린다. */
const uploadTargetsOf = (
  lots: readonly InspectionLotForward[],
  owner: AttachmentOwner,
  chosen: readonly number[],
): UploadTarget[] => {
  const matched = lots.map((lot) => lot.lotId).filter((id) => chosen.includes(id));
  return matched.length === 0
    ? [{ type: owner.type, id: owner.id }]
    : matched.map((lotId) => ({ type: 'LOT', id: lotId }));
};

/** 파일 하나를 대상마다 올린다 — 실패하면 거기서 멈추고 아직 못 올린 대상을 준다. */
const postToTargets = async (
  client: ReturnType<typeof useApiClient>['client'],
  file: File,
  targets: readonly UploadTarget[],
): Promise<UploadTarget[]> => {
  for (const [at, target] of targets.entries()) {
    const form = new FormData();
    form.append('targetTypeCode', target.type);
    form.append('targetId', String(target.id));
    form.append('file', file);
    try {
      const result = await client.POST('/app/attachments', {
        params: { header: { 'Idempotency-Key': createIdempotencyKey() } },
        body: form as unknown as AttachmentUpload,
      });
      if (result.error !== undefined) return targets.slice(at);
    } catch {
      // 연결이 끊겨 던져도 못 올린 대상으로 돌려준다 — 올리는 중 표시가 풀리게.
      return targets.slice(at);
    }
  }
  return [];
};

const invalidateAttachmentLists = (
  queryClient: ReturnType<typeof useQueryClient>,
  owner: AttachmentOwner,
  lots: readonly InspectionLotForward[],
): Promise<unknown> =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: attachmentKeys.list(owner.type, owner.id) }),
    ...lots.map((lot) =>
      queryClient.invalidateQueries({ queryKey: attachmentKeys.list('LOT', lot.lotId) }),
    ),
  ]);
