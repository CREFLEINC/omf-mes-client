import { AlertBanner, Button, Dialog, Icon, SkeletonText } from '@crefle/web-ui';
import { createIdempotencyKey, type ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react';

import { useApiClient } from '../../patterns/api-context';
import {
  InspectionDrawingImages,
  type InspectionDrawing,
} from '../../patterns/inspection-drawings';
import { runRequest, toApiError } from '../../patterns/request';
import { LoadErrorBanner } from '../../patterns/load-error-banner';
import { PlanActionBanner } from './plan-action-banner';
import { VersionSettingRow } from './version-setting-row';

const t = messages.inspectionStandard.versionSection;

const MAX_DRAWING_BYTES = 10 * 1024 * 1024;
const DRAWING_TYPES = ['image/png', 'image/jpeg'];

export type DrawingProblem = 'invalid' | 'tooLarge' | 'duplicate';

export const drawingFileProblem = (file: File): DrawingProblem | null => {
  if (!DRAWING_TYPES.includes(file.type)) return 'invalid';
  if (file.size > MAX_DRAWING_BYTES) return 'tooLarge';
  return null;
};

const PROBLEM_ORDER: readonly DrawingProblem[] = ['duplicate', 'invalid', 'tooLarge'];
const problemTitle: Record<DrawingProblem, string> = {
  duplicate: t.drawingDuplicate,
  invalid: t.drawingFileInvalid,
  tooLarge: t.drawingFileTooLarge,
};
const problemLine: Record<DrawingProblem, (name: string) => string> = {
  duplicate: t.drawingDuplicateFile,
  invalid: t.drawingRejectedFile,
  tooLarge: t.drawingRejectedFile,
};

const sameBytes = async (a: Blob, b: Blob): Promise<boolean> => {
  if (a.size !== b.size) return false;
  const [left, right] = await Promise.all([a.arrayBuffer(), b.arrayBuffer()]);
  const x = new Uint8Array(left);
  const y = new Uint8Array(right);
  return x.every((byte, at) => byte === y[at]);
};

export const isDuplicateDrawing = async (
  file: Blob,
  drawings: readonly { blob: Blob }[],
): Promise<boolean> => {
  for (const drawing of drawings) {
    if (await sameBytes(file, drawing.blob)) return true;
  }
  return false;
};

interface DraftDrawing {
  key: number;
  attachmentId: number | null;
  blob: Blob;
  file: File | null;
}

interface DraftState {
  versionId: number | null;
  list: DraftDrawing[];
  removed: number[];
}

const fromServer = (
  versionId: number | null,
  drawings: readonly InspectionDrawing[],
): DraftState => ({
  versionId,
  list: drawings.map((drawing) => ({ ...drawing, key: drawing.attachmentId, file: null })),
  removed: [],
});

export const useVersionDrawingDraft = (
  versionId: number | null,
  drawings: UseQueryResult<InspectionDrawing[]>,
) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const [state, setState] = useState<DraftState>(() => fromServer(null, []));
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const nextKey = useRef(-1);
  const takeKey = (): number => {
    const key = nextKey.current;
    nextKey.current -= 1;
    return key;
  };

  const isCurrent = state.versionId === versionId;
  const isDirty =
    isCurrent && (state.removed.length > 0 || state.list.some((drawing) => drawing.file !== null));

  const [seededFrom, setSeededFrom] = useState<{
    versionId: number | null;
    data: InspectionDrawing[] | undefined;
  }>({ versionId: null, data: undefined });
  if (seededFrom.versionId !== versionId || seededFrom.data !== drawings.data) {
    setSeededFrom({ versionId, data: drawings.data });
    if (seededFrom.versionId !== versionId) setError(null);
    if (drawings.data !== undefined && !isDirty) setState(fromServer(versionId, drawings.data));
  }

  const list = isCurrent ? state.list : fromServer(versionId, drawings.data ?? []).list;

  const add = (file: File): void => {
    const key = takeKey();
    setState((prev) => ({
      ...prev,
      list: [...prev.list, { key, attachmentId: null, blob: file, file }],
    }));
  };

  const replace = (index: number, file: File): void => {
    const key = takeKey();
    setState((prev) => ({
      ...prev,
      list: prev.list.map((drawing, at) =>
        at === index ? { ...drawing, key, blob: file, file } : drawing,
      ),
    }));
  };

  const remove = (index: number): void => {
    setState((prev) => {
      const target = prev.list[index];
      if (target === undefined) return prev;
      return {
        ...prev,
        list: prev.list.filter((_, at) => at !== index),
        removed:
          target.attachmentId === null ? prev.removed : [...prev.removed, target.attachmentId],
      };
    });
  };

  const reset = (): void => {
    setError(null);
    setState(fromServer(versionId, drawings.data ?? []));
  };

  const save = async (): Promise<void> => {
    if (versionId === null) return;
    const path = { inspectionPlanVersionId: versionId };
    setIsSaving(true);
    setError(null);
    try {
      for (const attachmentId of state.removed) {
        await runRequest(() =>
          client.DELETE(
            '/quality/inspection-plan-versions/{inspectionPlanVersionId}/drawings/{attachmentId}',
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
      for (const drawing of state.list) {
        const { file, attachmentId } = drawing;
        if (file === null) continue;
        const form = new FormData();
        form.append('file', file);
        const header = { 'Idempotency-Key': createIdempotencyKey() };
        const saved = await runRequest(() =>
          attachmentId === null
            ? client.POST('/quality/inspection-plan-versions/{inspectionPlanVersionId}/drawings', {
                params: { header, path },
                body: form,
              })
            : client.PUT(
                '/quality/inspection-plan-versions/{inspectionPlanVersionId}/drawings/{attachmentId}',
                { params: { header, path: { ...path, attachmentId } }, body: form },
              ),
        );
        setState((prev) => ({
          ...prev,
          list: prev.list.map((each) =>
            each.key === drawing.key
              ? { ...each, attachmentId: saved.attachmentId, file: null }
              : each,
          ),
        }));
      }
      await queryClient.invalidateQueries({ queryKey: ['inspection-drawings', versionId] });
    } catch (cause) {
      setError(toApiError(cause));
    } finally {
      setIsSaving(false);
    }
  };

  return { list, isDirty, isSaving, error, add, replace, remove, reset, save };
};

export type VersionDrawingDraft = ReturnType<typeof useVersionDrawingDraft>;

type Pick = { kind: 'add' } | { kind: 'replace'; index: number };

export const VersionDrawings = ({
  drawings,
  draft,
  isEditable,
}: {
  drawings: UseQueryResult<InspectionDrawing[]>;
  draft: VersionDrawingDraft;
  isEditable: boolean;
}) => {
  const fileInput = useRef<HTMLInputElement>(null);
  const [current, setCurrent] = useState(0);
  const [pick, setPick] = useState<Pick>({ kind: 'add' });
  const [removing, setRemoving] = useState<number | null>(null);
  const [isEnlarged, setIsEnlarged] = useState(false);
  const [problems, setProblems] = useState<{ name: string; problem: DrawingProblem }[]>([]);

  const { list } = draft;
  const shown = Math.min(current, Math.max(list.length - 1, 0));
  const images = useMemo<InspectionDrawing[]>(
    () => list.map((drawing) => ({ attachmentId: drawing.key, blob: drawing.blob })),
    [list],
  );

  const tileUrls = useMemo(
    () => (isEditable ? list.map((drawing) => URL.createObjectURL(drawing.blob)) : []),
    [isEditable, list],
  );
  useEffect(() => () => tileUrls.forEach((url) => URL.revokeObjectURL(url)), [tileUrls]);

  const openPicker = (next: Pick): void => {
    setPick(next);
    setProblems([]);
    const input = fileInput.current;
    if (input === null) return;
    input.multiple = next.kind === 'add';
    input.click();
  };

  const onFile = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;
    const accepted: File[] = [];
    const rejected: { name: string; problem: DrawingProblem }[] = [];
    for (const file of files) {
      const problem =
        drawingFileProblem(file) ??
        ((await isDuplicateDrawing(file, [...list, ...accepted.map((blob) => ({ blob }))]))
          ? 'duplicate'
          : null);
      if (problem === null) accepted.push(file);
      else rejected.push({ name: file.name, problem });
    }
    setProblems(rejected);
    if (pick.kind === 'replace') {
      if (accepted[0] !== undefined) draft.replace(pick.index, accepted[0]);
      return;
    }
    if (accepted.length === 0) return;
    accepted.forEach((file) => draft.add(file));
    setCurrent(list.length + accepted.length - 1);
  };

  const isLoaded = !drawings.isError && drawings.data !== undefined;

  const fileInputNode = (
    <input
      ref={fileInput}
      type="file"
      accept={DRAWING_TYPES.join(',')}
      hidden
      data-testid="drawing-file-input"
      onChange={(event) => void onFile(event)}
    />
  );

  const body = (): ReactNode => {
    if (drawings.isError) {
      return <LoadErrorBanner error={drawings.error} onRetry={() => void drawings.refetch()} />;
    }
    if (drawings.data === undefined) {
      return (
        <div role="status" aria-label={t.drawingsLoading}>
          <SkeletonText lines={3} />
        </div>
      );
    }
    return renderLoaded();
  };

  const renderLoaded = (): ReactNode => (
    <>
      {PROBLEM_ORDER.map((problem) => {
        const names = problems.filter((each) => each.problem === problem).map((each) => each.name);
        if (names.length === 0) return null;
        return (
          <div key={problem} className="banner-slot">
            <AlertBanner
              variant="error"
              title={problemTitle[problem]}
              dismissLabel={messages.common.close}
              onDismiss={() =>
                setProblems((prev) => prev.filter((each) => each.problem !== problem))
              }
            >
              {names.map((name) => (
                <div key={name}>{problemLine[problem](name)}</div>
              ))}
            </AlertBanner>
          </div>
        );
      })}
      <PlanActionBanner error={draft.error} />

      {isEditable && <span hidden>{fileInputNode}</span>}
      {isEditable ? (
        <div className="inspection-standard-drawing-tiles">
          {list.map((drawing, index) => (
            <div key={drawing.key} className="inspection-standard-drawing-tile">
              <img src={tileUrls[index]} alt={t.drawingAlt(index + 1)} />
              <div className="inspection-standard-drawing-tile-actions">
                <button
                  type="button"
                  className="inspection-standard-drawing-tile-button"
                  aria-label={t.drawingReplaceOf(index + 1)}
                  title={t.drawingReplace}
                  disabled={draft.isSaving}
                  onClick={() => openPicker({ kind: 'replace', index })}
                >
                  <Icon name="swap_horiz" size={18} aria-hidden />
                </button>
                <button
                  type="button"
                  className="inspection-standard-drawing-tile-button is-remove"
                  aria-label={t.drawingRemoveOf(index + 1)}
                  title={t.drawingRemove}
                  disabled={draft.isSaving}
                  onClick={() => setRemoving(index)}
                >
                  <Icon name="close" size={18} aria-hidden />
                </button>
              </div>
            </div>
          ))}
          <button
            type="button"
            className="inspection-standard-drawing-tile is-add"
            disabled={draft.isSaving}
            onClick={() => openPicker({ kind: 'add' })}
          >
            <span aria-hidden="true">+</span>
            {t.drawingAdd}
          </button>
        </div>
      ) : list.length === 0 ? (
        <p className="inspection-standard-setting-empty">{t.drawingsNone}</p>
      ) : (
        <div className="inspection-standard-drawing-view">
          <InspectionDrawingImages
            drawings={images}
            altOf={t.drawingAlt}
            labels={{ prev: t.drawingPrev, next: t.drawingNext }}
            current={shown}
            onCurrentChange={setCurrent}
            enlarge={{ label: t.drawingEnlarge, onOpen: () => setIsEnlarged(true) }}
          />
        </div>
      )}

      {isEnlarged && !isEditable && list.length > 0 && (
        <Dialog
          open
          size="lg"
          className="inspection-drawing-zoom-dialog"
          title={t.rowDrawings}
          showCloseButton={false}
          onClose={() => setIsEnlarged(false)}
          footer={
            <Button variant="outlined" onClick={() => setIsEnlarged(false)}>
              {messages.common.close}
            </Button>
          }
        >
          <div className="inspection-drawing-zoom">
            <InspectionDrawingImages
              drawings={images}
              altOf={t.drawingAlt}
              labels={{ prev: t.drawingPrev, next: t.drawingNext }}
              current={shown}
              onCurrentChange={setCurrent}
            />
          </div>
        </Dialog>
      )}

      {removing !== null && (
        <Dialog
          className="dialog-icon-delete"
          open
          size="md"
          title={t.drawingRemoveTitle}
          closeOnBackdropClick={false}
          showCloseButton={false}
          onClose={() => setRemoving(null)}
          footer={
            <>
              <Button variant="outlined" onClick={() => setRemoving(null)}>
                {messages.common.cancel}
              </Button>
              <Button
                onClick={() => {
                  draft.remove(removing);
                  setCurrent((at) => Math.max(Math.min(at, list.length - 2), 0));
                  setRemoving(null);
                }}
              >
                {t.drawingRemoveConfirm}
              </Button>
            </>
          }
        >
          <div className="dialog-stack">
            <p>{t.drawingRemoveBody(removing + 1)}</p>
            <p className="field-note">{t.drawingRemoveNote}</p>
          </div>
        </Dialog>
      )}
    </>
  );

  return (
    <VersionSettingRow
      title={t.rowDrawings}
      {...(isLoaded && !isEditable ? { summary: t.rowDrawingsCount(list.length) } : {})}
    >
      {body()}
    </VersionSettingRow>
  );
};
