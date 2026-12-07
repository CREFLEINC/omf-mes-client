import { AlertBanner, Icon, IconButton, SkeletonText } from '@crefle/web-ui';
import { createIdempotencyKey, type ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useRef, useState, type ChangeEvent, type ReactNode } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { LoadErrorBanner } from '../../patterns/load-error-banner';
import { runRequest, toApiError } from '../../patterns/request';
import { PlanActionBanner } from './plan-action-banner';
import { VersionSettingRow } from './version-setting-row';

const t = messages.inspectionStandard.versionSection;

/** 서버 첨부 상한과 같다. 넘으면 보내기 전에 막는다. */
const MAX_FILE_BYTES = 10 * 1024 * 1024;
/** 서버가 받는 종류(검사 문서와 같은 허용 목록) — 파일 고르기 창의 거름이다. 서버가 앞 바이트로 다시 본다. */
const FILE_ACCEPT = '.pdf,.png,.jpg,.jpeg,.webp,.xlsx,.xls,.doc,.docx,.ppt,.pptx,.csv,.txt';
const ACCEPTED_EXTENSIONS = FILE_ACCEPT.split(',');

export type VersionFileProblem = 'invalid' | 'tooLarge';

/** 고른 파일 사전 검사 — 통과하면 null. */
export const versionFileProblem = (file: File): VersionFileProblem | null => {
  const name = file.name.toLowerCase();
  if (!ACCEPTED_EXTENSIONS.some((extension) => name.endsWith(extension))) return 'invalid';
  if (file.size > MAX_FILE_BYTES) return 'tooLarge';
  return null;
};

/** 파일 크기 글 — 「820 KB」 · 「1.4 MB」. */
export const fileSizeText = (bytes: number): string =>
  bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${String(Math.max(1, Math.round(bytes / 1024)))} KB`;

/** 저장된 원본 파일 한 개. */
export interface VersionFile {
  attachmentId: number;
  fileName: string;
  byteSize: number;
}

const filesKey = (versionId: number | null) =>
  ['inspection-plan-version-files', versionId ?? 0] as const;

/** 버전 원본 파일 목록(서버 #1268) — `GET /app/attachments`(targetTypeCode=INSPECTION_PLAN_VERSION_FILE). */
export const useVersionFiles = (versionId: number | null): UseQueryResult<VersionFile[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: filesKey(versionId),
    enabled: versionId !== null,
    queryFn: async () => {
      const listed = await runRequest(() =>
        client.GET('/app/attachments', {
          params: {
            query: {
              targetTypeCode: 'INSPECTION_PLAN_VERSION_FILE',
              targetId: versionId as number,
            },
          },
        }),
      );
      return [...listed.items]
        .sort((a, b) => a.attachmentId - b.attachmentId)
        .map((row) => ({
          attachmentId: row.attachmentId,
          fileName: row.fileName,
          byteSize: row.byteSize,
        }));
    },
  });
};

/** 초안 파일 — `file` 이 있으면 저장할 때 보낼 새 파일이다. */
interface DraftFile {
  key: number;
  attachmentId: number | null;
  fileName: string;
  byteSize: number;
  file: File | null;
}

interface DraftState {
  versionId: number | null;
  list: DraftFile[];
  removed: number[];
}

const fromServer = (versionId: number | null, files: readonly VersionFile[]): DraftState => ({
  versionId,
  list: files.map((file) => ({ ...file, key: file.attachmentId, file: null })),
  removed: [],
});

/**
 * 원본 파일 초안 — 검사 도면처럼 붙이기 · 빼기는 화면에만 담고 [임시 저장]이 작성중 버전에 보낸다.
 * 다른 버전으로 옮기면 버린다. 서버 목록이 새로 오면 저장하지 않은 변경이 없을 때만 다시 세운다.
 */
export const useVersionFileDraft = (
  versionId: number | null,
  files: UseQueryResult<VersionFile[]>,
) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const [state, setState] = useState<DraftState>(() => fromServer(null, []));
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const nextKey = useRef(-1);

  const isCurrent = state.versionId === versionId;
  const isDirty =
    isCurrent && (state.removed.length > 0 || state.list.some((each) => each.file !== null));

  const [seededFrom, setSeededFrom] = useState<{
    versionId: number | null;
    data: VersionFile[] | undefined;
  }>({ versionId: null, data: undefined });
  if (seededFrom.versionId !== versionId || seededFrom.data !== files.data) {
    setSeededFrom({ versionId, data: files.data });
    if (seededFrom.versionId !== versionId) setError(null);
    if (files.data !== undefined && !isDirty) setState(fromServer(versionId, files.data));
  }

  const list = isCurrent ? state.list : fromServer(versionId, files.data ?? []).list;

  const add = (file: File): void => {
    const key = nextKey.current;
    nextKey.current -= 1;
    setState((prev) => ({
      ...prev,
      list: [
        ...prev.list,
        { key, attachmentId: null, fileName: file.name, byteSize: file.size, file },
      ],
    }));
  };

  const remove = (key: number): void => {
    setState((prev) => {
      const target = prev.list.find((each) => each.key === key);
      if (target === undefined) return prev;
      return {
        ...prev,
        list: prev.list.filter((each) => each.key !== key),
        removed:
          target.attachmentId === null ? prev.removed : [...prev.removed, target.attachmentId],
      };
    });
  };

  const reset = (): void => {
    setError(null);
    setState(fromServer(versionId, files.data ?? []));
  };

  /** 빼기 → 붙이기 차례로 하나씩 보낸다. 중간에 실패하면 남은 변경만 남아 다시 저장하면 이어서 보낸다. */
  const save = async (): Promise<void> => {
    if (versionId === null) return;
    const path = { inspectionPlanVersionId: versionId };
    setIsSaving(true);
    setError(null);
    try {
      for (const attachmentId of state.removed) {
        await runRequest(() =>
          client.DELETE(
            '/quality/inspection-plan-versions/{inspectionPlanVersionId}/attachments/{attachmentId}',
            {
              params: {
                header: { 'Idempotency-Key': createIdempotencyKey() },
                path: { ...path, attachmentId },
              },
            },
          ),
        );
        setState((prev) => ({
          ...prev,
          removed: prev.removed.filter((id) => id !== attachmentId),
        }));
      }
      for (const each of state.list) {
        if (each.file === null) continue;
        const form = new FormData();
        form.append('file', each.file);
        const saved = await runRequest(() =>
          client.POST('/quality/inspection-plan-versions/{inspectionPlanVersionId}/attachments', {
            params: { header: { 'Idempotency-Key': createIdempotencyKey() }, path },
            body: form as unknown as { file: string },
          }),
        );
        setState((prev) => ({
          ...prev,
          list: prev.list.map((item) =>
            item.key === each.key
              ? { ...item, attachmentId: saved.attachmentId, file: null }
              : item,
          ),
        }));
      }
      await queryClient.invalidateQueries({ queryKey: filesKey(versionId) });
    } catch (cause) {
      setError(toApiError(cause));
    } finally {
      setIsSaving(false);
    }
  };

  return { list, isDirty, isSaving, error, add, remove, reset, save };
};

export type VersionFileDraft = ReturnType<typeof useVersionFileDraft>;

/**
 * 버전 상세 「첨부 파일」 줄(사용자 결정 2026-12-07) — 고객 기준서 같은 근거 원본 파일을 버전에 붙여 둔다. 엑셀을 읽어 반영하지
 * 않는다. 읽기에서는 이름을 눌러 내려받고, 수정 모드(작성중 버전)에서는 「파일 첨부」로 붙이고 휴지통으로 뺀 뒤 [임시 저장]한다.
 */
export const VersionFiles = ({
  files,
  draft,
  isEditable,
}: {
  files: UseQueryResult<VersionFile[]>;
  draft: VersionFileDraft;
  isEditable: boolean;
}) => {
  const { client } = useApiClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const [problems, setProblems] = useState<{ name: string; problem: VersionFileProblem }[]>([]);
  const [downloadError, setDownloadError] = useState<ApiError | null>(null);
  const { list } = draft;

  const onFile = (event: ChangeEvent<HTMLInputElement>): void => {
    const picked = Array.from(event.target.files ?? []);
    event.target.value = '';
    const rejected: { name: string; problem: VersionFileProblem }[] = [];
    for (const file of picked) {
      const problem = versionFileProblem(file);
      if (problem === null) draft.add(file);
      else rejected.push({ name: file.name, problem });
    }
    setProblems(rejected);
  };

  /* 내려받기 — 내용을 받아 원래 파일 이름으로 저장한다. */
  const download = async (attachmentId: number, fileName: string): Promise<void> => {
    setDownloadError(null);
    try {
      const blob = (await runRequest(() =>
        client.GET('/app/attachments/{attachmentId}/content', {
          params: { path: { attachmentId } },
          parseAs: 'blob',
        }),
      )) as Blob;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = fileName;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (cause) {
      setDownloadError(toApiError(cause));
    }
  };

  const body = (): ReactNode => {
    if (files.isError) {
      return <LoadErrorBanner error={files.error} onRetry={() => void files.refetch()} />;
    }
    if (files.data === undefined) {
      return (
        <div role="status" aria-label={t.filesLoading}>
          <SkeletonText lines={1} />
        </div>
      );
    }
    if (!isEditable && list.length === 0) {
      return <p className="inspection-standard-setting-empty">{t.filesNone}</p>;
    }
    return (
      <>
        {problems.length > 0 && (
          <div className="banner-slot">
            <AlertBanner
              variant="error"
              title={
                problems.some((each) => each.problem === 'tooLarge')
                  ? t.fileTooLarge
                  : t.fileInvalid
              }
              dismissLabel={messages.common.close}
              onDismiss={() => setProblems([])}
            >
              {problems.map((each) => (
                <div key={each.name}>{t.fileRejected(each.name)}</div>
              ))}
            </AlertBanner>
          </div>
        )}
        <PlanActionBanner error={draft.error ?? downloadError} />
        {isEditable && (
          <span hidden>
            <input
              ref={fileInput}
              type="file"
              multiple
              accept={FILE_ACCEPT}
              hidden
              data-testid="version-file-input"
              onChange={onFile}
            />
          </span>
        )}
        <ul className="inspection-standard-files">
          {list.map((each) => (
            <li key={each.key} className="inspection-standard-file">
              <Icon name="description" size={18} aria-hidden />
              {each.attachmentId !== null && each.file === null ? (
                <button
                  type="button"
                  className="inspection-standard-file-name is-link"
                  aria-label={t.fileDownload(each.fileName)}
                  title={each.fileName}
                  onClick={() => void download(each.attachmentId as number, each.fileName)}
                >
                  {each.fileName}
                </button>
              ) : (
                <span className="inspection-standard-file-name" title={each.fileName}>
                  {each.fileName}
                </span>
              )}
              <span className="inspection-standard-file-size">{fileSizeText(each.byteSize)}</span>
              {each.file !== null && (
                <span className="inspection-standard-file-new">{t.fileUnsaved}</span>
              )}
              {isEditable && (
                <IconButton
                  icon="delete"
                  size="sm"
                  aria-label={t.fileRemove(each.fileName)}
                  disabled={draft.isSaving}
                  onClick={() => draft.remove(each.key)}
                />
              )}
            </li>
          ))}
        </ul>
        {isEditable && (
          <button
            type="button"
            className="inspection-standard-file-add"
            disabled={draft.isSaving}
            onClick={() => {
              setProblems([]);
              fileInput.current?.click();
            }}
          >
            <Icon name="attach_file" size={18} aria-hidden />
            {t.fileAdd}
          </button>
        )}
      </>
    );
  };

  return (
    <VersionSettingRow
      title={t.rowFiles}
      {...(files.data !== undefined && !isEditable
        ? { summary: t.rowFilesCount(list.length) }
        : {})}
    >
      {body()}
    </VersionSettingRow>
  );
};
