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
  /** 결과 창 미리 보기 — 연결 LOT 칸이 매칭을 보인다(저장 전 · #493). */
  previewed?: boolean;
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
  onLinked,
}: {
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
  /** 「LOT 연결」로 붙인 LOT — 결과 창은 이 LOT 을 매칭에 더한다(#493). */
  onLinked?: (lotIds: number[]) => void;
}) => {
  const { client } = useApiClient();
  const list = useLotAttachments(inspectionRequestId, lots);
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
  const lone = list.rows[0];
  const preview =
    followMatch && stagedRows.length === 0 && list.rows.length === 1 && lone !== undefined;
  const rows: TableRow[] = preview
    ? [{ ...lone, lotNos: stagedLotNos, previewed: true }]
    : [...stagedRows, ...list.rows];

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
            {canLink && 'first' in row && row.previewed !== true ? (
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
          {...(linking.local === undefined ? {} : { local: linking.local })}
          inspectionRequestId={inspectionRequestId}
          lots={lots}
          uomCode={uomCode}
          {...(onLinked === undefined ? {} : { onLinked })}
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
  onLinked,
  onClose,
}: {
  file: LinkTarget;
  relink?: Relink | null;
  /** 아직 올리지 않은 파일 — 서버에 보내지 않고 고른 LOT 만 돌려준다(#493). */
  local?: (lotIds: number[]) => void;
  inspectionRequestId: number;
  lots: readonly InspectionLotForward[];
  uomCode: string;
  onLinked?: (lotIds: number[]) => void;
  onClose: () => void;
}) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [lotIds, setLotIds] = useState<number[]>(() => relink?.lotIds ?? []);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const idempotencyKey = useRef(createIdempotencyKey());

  const save = async (): Promise<void> => {
    if (lotIds.length === 0 && relink === null) return;
    if (local !== undefined) {
      local(lotIds);
      onLinked?.(lotIds);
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
    toast.show({
      variant: 'success',
      description: lotIds.length === 0 ? t.unlinked : t.linked(lotIds.length),
    });
    onLinked?.(lotIds);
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
  const existing = useLotAttachments(inspectionRequestId, lots);

  const add = (picked: readonly File[], lotIds: readonly number[] = []): void => {
    setFiles((current) => [...current, ...picked]);
    setFileLotsState((current) => [...current, ...picked.map(() => [...lotIds])]);
  };
  const remove = (index: number): void => {
    setFiles((current) => current.filter((_, at) => at !== index));
    setFileLotsState((current) => current.filter((_, at) => at !== index));
  };
  const setFileLots = (index: number, lotIds: readonly number[]): void =>
    setFileLotsState((current) => current.map((each, at) => (at === index ? [...lotIds] : each)));

  /** 매칭한 LOT 마다, 매칭이 없으면 검사 의뢰에 올린다. 못 올린 파일은 남기고 false. */
  const upload = async (lotIds: readonly number[]): Promise<boolean> => {
    if (files.length === 0) return true;
    const targetsOf = (
      chosen: readonly number[],
    ): { type: 'LOT' | 'INSPECTION_REQUEST'; id: number }[] => {
      const matched = lots.map((lot) => lot.lotId).filter((id) => chosen.includes(id));
      return matched.length === 0
        ? [{ type: 'INSPECTION_REQUEST', id: inspectionRequestId }]
        : matched.map((lotId) => ({ type: 'LOT', id: lotId }));
    };
    setUploading(true);
    const left: File[] = [];
    const leftLots: number[][] = [];
    for (const [index, file] of files.entries()) {
      const targets = targetsOf(perFile ? (fileLots[index] ?? []) : lotIds);
      if (left.length > 0) {
        left.push(file);
        leftLots.push(fileLots[index] ?? []);
        continue;
      }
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
          left.push(file);
          leftLots.push(fileLots[index] ?? []);
          break;
        }
      }
    }
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: attachmentKeys.list('INSPECTION_REQUEST', inspectionRequestId),
      }),
      ...lots.map((lot) =>
        queryClient.invalidateQueries({ queryKey: attachmentKeys.list('LOT', lot.lotId) }),
      ),
    ]);
    setFiles(left);
    setFileLotsState(leftLots);
    setUploading(false);
    if (left.length > 0) toast.show({ variant: 'error', description: t.failed });
    return left.length === 0;
  };

  /**
   * 결과 창의 자재 관리 LOT 매칭 = 첨부 파일의 연결 LOT(#493 · 사용자 지시 2026-12-14). 창에 파일이 «한 건»뿐이면 저장할 때
   * 그 파일을 매칭한 LOT 전부로 맞춘다. 두 건 이상이면 손대지 않는다 — 사용자가 파일마다 [LOT 번호 연결]로 고른다.
   */
  const single = files.length === 0 && existing.rows.length === 1 ? existing.rows[0] : undefined;
  const syncLinks = async (to: readonly number[]): Promise<boolean> => {
    const calls: Promise<{ error?: unknown }>[] = [];
    if (single !== undefined) {
      const now = lots.filter((lot) => single.lotNos.includes(lot.lotNo)).map((lot) => lot.lotId);
      const next = lots.map((lot) => lot.lotId).filter((id) => to.includes(id));
      const same = next.length === now.length && next.every((id) => now.includes(id));
      if (!same && now.length === 0)
        calls.push(
          client.POST('/app/attachments/{attachmentId}:link-lots', {
            params: {
              path: { attachmentId: single.first.attachmentId },
              header: { 'Idempotency-Key': createIdempotencyKey() },
            },
            body: { lotIds: next },
          }),
        );
      else if (!same)
        calls.push(
          client.POST('/app/attachments:relink-lots', {
            params: { header: { 'Idempotency-Key': createIdempotencyKey() } },
            body: { inspectionRequestId, attachmentIds: single.lotAttachmentIds, lotIds: next },
          }),
        );
    }
    if (calls.length === 0) return true;
    setUploading(true);
    const results = await Promise.all(calls);
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: attachmentKeys.list('INSPECTION_REQUEST', inspectionRequestId),
      }),
      ...lots.map((lot) =>
        queryClient.invalidateQueries({ queryKey: attachmentKeys.list('LOT', lot.lotId) }),
      ),
    ]);
    setUploading(false);
    const failed = results.some((result) => result.error !== undefined);
    if (failed) toast.show({ variant: 'error', description: t.linkFailed });
    return !failed;
  };

  /** 저장하면(`syncLinks` 뒤) 매칭한 LOT 에 파일이 붙어 있는가 — 종합 판정 잠금 해제(#493). */
  const fileAfterSync = (to: readonly number[]): boolean => {
    if (to.length === 0 || existing.isPending) return false;
    if (!perFile)
      return files.length > 0 || single !== undefined || hasFileOnLots(existing.rows, lots, to);
    return (
      single !== undefined ||
      hasFileOnLots(existing.rows, lots, to) ||
      fileLots.some((each) => each.some((id) => to.includes(id)))
    );
  };

  return {
    files,
    fileLots,
    add,
    remove,
    setFileLots,
    upload,
    syncLinks,
    fileAfterSync,
    uploading,
  };
};

export type StagedAttachments = ReturnType<typeof useStagedAttachments>;

/** 파일만 고른다 — 올리기는 결과를 저장할 때(useStagedAttachments.upload). */
/** 결과 창 [파일 첨부] — 파일을 고르면 바로 연결할 LOT 을 묻는다. LOT 없이도 첨부된다(검사 건 전체 · #493). */
export const AttachWithLotsButton = ({
  inspectionRequestId,
  lots,
  uomCode,
  disabled = false,
  onAdd,
  onLinked,
}: {
  inspectionRequestId: number;
  lots: readonly InspectionLotForward[];
  uomCode: string;
  disabled?: boolean;
  onAdd: (files: File[], lotIds: number[]) => void;
  onLinked?: (lotIds: number[]) => void;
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
          {...(onLinked === undefined ? {} : { onLinked })}
          onClose={() => setPending(null)}
        />
      )}
    </>
  );
};

export const DirectAttachButton = ({
  onPick,
  disabled = false,
}: {
  onPick: (files: File[]) => void;
  disabled?: boolean;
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
        variant="outlined"
        size="sm"
        disabled={disabled}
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
        onChange={pick}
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
  lotRequired = false,
  onClose,
}: {
  inspectionRequestId: number;
  lots: readonly InspectionLotForward[];
  uomCode: string;
  scannedLotId?: number | null;
  preselectedLotIds?: readonly number[];
  /** 판정 확정 뒤에는 검사 의뢰에 붙일 수 없어 LOT 을 하나 이상 골라야 한다(#493). */
  lotRequired?: boolean;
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
    if (files.length === 0 || hasPrecheckError || (lotRequired && lotIds.length === 0)) return;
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
          required={lotRequired}
          error={lotRequired && tried && lotIds.length === 0 ? t.lotRequired : null}
          disabled={saving}
          onChange={setLotIds}
        />
        {failed ? <AlertBanner variant="error">{t.failed}</AlertBanner> : null}
      </div>
    </Dialog>
  );
};
