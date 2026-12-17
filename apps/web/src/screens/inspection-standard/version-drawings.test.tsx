import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useInspectionDrawings } from '../../patterns/inspection-drawings';
import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import { VersionDrawings, drawingFileProblem, useVersionDrawingDraft } from './version-drawings';

const t = messages.inspectionStandard.versionSection;
const VERSION = 11;
const BASE = `/quality/inspection-plan-versions/${String(VERSION)}/drawings`;

const Harness = ({ isEditable }: { isEditable: boolean }) => {
  const drawings = useInspectionDrawings(VERSION);
  const draft = useVersionDrawingDraft(VERSION, drawings);
  return (
    <>
      <span data-testid="draft-count">{draft.list.length}</span>
      <VersionDrawings drawings={drawings} draft={draft} isEditable={isEditable} />
      {isEditable && (
        <button type="button" disabled={!draft.isDirty} onClick={() => void draft.save()}>
          {messages.inspectionStandard.actions.tempSave}
        </button>
      )}
    </>
  );
};

const attachment = (attachmentId: number) => ({
  attachmentId,
  targetTypeCode: 'INSPECTION_PLAN_VERSION',
  targetId: VERSION,
  fileName: `d${String(attachmentId)}.png`,
  contentType: 'image/png',
  byteSize: 10,
  uploadedAt: '2026-11-03T00:00:00Z',
  uploadedBy: 1,
});

const drawingServer = (initial: number[]) => {
  let ids = [...initial];
  let next = Math.max(0, ...initial) + 1;
  const writes: { method: string; path: string; idempotency: string | null }[] = [];
  const fetch: StubFetch = async (request) => {
    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname.endsWith('/app/attachments')) {
      return jsonResponse({ items: ids.map(attachment) });
    }
    if (request.method === 'GET' && url.pathname.endsWith('/content')) {
      return new Response('x', {
        headers: { 'Content-Type': 'image/png' },
      });
    }
    writes.push({
      method: request.method,
      path: url.pathname,
      idempotency: request.headers.get('Idempotency-Key'),
    });
    const id = Number(url.pathname.split('/').at(-1));
    if (request.method === 'POST') {
      ids = [...ids, next];
      next += 1;
      return jsonResponse(attachment(ids.at(-1) as number), { status: 201 });
    }
    if (request.method === 'PUT') return jsonResponse(attachment(id));
    if (request.method === 'DELETE') {
      ids = ids.filter((each) => each !== id);
      return new Response(null, { status: 204 });
    }
    throw new Error(`스텁 없음: ${request.method} ${url.pathname}`);
  };
  return { fetch, writes };
};

const png = (name = 'a.png') => new File(['x'], name, { type: 'image/png' });

describe('검사 기준 도면 탭 추가·수정·제거 후 저장 (omf-all-around#227)', () => {
  beforeEach(() => {
    let seq = 0;
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:d/${String(++seq)}`);
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('PNG·JPEG 가 아니거나 10MB 를 넘으면 보내기 전에 막는다', () => {
    expect(drawingFileProblem(png())).toBeNull();
    expect(drawingFileProblem(new File(['x'], 'a.jpg', { type: 'image/jpeg' }))).toBeNull();
    expect(drawingFileProblem(new File(['x'], 'a.pdf', { type: 'application/pdf' }))).toBe(
      'invalid',
    );
    const big = new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'big.png', { type: 'image/png' });
    expect(drawingFileProblem(big)).toBe('tooLarge');
  });

  it('확정 버전이면 단추 없이 보기만 한다', async () => {
    const { fetch } = drawingServer([1]);
    renderWithProviders(<Harness isEditable={false} />, { fetch, session: null });
    expect(await screen.findByRole('img', { name: t.drawingAlt(1) })).toBeVisible();
    expect(screen.queryByRole('button', { name: t.drawingAdd })).toBeNull();
    expect(screen.queryByRole('button', { name: t.drawingRemove })).toBeNull();
    expect(
      screen.queryByRole('button', { name: messages.inspectionStandard.actions.tempSave }),
    ).toBeNull();
  });

  it('도면을 누르면 팝업에 크게 띄우고, 넘긴 도면 차례가 상세와 같다', async () => {
    const user = userEvent.setup();
    const { fetch } = drawingServer([1, 2]);
    renderWithProviders(<Harness isEditable={false} />, { fetch, session: null });
    await screen.findByRole('img', { name: t.drawingAlt(1) });

    await user.click(screen.getByRole('button', { name: t.drawingEnlarge }));
    const dialog = await screen.findByRole('dialog', { name: t.rowDrawings });
    expect(within(dialog).getByRole('img', { name: t.drawingAlt(1) })).toBeVisible();

    await user.click(within(dialog).getByRole('button', { name: t.drawingNext }));
    expect(within(dialog).getByRole('img', { name: t.drawingAlt(2) })).toBeVisible();

    await user.click(within(dialog).getByRole('button', { name: messages.common.close }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('img', { name: t.drawingAlt(2) })).toBeVisible();
  });

  it('작성 중인 버전의 도면 칸에는 크게 보기 단추가 없다', async () => {
    const { fetch } = drawingServer([1]);
    renderWithProviders(<Harness isEditable />, { fetch, session: null });
    await screen.findByRole('img', { name: t.drawingAlt(1) });
    expect(screen.queryByRole('button', { name: t.drawingEnlarge })).toBeNull();
  });

  it('추가는 [저장]을 눌러야 보낸다 — 그 전에는 화면에만 붙고, 저장 단추는 변경이 있어야 눌린다', async () => {
    const user = userEvent.setup();
    const { fetch, writes } = drawingServer([]);
    renderWithProviders(<Harness isEditable />, { fetch, session: null });
    expect(await screen.findByRole('button', { name: t.drawingAdd })).toBeVisible();
    expect(
      screen.getByRole('button', { name: messages.inspectionStandard.actions.tempSave }),
    ).toBeDisabled();

    await user.upload(screen.getByTestId('drawing-file-input'), png());

    expect(await screen.findByRole('img', { name: t.drawingAlt(1) })).toBeVisible();
    expect(screen.getByTestId('draft-count')).toHaveTextContent('1');
    expect(writes).toEqual([]);

    await user.click(
      screen.getByRole('button', { name: messages.inspectionStandard.actions.tempSave }),
    );

    await waitFor(() =>
      expect(writes).toEqual([
        { method: 'POST', path: BASE, idempotency: expect.any(String) as string },
      ]),
    );
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: messages.inspectionStandard.actions.tempSave }),
      ).toBeDisabled(),
    );
  });

  it('그림이 아닌 파일은 담지 않고 이유를 보인다', async () => {
    const user = userEvent.setup({ applyAccept: false });
    const { fetch, writes } = drawingServer([1]);
    renderWithProviders(<Harness isEditable />, { fetch, session: null });
    await screen.findByRole('img', { name: t.drawingAlt(1) });

    await user.upload(
      screen.getByTestId('drawing-file-input'),
      new File(['%PDF'], 'a.pdf', { type: 'application/pdf' }),
    );

    expect(screen.getByText(t.drawingFileInvalid)).toBeVisible();
    expect(screen.getByText(t.drawingRejectedFile('a.pdf'))).toBeVisible();
    expect(
      screen.getByRole('button', { name: messages.inspectionStandard.actions.tempSave }),
    ).toBeDisabled();
    expect(writes).toEqual([]);
  });

  it('타일 [바꾸기]는 그 자리 도면을 바꾸고, 저장하면 그 도면만 보낸다', async () => {
    const user = userEvent.setup();
    const { fetch, writes } = drawingServer([1, 2]);
    renderWithProviders(<Harness isEditable />, { fetch, session: null });
    await screen.findByRole('img', { name: t.drawingAlt(2) });

    await user.click(screen.getByRole('button', { name: t.drawingReplaceOf(2) }));
    await user.upload(
      screen.getByTestId('drawing-file-input'),
      new File(['b'], 'b.png', { type: 'image/png' }),
    );
    expect(writes).toEqual([]);
    expect(screen.getByTestId('draft-count')).toHaveTextContent('2');

    await user.click(
      screen.getByRole('button', { name: messages.inspectionStandard.actions.tempSave }),
    );
    await waitFor(() =>
      expect(writes.map((w) => `${w.method} ${w.path}`)).toEqual([`PUT ${BASE}/2`]),
    );
  });

  it('타일 ✕ 는 확인 창을 거쳐 그 도면만 빼고, 저장하면 지운다', async () => {
    const user = userEvent.setup();
    const { fetch, writes } = drawingServer([1, 2]);
    renderWithProviders(<Harness isEditable />, { fetch, session: null });
    await screen.findByRole('img', { name: t.drawingAlt(2) });

    await user.click(screen.getByRole('button', { name: t.drawingRemoveOf(2) }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: messages.common.cancel }),
    );
    expect(screen.getByTestId('draft-count')).toHaveTextContent('2');

    await user.click(screen.getByRole('button', { name: t.drawingRemoveOf(2) }));
    const dialog = screen.getByRole('dialog', { name: t.drawingRemoveTitle });
    await user.click(within(dialog).getByRole('button', { name: t.drawingRemoveConfirm }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('draft-count')).toHaveTextContent('1');
    expect(writes).toEqual([]);

    await user.click(
      screen.getByRole('button', { name: messages.inspectionStandard.actions.tempSave }),
    );
    await waitFor(() =>
      expect(writes.map((w) => `${w.method} ${w.path}`)).toEqual([`DELETE ${BASE}/2`]),
    );
  });

  it('이미 붙은 도면 · 이번에 더한 도면과 같은 그림은 막고 이유를 보인다', async () => {
    const user = userEvent.setup();
    const { fetch, writes } = drawingServer([1]);
    renderWithProviders(<Harness isEditable />, { fetch, session: null });
    await screen.findByRole('img', { name: t.drawingAlt(1) });

    await user.upload(screen.getByTestId('drawing-file-input'), png('other-name.png'));
    expect(await screen.findByText(t.drawingDuplicate)).toBeVisible();
    expect(screen.getByText(t.drawingDuplicateFile('other-name.png'))).toBeVisible();
    expect(screen.getByTestId('draft-count')).toHaveTextContent('1');

    await user.upload(
      screen.getByTestId('drawing-file-input'),
      new File(['y'], 'y.png', { type: 'image/png' }),
    );
    await waitFor(() => expect(screen.getByTestId('draft-count')).toHaveTextContent('2'));
    await user.upload(
      screen.getByTestId('drawing-file-input'),
      new File(['y'], 'again.png', { type: 'image/png' }),
    );
    expect(await screen.findByText(t.drawingDuplicateFile('again.png'))).toBeVisible();
    expect(screen.getByTestId('draft-count')).toHaveTextContent('2');
    expect(writes).toEqual([]);
  });

  it('[도면 추가]는 여러 장을 한 번에 붙이고, 막힌 파일만 이름과 이유를 보인다', async () => {
    const user = userEvent.setup({ applyAccept: false });
    const { fetch, writes } = drawingServer([1]);
    renderWithProviders(<Harness isEditable />, { fetch, session: null });
    await screen.findByRole('img', { name: t.drawingAlt(1) });

    await user.click(screen.getByRole('button', { name: t.drawingAdd }));
    expect(screen.getByTestId('drawing-file-input')).toHaveProperty('multiple', true);
    await user.upload(screen.getByTestId('drawing-file-input'), [
      new File(['a'], 'a.png', { type: 'image/png' }),
      new File(['b'], 'b.jpg', { type: 'image/jpeg' }),
      new File(['a'], 'a-copy.png', { type: 'image/png' }),
      new File(['%PDF'], 'c.pdf', { type: 'application/pdf' }),
    ]);

    await waitFor(() => expect(screen.getByTestId('draft-count')).toHaveTextContent('3'));
    expect(screen.getByText(t.drawingDuplicate)).toBeVisible();
    expect(screen.getByText(t.drawingDuplicateFile('a-copy.png'))).toBeVisible();
    expect(screen.getByText(t.drawingRejectedFile('c.pdf'))).toBeVisible();

    const duplicateBanner = screen
      .getByText(t.drawingDuplicate)
      .closest('[role="alert"]') as HTMLElement;
    await user.click(within(duplicateBanner).getByRole('button', { name: '닫기' }));
    expect(screen.queryByText(t.drawingDuplicate)).toBeNull();
    expect(screen.getByText(t.drawingRejectedFile('c.pdf'))).toBeVisible();
    expect(writes).toEqual([]);

    await user.click(
      screen.getByRole('button', { name: messages.inspectionStandard.actions.tempSave }),
    );
    await waitFor(() =>
      expect(writes.map((w) => `${w.method} ${w.path}`)).toEqual([`POST ${BASE}`, `POST ${BASE}`]),
    );
  });

  it('도면 줄에는 [취소] 단추가 없다', async () => {
    const { fetch } = drawingServer([1]);
    renderWithProviders(<Harness isEditable />, { fetch, session: null });
    await screen.findByRole('img', { name: t.drawingAlt(1) });
    expect(screen.queryByRole('button', { name: messages.common.cancel })).toBeNull();
  });
});
