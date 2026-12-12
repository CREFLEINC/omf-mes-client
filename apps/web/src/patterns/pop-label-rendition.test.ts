import type { ApiClient } from '@omf-mes/api-client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  fetchLabelRendition,
  labelRenditionFormat,
  LabelRenditionNotReadyError,
  LABEL_RENDITION_NOT_READY_REASON,
} from './pop-label-rendition';

const clientSpy = () => {
  const get = vi.fn();

  return { get, client: { GET: get } as unknown as ApiClient['client'] };
};

describe('fetchLabelRendition — 준비된 문서 종류만 배포 호출', () => {
  it('준비된 종류의 PNG를 조회한다', async () => {
    const { get, client } = clientSpy();
    const bytes = new Uint8Array([137, 80, 78, 71]).buffer;
    get.mockResolvedValue({ data: bytes, response: new Response(bytes) });
    await expect(fetchLabelRendition(client, 44101, 'png', 'MATERIAL_LOT_LABEL')).resolves.toEqual(bytes);
    expect(get).toHaveBeenCalledWith('/app/document-issues/{documentIssueLogId}/rendition',
      expect.objectContaining({ params: { path: { documentIssueLogId: 44101 }, query: { format: 'png' } } }));
  });

  it('배포본 자재 LOT 라벨의 TSPL rendition을 조회한다', async () => {
    const { get, client } = clientSpy();
    const bytes = new TextEncoder().encode('SIZE 60 mm,40 mm').buffer;
    get.mockResolvedValue({ data: bytes, response: new Response(bytes) });
    await expect(fetchLabelRendition(client, 44102, 'tspl', 'MATERIAL_LOT_LABEL')).resolves.toEqual(bytes);
    expect(get).toHaveBeenCalledWith('/app/document-issues/{documentIssueLogId}/rendition',
      expect.objectContaining({ params: { path: { documentIssueLogId: 44102 }, query: { format: 'tspl' } } }));
  });
  it('배포본 생산 LOT 라벨의 rendition을 조회한다', async () => {
    const { get, client } = clientSpy();
    const bytes = new TextEncoder().encode('SIZE 40 mm,30 mm').buffer;
    get.mockResolvedValue({ data: bytes, response: new Response(bytes) });

    await expect(
      fetchLabelRendition(client, 44103, 'tspl', 'PRODUCTION_LOT_LABEL'),
    ).resolves.toEqual(bytes);
    expect(get).toHaveBeenCalledWith(
      '/app/document-issues/{documentIssueLogId}/rendition',
      expect.objectContaining({
        params: { path: { documentIssueLogId: 44103 }, query: { format: 'tspl' } },
      }),
    );
  });

  it('거부한다 — 성공으로 빠지는 길이 없다', async () => {
    const { client } = clientSpy();

    await expect(fetchLabelRendition(client, 44101)).rejects.toBeInstanceOf(
      LabelRenditionNotReadyError,
    );
  });

  it('요청을 만들지 않는다', async () => {
    const { get, client } = clientSpy();

    await expect(fetchLabelRendition(client, 44101)).rejects.toBeInstanceOf(
      LabelRenditionNotReadyError,
    );
    expect(get).not.toHaveBeenCalled();
  });

  it('거부 사유가 「준비 중」임을 사람이 읽을 수 있게 담는다', async () => {
    const { client } = clientSpy();

    await expect(fetchLabelRendition(client, 44101)).rejects.toThrow(
      LABEL_RENDITION_NOT_READY_REASON,
    );
  });

  it('이름이 일반 Error 와 구분된다', async () => {
    const { client } = clientSpy();

    try {
      await fetchLabelRendition(client, 44101);
      expect.unreachable('반드시 거부해야 한다');
    } catch (error) {
      expect(error).toBeInstanceOf(LabelRenditionNotReadyError);
      expect((error as Error).name).toBe('LabelRenditionNotReadyError');
    }
  });
});

describe('라벨 형식 선택', () => {
  afterEach(() => {
    delete (globalThis as { pop?: unknown }).pop;
  });

  it('셸이 있으면 명령형으로 받는다 — 드라이버를 거치지 않는다', () => {
    (globalThis as { pop?: unknown }).pop = { rendition: { save: async () => '' } };

    expect(labelRenditionFormat()).toBe('tspl');
  });

  it('셸이 없으면 그림으로 받는다 — 브라우저로 여는 개발 확인에는 RAW 통로가 없다', () => {
    expect(labelRenditionFormat()).toBe('png');
  });

  it('⛔ 통로가 반쪽이면 명령형으로 받지 않는다 — 보낼 곳 없는 명령이 된다', () => {
    (globalThis as { pop?: unknown }).pop = { rendition: {} };

    expect(labelRenditionFormat()).toBe('png');
  });
});

