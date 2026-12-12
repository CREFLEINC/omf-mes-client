import { act, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { useLayout } from './queries';
import { DEFAULT_MARKER_SHAPE } from './layout-draft';
import { useDrawingReplace } from './use-drawing-replace';

const WAREHOUSE_ID = 12;
const LAYOUT_PATH = `/mdm/warehouses/${String(WAREHOUSE_ID)}/layout`;
const UPLOAD_PATH = '/app/attachments';
const NEW_ATTACHMENT_ID = 5001;

const pathOf = (request: Request): string => new URL(request.url).pathname;

interface MarkerSeed {
  locationId: number;
  x: number;
  y: number;
}

interface LayoutSeed {
  etag: string;
  drawingAttachmentId: number | null;
  markers: MarkerSeed[];
}

interface ReplaceBody {
  markers: MarkerSeed[];
  drawingAttachmentId?: number;
}

interface PutRecord {
  headers: Headers;
  body: ReplaceBody;
}

interface UploadRecord {
  headers: Headers;
  text: string;
}

const formField = (text: string, name: string): string | null =>
  new RegExp(`name="${name}"\\r?\\n\\r?\\n([^\\r\\n]*)`).exec(text)?.[1] ?? null;

const formFileName = (text: string): string | null =>
  /name="file"; filename="([^"]*)"/.exec(text)?.[1] ?? null;

const attachmentBody = (attachmentId: number) => ({
  attachmentId,
  targetTypeCode: 'WAREHOUSE',
  targetId: WAREHOUSE_ID,
  fileName: 'layout.png',
  contentType: 'image/png',
  byteSize: 4,
  uploadedAt: '2026-09-15T09:00:00+09:00',
});

const drawingFile = (name = 'layout.png'): File =>
  new File([new Uint8Array([137, 80, 78, 71])], name, { type: 'image/png' });

const layoutResponse = (seed: LayoutSeed): Response =>
  jsonResponse(
    {
      warehouseId: WAREHOUSE_ID,
      ...(seed.drawingAttachmentId === null
        ? {}
        : { drawingAttachmentId: seed.drawingAttachmentId }),
      markers: seed.markers,
    },
    { headers: { ETag: seed.etag } },
  );

const conflictResponse = (): Response =>
  jsonResponse(
    { conflictCause: 'user', message: '다른 사용자가 먼저 수정했습니다.' },
    { status: 409 },
  );

const deferred = (): { promise: Promise<Response>; settle: (response: Response) => void } => {
  let settle!: (response: Response) => void;
  const promise = new Promise<Response>((resolve) => {
    settle = resolve;
  });

  return { promise, settle };
};

interface Script {
  layouts: LayoutSeed[];
  layoutFailsAt?: number;
  upload?: () => Response | Promise<Response>;
  puts?: (() => Response | Promise<Response>)[];
}

const renderReplace = (script: Script) => {
  const layoutGets: Request[] = [];
  const uploads: UploadRecord[] = [];
  const puts: PutRecord[] = [];
  const putResponders = script.puts ?? [];

  const at = <T,>(list: T[], index: number): T => list[Math.min(index, list.length - 1)] as T;

  const routes: StubRoute[] = [
    {
      match: (request) => request.method === 'GET' && pathOf(request) === LAYOUT_PATH,
      respond: (request) => {
        const index = layoutGets.length;

        layoutGets.push(request);

        return script.layoutFailsAt === index
          ? jsonResponse({ message: '서버에 문제가 있습니다.' }, { status: 500 })
          : layoutResponse(at(script.layouts, index));
      },
    },
    {
      match: (request) => request.method === 'POST' && pathOf(request) === UPLOAD_PATH,
      respond: async (request) => {
        uploads.push({
          headers: new Headers(request.headers),
          text: await request.clone().text(),
        });

        return (
          script.upload ?? (() => jsonResponse(attachmentBody(NEW_ATTACHMENT_ID), { status: 201 }))
        )();
      },
    },
    {
      match: (request) => request.method === 'PUT' && pathOf(request) === LAYOUT_PATH,
      respond: async (request) => {
        const index = puts.length;

        puts.push({
          headers: new Headers(request.headers),
          body: (await request.clone().json()) as ReplaceBody,
        });

        return putResponders.length === 0
          ? layoutResponse({ ...at(script.layouts, 99), etag: '"99"' })
          : at(putResponders, index)();
      },
    },
  ];

  const onReplaced = vi.fn();
  const rendered = renderHookWithProviders(
    () => {
      const layout = useLayout(WAREHOUSE_ID);
      const replace = useDrawingReplace({
        warehouseId: WAREHOUSE_ID,
        currentDrawingAttachmentId: layout.data?.drawingAttachmentId ?? null,
        refetchLayout: layout.refetch,
        onReplaced,
      });

      return { layout, replace };
    },
    { fetch: createStubFetch(routes) },
  );

  return { ...rendered, layoutGets, uploads, puts, onReplaced };
};

const loaded = async (result: { current: { layout: { isSuccess: boolean } } }): Promise<void> => {
  await waitFor(() => {
    expect(result.current.layout.isSuccess).toBe(true);
  });
};

const KEY_HEADER = 'Idempotency-Key';

describe('useDrawingReplace — 올리기와 저장을 잇는다', () => {
  it('⭐ 올리기 → 저장 순서로 부르고 단계가 uploading → saving → idle 로 지난다', async () => {
    const upload = deferred();
    const put = deferred();
    const { result, uploads, puts, onReplaced } = renderReplace({
      layouts: [
        { etag: '"7"', drawingAttachmentId: null, markers: [{ locationId: 7, x: 0.1, y: 0.2 }] },
      ],
      upload: () => upload.promise,
      puts: [() => put.promise],
    });

    await loaded(result);
    expect(result.current.replace.phase).toBe('idle');

    act(() => {
      result.current.replace.start(drawingFile());
    });

    await waitFor(() => {
      expect(result.current.replace.phase).toBe('uploading');
    });
    expect(puts).toHaveLength(0);

    await act(async () => {
      upload.settle(jsonResponse(attachmentBody(NEW_ATTACHMENT_ID), { status: 201 }));
      await upload.promise;
    });

    await waitFor(() => {
      expect(result.current.replace.phase).toBe('saving');
    });
    expect(result.current.replace.pendingAttachmentId).toBe(NEW_ATTACHMENT_ID);

    const sent = uploads[0];

    expect(uploads).toHaveLength(1);
    expect(formField(sent?.text ?? '', 'targetTypeCode')).toBe('WAREHOUSE');
    expect(formField(sent?.text ?? '', 'targetId')).toBe(String(WAREHOUSE_ID));
    expect(formFileName(sent?.text ?? '')).not.toBeNull();
    expect(sent?.text).toContain('Content-Type: image/png');
    expect(sent?.headers.get(KEY_HEADER)).not.toBeNull();
    expect(sent?.headers.get('Content-Type')).toMatch(/^multipart\/form-data; boundary=/);

    await act(async () => {
      put.settle(
        layoutResponse({
          etag: '"8"',
          drawingAttachmentId: NEW_ATTACHMENT_ID,
          markers: [{ locationId: 7, x: 0.1, y: 0.2 }],
        }),
      );
      await put.promise;
    });

    await waitFor(() => {
      expect(result.current.replace.phase).toBe('idle');
    });

    expect(puts).toHaveLength(1);
    expect(puts[0]?.headers.get('If-Match')).toBe('"7"');
    expect(puts[0]?.headers.get(KEY_HEADER)).not.toBeNull();
    expect(puts[0]?.body.drawingAttachmentId).toBe(NEW_ATTACHMENT_ID);
    expect(puts[0]?.body.markers).toEqual([
      { locationId: 7, x: 0.1, y: 0.2, ...DEFAULT_MARKER_SHAPE },
    ]);

    expect(onReplaced).toHaveBeenCalledTimes(1);
    expect(result.current.replace.pendingAttachmentId).toBeNull();
    expect(result.current.replace.error).toBeNull();
    expect(result.current.replace.errorStep).toBeNull();
  });

  it('⛔ 점이 이미 있는 배치에도 새 도면 id 를 싣는다 — 빠지면 서버가 도면을 지운다', async () => {
    const { result, puts } = renderReplace({
      layouts: [
        {
          etag: '"7"',
          drawingAttachmentId: 100,
          markers: [
            { locationId: 7, x: 0.1, y: 0.2 },
            { locationId: 8, x: 0.3, y: 0.4 },
          ],
        },
      ],
    });

    await loaded(result);

    act(() => {
      result.current.replace.start(drawingFile());
    });

    await waitFor(() => {
      expect(puts).toHaveLength(1);
    });

    expect(puts[0]?.body.drawingAttachmentId).toBe(NEW_ATTACHMENT_ID);
    expect(Object.keys(puts[0]?.body ?? {}).sort()).toEqual(['drawingAttachmentId', 'markers']);
    expect(puts[0]?.body.markers.map((marker) => marker.locationId)).toEqual([7, 8]);
  });

  it('⭐ 409 인데 도면이 그대로면 새 점·새 토큰으로 딱 한 번 다시 보낸다', async () => {
    const { result, puts, onReplaced } = renderReplace({
      layouts: [
        { etag: '"7"', drawingAttachmentId: 100, markers: [{ locationId: 7, x: 0.1, y: 0.2 }] },
        {
          etag: '"9"',
          drawingAttachmentId: 100,
          markers: [
            { locationId: 7, x: 0.1, y: 0.2 },
            { locationId: 9, x: 0.5, y: 0.6 },
          ],
        },
      ],
      puts: [
        conflictResponse,
        () =>
          layoutResponse({
            etag: '"10"',
            drawingAttachmentId: NEW_ATTACHMENT_ID,
            markers: [{ locationId: 7, x: 0.1, y: 0.2 }],
          }),
      ],
    });

    await loaded(result);

    act(() => {
      result.current.replace.start(drawingFile());
    });

    await waitFor(() => {
      expect(onReplaced).toHaveBeenCalledTimes(1);
    });

    expect(puts).toHaveLength(2);
    expect(puts[0]?.headers.get('If-Match')).toBe('"7"');
    expect(puts[1]?.headers.get('If-Match')).toBe('"9"');
    expect(puts[1]?.body.markers.map((marker) => marker.locationId)).toEqual([7, 9]);
    expect(puts[1]?.body.drawingAttachmentId).toBe(NEW_ATTACHMENT_ID);
    expect(puts[1]?.headers.get(KEY_HEADER)).not.toBe(puts[0]?.headers.get(KEY_HEADER));

    expect(result.current.replace.phase).toBe('idle');
    expect(result.current.replace.pendingAttachmentId).toBeNull();
    expect(result.current.replace.error).toBeNull();
  });

  it('⛔ 409 뒤 재조회가 실패하면 다시 보내지 않는다 — 옛 토큰으로는 나가지 않는다', async () => {
    const { result, puts, layoutGets, onReplaced } = renderReplace({
      layouts: [
        { etag: '"7"', drawingAttachmentId: 100, markers: [{ locationId: 7, x: 0.1, y: 0.2 }] },
      ],
      layoutFailsAt: 1,
      puts: [conflictResponse],
    });

    await loaded(result);

    act(() => {
      result.current.replace.start(drawingFile());
    });

    await waitFor(() => {
      expect(result.current.replace.error?.kind).toBe('conflict');
    });

    expect(layoutGets).toHaveLength(2);
    expect(puts).toHaveLength(1);
    expect(result.current.replace.errorStep).toBe('save');
    expect(result.current.replace.pendingAttachmentId).toBe(NEW_ATTACHMENT_ID);
    expect(result.current.replace.phase).toBe('idle');
    expect(onReplaced).not.toHaveBeenCalled();
  });

  it('⛔ 409 재시도는 점이 그대로여도 새 멱등 키로 나간다', async () => {
    const sameMarkers = [{ locationId: 7, x: 0.1, y: 0.2 }];
    const { result, puts, onReplaced } = renderReplace({
      layouts: [
        { etag: '"7"', drawingAttachmentId: 100, markers: sameMarkers },
        { etag: '"9"', drawingAttachmentId: 100, markers: sameMarkers },
      ],
      puts: [
        conflictResponse,
        () =>
          layoutResponse({
            etag: '"10"',
            drawingAttachmentId: NEW_ATTACHMENT_ID,
            markers: sameMarkers,
          }),
      ],
    });

    await loaded(result);

    act(() => {
      result.current.replace.start(drawingFile());
    });

    await waitFor(() => {
      expect(onReplaced).toHaveBeenCalledTimes(1);
    });

    expect(puts).toHaveLength(2);
    expect(puts[1]?.body).toEqual(puts[0]?.body);
    expect(puts[1]?.headers.get(KEY_HEADER)).not.toBe(puts[0]?.headers.get(KEY_HEADER));
    expect(puts[1]?.headers.get('If-Match')).toBe('"9"');
  });

  it('⛔ 409 인데 도면이 바뀌었으면 멈춘다 — 남이 올린 도면을 덮지 않는다', async () => {
    const { result, puts, onReplaced } = renderReplace({
      layouts: [
        { etag: '"7"', drawingAttachmentId: 100, markers: [{ locationId: 7, x: 0.1, y: 0.2 }] },
        { etag: '"9"', drawingAttachmentId: 777, markers: [{ locationId: 7, x: 0.1, y: 0.2 }] },
      ],
      puts: [conflictResponse],
    });

    await loaded(result);

    act(() => {
      result.current.replace.start(drawingFile());
    });

    await waitFor(() => {
      expect(result.current.replace.error?.kind).toBe('conflict');
    });

    expect(puts).toHaveLength(1);
    expect(result.current.replace.errorStep).toBe('save');
    expect(result.current.replace.pendingAttachmentId).toBe(NEW_ATTACHMENT_ID);
    expect(result.current.replace.phase).toBe('idle');
    expect(onReplaced).not.toHaveBeenCalled();
  });

  it('⭐ 저장만 실패하면 다시 올리지 않고 저장만 다시 보낸다', async () => {
    const { result, uploads, puts } = renderReplace({
      layouts: [
        { etag: '"7"', drawingAttachmentId: null, markers: [{ locationId: 7, x: 0.1, y: 0.2 }] },
      ],
      puts: [
        () => {
          throw new Error('연결이 끊겼습니다');
        },
        () =>
          layoutResponse({
            etag: '"8"',
            drawingAttachmentId: NEW_ATTACHMENT_ID,
            markers: [{ locationId: 7, x: 0.1, y: 0.2 }],
          }),
      ],
    });

    await loaded(result);

    act(() => {
      result.current.replace.start(drawingFile());
    });

    await waitFor(() => {
      expect(result.current.replace.error?.kind).toBe('network');
    });
    expect(result.current.replace.errorStep).toBe('save');
    expect(result.current.replace.pendingAttachmentId).toBe(NEW_ATTACHMENT_ID);

    act(() => {
      result.current.replace.retrySave();
    });

    await waitFor(() => {
      expect(result.current.replace.pendingAttachmentId).toBeNull();
    });

    expect(uploads).toHaveLength(1);
    expect(puts).toHaveLength(2);
    expect(puts[1]?.headers.get(KEY_HEADER)).toBe(puts[0]?.headers.get(KEY_HEADER));
    expect(result.current.replace.error).toBeNull();
  });

  it('올리기 실패는 저장으로 넘어가지 않는다 — 413·400 file 은 올리기 자리로, 403 은 배너로 나뉜다', async () => {
    const tooLarge = renderReplace({
      layouts: [{ etag: '"7"', drawingAttachmentId: null, markers: [] }],
      upload: () =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'field',
                field: 'file',
                code: 'TOO_LARGE',
                message: '파일이 너무 큽니다(10MB 초과).',
              },
            ],
          },
          { status: 413 },
        ),
    });

    await loaded(tooLarge.result);

    act(() => {
      tooLarge.result.current.replace.start(drawingFile());
    });

    await waitFor(() => {
      expect(tooLarge.result.current.replace.fileError).toBe('파일이 너무 큽니다(10MB 초과).');
    });
    expect(tooLarge.result.current.replace.error).toBeNull();
    expect(tooLarge.result.current.replace.errorStep).toBe('upload');
    expect(tooLarge.result.current.replace.pendingAttachmentId).toBeNull();
    expect(tooLarge.puts).toHaveLength(0);
    expect(tooLarge.result.current.replace.phase).toBe('idle');

    const badFile = renderReplace({
      layouts: [{ etag: '"7"', drawingAttachmentId: null, markers: [] }],
      upload: () =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'field',
                field: 'file',
                code: 'INVALID_IMAGE',
                message: 'PNG·JPEG만 올릴 수 있습니다.',
              },
            ],
          },
          { status: 400 },
        ),
    });

    await loaded(badFile.result);

    act(() => {
      badFile.result.current.replace.start(drawingFile('문서.png'));
    });

    await waitFor(() => {
      expect(badFile.result.current.replace.fileError).toBe('PNG·JPEG만 올릴 수 있습니다.');
    });
    expect(badFile.result.current.replace.error).toBeNull();
    expect(badFile.result.current.replace.errorStep).toBe('upload');
    expect(badFile.puts).toHaveLength(0);
    expect(badFile.result.current.replace.phase).toBe('idle');

    const forbidden = renderReplace({
      layouts: [{ etag: '"7"', drawingAttachmentId: null, markers: [] }],
      upload: () =>
        jsonResponse(
          { errors: [{ scope: 'screen', code: 'FORBIDDEN', message: '권한이 없습니다.' }] },
          { status: 403 },
        ),
    });

    await loaded(forbidden.result);

    act(() => {
      forbidden.result.current.replace.start(drawingFile());
    });

    await waitFor(() => {
      expect(forbidden.result.current.replace.error?.kind).toBe('validation');
    });
    expect(forbidden.result.current.replace.error).toEqual({
      kind: 'validation',
      status: 403,
      errors: [{ scope: 'screen', code: 'FORBIDDEN', message: '권한이 없습니다.' }],
    });
    expect(forbidden.result.current.replace.fileError).toBeNull();
    expect(forbidden.puts).toHaveLength(0);
  });

  it('reset 은 남은 첨부와 오류를 버린다 — 창고가 바뀌면 그 첨부는 남의 것이다', async () => {
    const { result } = renderReplace({
      layouts: [{ etag: '"7"', drawingAttachmentId: null, markers: [] }],
      puts: [conflictResponse],
    });

    await loaded(result);

    act(() => {
      result.current.replace.start(drawingFile());
    });

    await waitFor(() => {
      expect(result.current.replace.error?.kind).toBe('conflict');
    });
    expect(result.current.replace.pendingAttachmentId).toBe(NEW_ATTACHMENT_ID);

    act(() => {
      result.current.replace.reset();
    });

    expect(result.current.replace.pendingAttachmentId).toBeNull();
    expect(result.current.replace.error).toBeNull();
    expect(result.current.replace.errorStep).toBeNull();
    expect(result.current.replace.phase).toBe('idle');
  });
});
