import type { ApiError, components } from '@omf-mes/api-client';
import { createIdempotencyKey } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { requireIfMatch, type WriteHeaders } from '../../patterns/master';
import { ApiRequestError, runRequest, toApiError } from '../../patterns/request';
import { toReplaceBody, type LayoutDraft } from './layout-draft';
import { layoutKeys, layoutPath, useDrawingUpload } from './queries';
import type { LayoutView } from './types';

type WarehouseLayout = components['schemas']['WarehouseLayout'];
type WarehouseLayoutReplace = components['schemas']['WarehouseLayoutReplace'];
type Attachment = components['schemas']['Attachment'];

export type DrawingReplacePhase = 'idle' | 'uploading' | 'saving';

export type DrawingReplaceStep = 'upload' | 'save';

export type RefetchLayout = () => Promise<{
  data?: LayoutView | undefined;
  isSuccess: boolean;
}>;

export interface DrawingReplaceOptions {
  warehouseId: number | null;
  currentDrawingAttachmentId: number | null;
  refetchLayout: RefetchLayout;
  onReplaced?: () => void;
}

export interface DrawingReplaceResult {
  phase: DrawingReplacePhase;
  isBusy: boolean;
  pendingAttachmentId: number | null;
  error: ApiError | null;
  errorStep: DrawingReplaceStep | null;
  fileError: string | null;
  clearFileError: () => void;
  start: (file: File) => void;
  retrySave: () => void;
  reset: () => void;
}

interface SaveInput {
  warehouseId: number;
  attachmentId: number;
  baselineDrawingId: number | null;
}

const reloadNeeded = (): ApiError => ({
  kind: 'validation',
  errors: [{ scope: 'screen', code: 'STALE_TOKEN', message: messages.save.staleToken }],
});

export const useDrawingReplace = (options: DrawingReplaceOptions): DrawingReplaceResult => {
  const { client, etags } = useApiClient();
  const queryClient = useQueryClient();

  const [pendingAttachmentId, setPendingAttachmentId] = useState<number | null>(null);
  const [saveError, setSaveError] = useState<ApiError | null>(null);

  const pickedFile = useRef<File | null>(null);

  const savedKey = useRef<{ signature: string; key: string } | null>(null);

  const idempotencyKeyFor = (body: WarehouseLayoutReplace): string => {
    const signature = JSON.stringify(body);

    if (savedKey.current === null || savedKey.current.signature !== signature) {
      savedKey.current = { signature, key: createIdempotencyKey() };
    }

    return savedKey.current.key;
  };

  const serverMarkers = (warehouseId: number): LayoutDraft => {
    const layout = queryClient.getQueryData<LayoutView>(layoutKeys.layout(warehouseId));

    if (layout === undefined) throw new ApiRequestError(reloadNeeded());

    return layout.markers;
  };

  const putLayout = (input: SaveInput, markers: LayoutDraft): Promise<WarehouseLayout> => {
    const body = toReplaceBody(markers, input.attachmentId);
    const headers: WriteHeaders = { 'Idempotency-Key': idempotencyKeyFor(body) };
    const ifMatch = etags.ifMatch(layoutPath(input.warehouseId));

    if (ifMatch !== undefined) headers['If-Match'] = ifMatch;

    return runRequest(() =>
      client.PUT('/mdm/warehouses/{warehouseId}/layout', {
        params: {
          path: { warehouseId: input.warehouseId },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': requireIfMatch(headers),
          },
        },
        body,
      }),
    );
  };

  const save = useMutation({
    mutationFn: async (input: SaveInput): Promise<WarehouseLayout> => {
      try {
        return await putLayout(input, serverMarkers(input.warehouseId));
      } catch (cause) {
        if (toApiError(cause).kind !== 'conflict') throw cause;

        const refetched = await options.refetchLayout();
        const fresh = refetched.data;

        if (
          !refetched.isSuccess ||
          fresh === undefined ||
          fresh.drawingAttachmentId !== input.baselineDrawingId
        ) {
          throw cause;
        }

        savedKey.current = null;

        return await putLayout(input, fresh.markers);
      }
    },
    onSuccess: () => {
      savedKey.current = null;
      pickedFile.current = null;
      setPendingAttachmentId(null);
      setSaveError(null);

      void queryClient.invalidateQueries({
        queryKey: layoutKeys.all,
        predicate: (query) => query.queryKey[1] !== 'drawing',
      });
      options.onReplaced?.();
    },
    onError: (cause) => {
      setSaveError(toApiError(cause));
    },
  });

  const startSave = (warehouseId: number, attachmentId: number): void => {
    save.mutate({
      warehouseId,
      attachmentId,
      baselineDrawingId: options.currentDrawingAttachmentId,
    });
  };

  const upload = useDrawingUpload(options.warehouseId, (attachment: Attachment) => {
    const warehouseId = options.warehouseId;

    if (warehouseId === null) return;

    if (pickedFile.current !== null) {
      queryClient.setQueryData(layoutKeys.drawing(attachment.attachmentId), pickedFile.current);
    }

    setPendingAttachmentId(attachment.attachmentId);
    startSave(warehouseId, attachment.attachmentId);
  });

  const phase: DrawingReplacePhase = save.isPending
    ? 'saving'
    : upload.isSaving
      ? 'uploading'
      : 'idle';
  const isBusy = phase !== 'idle';
  const fileError = upload.fieldErrors.file ?? null;

  const clearFileError = (): void => {
    upload.clearFieldError('file');
  };

  const start = (file: File): void => {
    const warehouseId = options.warehouseId;

    if (warehouseId === null || isBusy) return;

    setSaveError(null);
    setPendingAttachmentId(null);
    pickedFile.current = file;
    upload.write({ file });
  };

  const retrySave = (): void => {
    const warehouseId = options.warehouseId;

    if (warehouseId === null || pendingAttachmentId === null || isBusy) return;

    setSaveError(null);
    startSave(warehouseId, pendingAttachmentId);
  };

  const reset = (): void => {
    setPendingAttachmentId(null);
    setSaveError(null);
    pickedFile.current = null;
    savedKey.current = null;
    upload.reset();
    save.reset();
  };

  return {
    phase,
    isBusy,
    pendingAttachmentId,
    error: saveError ?? upload.error,
    errorStep:
      saveError !== null ? 'save' : upload.error !== null || fileError !== null ? 'upload' : null,
    fileError,
    clearFileError,
    start,
    retrySave,
    reset,
  };
};
