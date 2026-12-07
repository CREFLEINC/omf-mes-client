import { messages } from '@omf-mes/i18n';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import {
  VersionFiles,
  fileSizeText,
  useVersionFileDraft,
  useVersionFiles,
  versionFileProblem,
} from './version-files';

const t = messages.inspectionStandard.versionSection;
const VERSION = 11;
const BASE = `/quality/inspection-plan-versions/${String(VERSION)}/attachments`;

const Harness = ({ isEditable }: { isEditable: boolean }) => {
  const files = useVersionFiles(VERSION);
  const draft = useVersionFileDraft(VERSION, files);
  return (
    <>
      <VersionFiles files={files} draft={draft} isEditable={isEditable} />
      {isEditable && (
        <button type="button" disabled={!draft.isDirty} onClick={() => void draft.save()}>
          {messages.inspectionStandard.actions.tempSave}
        </button>
      )}
    </>
  );
};

const row = (attachmentId: number, fileName: string) => ({
  attachmentId,
  targetTypeCode: 'INSPECTION_PLAN_VERSION_FILE',
  targetId: VERSION,
  fileName,
  contentType: 'application/pdf',
  byteSize: 204800,
  uploadedAt: '2026-12-07T00:00:00Z',
  uploadedBy: 1,
});

const fileServer = (initial: { id: number; name: string }[]) => {
  let rows = initial.map((each) => row(each.id, each.name));
  const writes: { method: string; path: string }[] = [];
  const queries: string[] = [];
  const fetch: StubFetch = async (request) => {
    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname.endsWith('/app/attachments')) {
      queries.push(url.searchParams.get('targetTypeCode') ?? '');
      return jsonResponse({ items: rows });
    }
    writes.push({ method: request.method, path: url.pathname });
    if (request.method === 'POST') {
      const created = row(900 + writes.length, 'new.xlsx');
      rows = [...rows, created];
      return jsonResponse(created, { status: 201 });
    }
    if (request.method === 'DELETE') {
      const id = Number(url.pathname.split('/').at(-1));
      rows = rows.filter((each) => each.attachmentId !== id);
      return new Response(null, { status: 204 });
    }
    throw new Error(`스텁 없음: ${request.method} ${url.pathname}`);
  };
  return { fetch, writes, queries };
};

describe('versionFileProblem · fileSizeText', () => {
  it('받는 확장자 · 10MB 까지만 통과한다', () => {
    expect(versionFileProblem(new File(['x'], 'TCKT.xlsx'))).toBeNull();
    expect(versionFileProblem(new File(['x'], 'a.PDF'))).toBeNull();
    expect(versionFileProblem(new File(['x'], 'a.exe'))).toBe('invalid');
    const big = new File(['x'], 'big.pdf');
    Object.defineProperty(big, 'size', { value: 10 * 1024 * 1024 + 1 });
    expect(versionFileProblem(big)).toBe('tooLarge');
  });

  it('크기는 KB · MB 로 적는다', () => {
    expect(fileSizeText(204800)).toBe('200 KB');
    expect(fileSizeText(1.5 * 1024 * 1024)).toBe('1.5 MB');
  });
});

describe('VersionFiles', () => {
  it('읽기에서는 원본 파일 목록을 받아 이름 · 크기를 낸다', async () => {
    const server = fileServer([{ id: 1, name: 'TCKT-0401.xlsx' }]);
    renderWithProviders(<Harness isEditable={false} />, { fetch: server.fetch, session: null });

    expect(
      await screen.findByRole('button', { name: t.fileDownload('TCKT-0401.xlsx') }),
    ).toBeInTheDocument();
    expect(screen.getByText('200 KB')).toBeInTheDocument();
    expect(server.queries).toContain('INSPECTION_PLAN_VERSION_FILE');
    expect(screen.queryByRole('button', { name: t.fileAdd })).not.toBeInTheDocument();
  });

  it('비었으면 흐린 한 줄', async () => {
    const server = fileServer([]);
    renderWithProviders(<Harness isEditable={false} />, { fetch: server.fetch, session: null });

    expect(await screen.findByText(t.filesNone)).toBeInTheDocument();
  });

  it('수정 모드에서 붙이고 뺀 것은 임시 저장을 눌러야 보낸다 — 빼기 → 붙이기 차례', async () => {
    const user = userEvent.setup();
    const server = fileServer([{ id: 1, name: 'old.pdf' }]);
    renderWithProviders(<Harness isEditable />, { fetch: server.fetch, session: null });

    await user.click(await screen.findByRole('button', { name: t.fileRemove('old.pdf') }));
    fireEvent.change(screen.getByTestId('version-file-input'), {
      target: { files: [new File(['x'], 'new.xlsx')] },
    });
    expect(screen.getByText(t.fileUnsaved)).toBeInTheDocument();
    expect(server.writes).toHaveLength(0);

    await user.click(
      screen.getByRole('button', { name: messages.inspectionStandard.actions.tempSave }),
    );

    await waitFor(() =>
      expect(server.writes).toEqual([
        { method: 'DELETE', path: `${BASE}/1` },
        { method: 'POST', path: BASE },
      ]),
    );
  });

  it('받지 않는 파일은 붙이지 않고 알린다', async () => {
    const server = fileServer([]);
    renderWithProviders(<Harness isEditable />, { fetch: server.fetch, session: null });

    await screen.findByRole('button', { name: t.fileAdd });
    fireEvent.change(screen.getByTestId('version-file-input'), {
      target: { files: [new File(['x'], 'virus.exe')] },
    });

    expect(screen.getByText(t.fileRejected('virus.exe'))).toBeInTheDocument();
    expect(screen.queryByText(t.fileUnsaved)).not.toBeInTheDocument();
  });
});
