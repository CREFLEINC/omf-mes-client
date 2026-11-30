import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import { AttachmentPanel } from './attachment-panel';
import { LotScan } from './lot-scan';

/** omf-all-around#58 — LOT 스캔으로 검사 대상 열기 · 검사 문서 첨부(서버 선행 P-57). */

const t = messages.inspectionDocuments;

describe('LotScan', () => {
  const stub =
    (requests: unknown[]): StubFetch =>
    async (request) => {
      const url = new URL(request.url);
      if (url.pathname === '/trace/lots') {
        return jsonResponse({
          items: [{ lotId: 8801, lotNo: url.searchParams.get('lotNo') }],
          page: { page: 1, size: 5, total: 1 },
        });
      }
      if (url.pathname === '/quality/inspection-requests') {
        expect(url.searchParams.get('lotId')).toBe('8801');
        expect(url.searchParams.get('inspectionTypeCode')).toBe('IQC');
        expect(url.searchParams.get('pendingOnly')).toBe('true');
        return jsonResponse({
          items: requests,
          page: { page: 1, size: 5, total: requests.length },
        });
      }
      throw new Error(`스텁에 없는 요청입니다: ${request.url}`);
    };

  it('스캔한 LOT 의 대기 의뢰를 고른다 — 스캐너의 Enter 로', async () => {
    const onFound = vi.fn();
    renderWithProviders(<LotScan inspectionTypeCode="IQC" onFound={onFound} />, {
      fetch: stub([{ inspectionRequestId: 1001 }]),
    });
    await userEvent.type(screen.getByRole('textbox', { name: t.scan.label }), 'MLOT-8801{Enter}');

    await waitFor(() => expect(onFound).toHaveBeenCalledWith(1001, 8801));
  });

  /* Enter 를 보내지 않는 스캐너 — 글자가 몰려 들어온 뒤 멈추면 저절로 찾는다(사용자 지시 2026-11-30). */
  it('Enter 없이 스캔이 끝나도 저절로 찾는다', async () => {
    const onFound = vi.fn();
    renderWithProviders(<LotScan inspectionTypeCode="IQC" onFound={onFound} />, {
      fetch: stub([{ inspectionRequestId: 1001 }]),
    });
    await userEvent.type(screen.getByRole('textbox', { name: t.scan.label }), 'MLOT-8801');

    await waitFor(() => expect(onFound).toHaveBeenCalledWith(1001, 8801));
    expect(onFound).toHaveBeenCalledTimes(1);
  });

  it('손으로 천천히 친 번호는 저절로 찾지 않는다 — Enter · [검색]으로 찾는다', async () => {
    const onFound = vi.fn();
    renderWithProviders(<LotScan inspectionTypeCode="IQC" onFound={onFound} />, {
      fetch: stub([{ inspectionRequestId: 1001 }]),
    });
    const user = userEvent.setup({ delay: 90 });
    await user.type(screen.getByRole('textbox', { name: t.scan.label }), 'MLOT-88');
    await new Promise((resolve) => setTimeout(resolve, 300));

    expect(onFound).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: t.scan.find }));
    await waitFor(() => expect(onFound).toHaveBeenCalledTimes(1));
  });

  it('스캐너가 Enter 까지 보내도 한 번만 찾는다', async () => {
    const onFound = vi.fn();
    renderWithProviders(<LotScan inspectionTypeCode="IQC" onFound={onFound} />, {
      fetch: stub([{ inspectionRequestId: 1001 }]),
    });
    await userEvent.type(screen.getByRole('textbox', { name: t.scan.label }), 'MLOT-8801{Enter}');
    await waitFor(() => expect(onFound).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 300));

    expect(onFound).toHaveBeenCalledTimes(1);
  });

  /* 한글 · 베트남어 입력 상태에서 스캔하면 글자가 바뀌어 들어온다 — 찾지 않고 칸 아래에 경고를 띄운다(사용자 지시 2026-11-30). */
  it('영문 입력 상태가 아니면 경고를 띄우고 찾지 않는다 — 영문으로 다시 넣으면 경고가 걷히고 찾는다', async () => {
    const onFound = vi.fn();
    renderWithProviders(<LotScan inspectionTypeCode="IQC" onFound={onFound} />, {
      fetch: stub([{ inspectionRequestId: 1001 }]),
    });
    const box = screen.getByRole('textbox', { name: t.scan.label });
    await userEvent.type(box, 'ㅡㅣㅐㅆ-8801{Enter}');

    expect(await screen.findByRole('alert')).toHaveTextContent(t.scan.keyboardWarning);
    expect(box).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('button', { name: t.scan.find })).toBeDisabled();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(onFound).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();

    /* 바뀐 글자가 골라져 있어 다음 스캔이 덮어쓴다. */
    await userEvent.keyboard('MLOT-8801{Enter}');
    await waitFor(() => expect(onFound).toHaveBeenCalledWith(1001, 8801));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('대기 의뢰가 없으면 그렇다고 말한다', async () => {
    const onFound = vi.fn();
    renderWithProviders(<LotScan inspectionTypeCode="IQC" onFound={onFound} />, {
      fetch: stub([]),
    });
    await userEvent.type(screen.getByRole('textbox', { name: t.scan.label }), 'MLOT-8801{Enter}');

    expect(await screen.findByText(t.scan.noRequest)).toBeInTheDocument();
    expect(onFound).not.toHaveBeenCalled();
  });

  /* 스캐너는 칸에 이어 친다 — 못 찾은 번호가 남아 있으면 다음 번호가 뒤에 붙는다(#133). */
  it('못 찾으면 번호를 골라 두어 다음 스캔이 덮어쓴다', async () => {
    const onFound = vi.fn();
    renderWithProviders(<LotScan inspectionTypeCode="IQC" onFound={onFound} />, {
      fetch: stub([]),
    });
    const box = screen.getByRole('textbox', { name: t.scan.label });
    await userEvent.type(box, 'MLOT-8801{Enter}');
    /* 까닭은 알림 창으로 뜬다(사용자 지시 2026-11-30) — 스캔한 번호도 함께 보인다. */
    const alert = await screen.findByRole('dialog', { name: t.scan.resultTitle });
    expect(within(alert).getByText(t.scan.noRequest)).toBeInTheDocument();
    expect(within(alert).getByText('MLOT-8801')).toBeInTheDocument();

    await userEvent.click(within(alert).getByRole('button', { name: messages.common.confirm }));
    await waitFor(() => expect(box).toHaveFocus());
    expect(screen.queryByRole('dialog', { name: t.scan.resultTitle })).toBeNull();
    await userEvent.keyboard('MLOT-8802');
    expect(box).toHaveValue('MLOT-8802');
  });
});

describe('LotScan — 입하 LOT 번호(005 T138)', () => {
  /** 공장 8301 에 입하 LOT `IL-20991231-0003`(id 7001)이 있고, 그 대기 IQC 의뢰는 `requests` 다. */
  const inboundStub =
    (requests: unknown[], seen: string[] = []): StubFetch =>
    async (request) => {
      const url = new URL(request.url);
      seen.push(url.pathname);
      if (url.pathname === '/logistics/inbound-lots') {
        expect(url.searchParams.get('plantId')).toBe('8301');
        const q = url.searchParams.get('q');
        const items =
          q === 'IL-20991231-0003'
            ? [{ inboundLotId: 7001, inboundLotNo: 'IL-20991231-0003' }]
            : [];
        return jsonResponse({ items, page: { page: 1, size: 5, total: items.length } });
      }
      if (url.pathname === '/quality/inspection-requests') {
        expect(url.searchParams.get('inboundLotId')).toBe('7001');
        expect(url.searchParams.get('lotId')).toBeNull();
        expect(url.searchParams.get('pendingOnly')).toBe('true');
        return jsonResponse({
          items: requests,
          page: { page: 1, size: 5, total: requests.length },
        });
      }
      throw new Error(`스텁에 없는 요청입니다: ${request.url}`);
    };

  it('T138 입하 LOT 번호를 넣으면 그 입하 LOT 의 IQC 검사를 연다 — 칸 문구도 W-01-01 노트대로', async () => {
    const onFound = vi.fn();
    const seen: string[] = [];
    renderWithProviders(
      <LotScan inspectionTypeCode="IQC" onFound={onFound} inboundLotPlantIds={[8301]} />,
      { fetch: inboundStub([{ inspectionRequestId: 2001 }], seen) },
    );
    const box = screen.getByRole('textbox', { name: t.scan.inbound.label });
    expect(box).toHaveAttribute('placeholder', t.scan.inbound.placeholder);
    /* 칸 아래 안내 글은 없다(omf-all-around#274). */
    expect(box).not.toHaveAccessibleDescription();

    await userEvent.type(box, 'IL-20991231-0003{Enter}');

    await waitFor(() => expect(onFound).toHaveBeenCalledWith(2001, null));
    expect(seen).not.toContain('/trace/lots');
  });

  it('T138 없는 입하 LOT 번호 · 대기 검사가 없는 입하 LOT 은 그렇다고 말한다', async () => {
    const onFound = vi.fn();
    renderWithProviders(
      <LotScan inspectionTypeCode="IQC" onFound={onFound} inboundLotPlantIds={[8301]} />,
      { fetch: inboundStub([]) },
    );
    const box = screen.getByRole('textbox', { name: t.scan.inbound.label });
    await userEvent.type(box, 'IL-20991231-0009{Enter}');
    expect(await screen.findByText(t.scan.inbound.notFound)).toBeInTheDocument();

    /* 알림 창을 닫으면 실패한 번호가 골라져 있어 다음 번호가 덮어쓴다. */
    await userEvent.click(screen.getByRole('button', { name: messages.common.confirm }));
    await waitFor(() => expect(box).toHaveFocus());
    await userEvent.keyboard('IL-20991231-0003{Enter}');
    expect(await screen.findByText(t.scan.inbound.noRequest)).toBeInTheDocument();
    expect(onFound).not.toHaveBeenCalled();
  });
});

describe('AttachmentPanel', () => {
  /** `failAt` 번째(1부터) 업로드를 서버가 거절한다. */
  const renderPanel = (failAt?: number) => {
    const posts: Request[] = [];
    let gets = 0;
    const fetch: StubFetch = async (request) => {
      const url = new URL(request.url);
      if (url.pathname === '/app/attachments' && request.method === 'GET') {
        gets += 1;
        expect(url.searchParams.get('targetTypeCode')).toBe('LOT');
        return jsonResponse({
          items: [
            {
              attachmentId: 3,
              targetTypeCode: 'LOT',
              targetId: 8801,
              fileName: '시험성적서.pdf',
              contentType: 'application/pdf',
              byteSize: 2048,
              uploadedAt: '2026-10-16T01:00:00Z',
            },
          ],
        });
      }
      if (url.pathname === '/app/attachments' && request.method === 'POST') {
        posts.push(request.clone());
        if (posts.length === failAt)
          return jsonResponse(
            { errors: [{ scope: 'screen', code: 'SYNTH_REJECTED', message: '합성 거절' }] },
            { status: 400 },
          );
        return jsonResponse({}, { status: 201 });
      }
      throw new Error(`스텁에 없는 요청입니다: ${request.method} ${request.url}`);
    };
    renderWithProviders(<AttachmentPanel targetTypeCode="LOT" targetId={8801} />, { fetch });
    return { posts, gets: () => gets };
  };

  /* 불러오는 중에 닫으면 늦게 온 결과가 창을 다시 띄우지 않는다(#185 리뷰). */
  it('미리보기를 불러오는 중에 닫으면 늦은 결과를 버린다', async () => {
    let release: (response: Response) => void = () => undefined;
    const content = new Promise<Response>((resolve) => {
      release = resolve;
    });
    const createObjectURL = vi.fn(() => 'blob:preview');
    const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = vi.fn();
    onTestFinished(() => {
      URL.createObjectURL = original.create;
      URL.revokeObjectURL = original.revoke;
    });
    const fetch: StubFetch = async (request) => {
      const url = new URL(request.url);
      if (url.pathname === '/app/attachments/3/content') return content;
      if (url.pathname === '/app/attachments') {
        return jsonResponse({
          items: [
            {
              attachmentId: 3,
              targetTypeCode: 'LOT',
              targetId: 8801,
              fileName: '사진.png',
              contentType: 'image/png',
              byteSize: 10,
              uploadedAt: '2026-10-16T01:00:00Z',
            },
          ],
        });
      }
      throw new Error(`스텁에 없는 요청입니다: ${request.method} ${request.url}`);
    };
    renderWithProviders(<AttachmentPanel targetTypeCode="LOT" targetId={8801} />, { fetch });

    await userEvent.click(await screen.findByRole('button', { name: t.preview('사진.png') }));
    expect(await screen.findByRole('dialog', { name: '사진.png' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: t.previewClose }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    release(new Response(new Blob(['png'], { type: 'image/png' })));
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it('LOT 의 첨부 문서를 보이고, 문서를 올린다', async () => {
    const { posts } = renderPanel();

    expect(await screen.findByText('시험성적서.pdf')).toBeInTheDocument();
    const file = new File(['%PDF-1.7'], '측정.pdf', { type: 'application/pdf' });
    await userEvent.upload(screen.getByLabelText(t.upload), file);

    /* 고르기만 해서는 보내지 않는다 — 이름·크기를 보이고 [업로드]를 눌러야 한다(3단계 검증). */
    const selected = screen.getByRole('group', { name: t.selected });
    expect(within(selected).getByText('측정.pdf')).toBeInTheDocument();
    expect(posts).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: t.submit }));

    await waitFor(() => expect(posts).toHaveLength(1));
    /* ⚠ 시험 환경(jsdom File ↔ undici)은 multipart 를 다시 읽지 못한다 — 본문 글자로 대상을 본다. */
    const body = (await posts[0]?.text()) ?? '';
    expect(body).toContain('name="targetTypeCode"');
    expect(body).toContain('LOT');
    expect(body).toContain('8801');
    expect(await screen.findByText(t.uploaded)).toBeInTheDocument();
    /* 성공하면 고른 상태를 비운다. */
    expect(screen.queryByRole('group', { name: t.selected })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.submit })).toBeDisabled();
  });

  it('여러 파일을 한 번에 고르고, 파일마다 따로(다른 멱등 키로) 올린다(#133)', async () => {
    const { posts } = renderPanel();
    await screen.findByText('시험성적서.pdf');
    await userEvent.upload(screen.getByLabelText(t.upload), [
      new File(['%PDF-1.7'], '측정1.pdf', { type: 'application/pdf' }),
      new File(['%PDF-1.7'], '측정2.pdf', { type: 'application/pdf' }),
    ]);
    const selected = screen.getByRole('group', { name: t.selected });
    expect(within(selected).getByText('측정1.pdf')).toBeInTheDocument();
    expect(within(selected).getByText('측정2.pdf')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: t.submitCount(2) }));

    await waitFor(() => expect(posts).toHaveLength(2));
    const keys = posts.map((post) => post.headers.get('Idempotency-Key'));
    expect(keys[0]).not.toBe(keys[1]);
    expect(await screen.findByText(t.uploaded)).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: t.selected })).not.toBeInTheDocument();
  });

  it('중간에 실패하면 올라간 파일은 빼고 남은 파일만 남긴다 — 다시 올려도 중복이 없다(#133)', async () => {
    const { posts, gets } = renderPanel(2);
    await screen.findByText('시험성적서.pdf');
    const before = gets();
    await userEvent.upload(screen.getByLabelText(t.upload), [
      new File(['%PDF-1.7'], '측정1.pdf', { type: 'application/pdf' }),
      new File(['%PDF-1.7'], '측정2.pdf', { type: 'application/pdf' }),
      new File(['%PDF-1.7'], '측정3.pdf', { type: 'application/pdf' }),
    ]);
    await userEvent.click(screen.getByRole('button', { name: t.submitCount(3) }));

    expect(await screen.findByText('합성 거절')).toBeInTheDocument();
    expect(posts).toHaveLength(2);
    const selected = screen.getByRole('group', { name: t.selected });
    expect(within(selected).queryByText('측정1.pdf')).not.toBeInTheDocument();
    expect(within(selected).getByText('측정2.pdf')).toBeInTheDocument();
    expect(within(selected).getByText('측정3.pdf')).toBeInTheDocument();
    /* 앞서 올라간 파일이 목록에 보이도록 다시 부른다. */
    await waitFor(() => expect(gets()).toBeGreaterThan(before));
  });

  it('고른 파일은 [제거]로 비울 수 있고, 고르기 전에는 [업로드]가 막혀 있다', async () => {
    const { posts } = renderPanel();
    await screen.findByText('시험성적서.pdf');
    expect(screen.getByRole('button', { name: t.submit })).toBeDisabled();

    await userEvent.upload(
      screen.getByLabelText(t.upload),
      new File(['%PDF-1.7'], '측정.pdf', { type: 'application/pdf' }),
    );
    expect(screen.getByRole('button', { name: t.submit })).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: t.removeFile('측정.pdf') }));

    expect(screen.queryByText('측정.pdf')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.submit })).toBeDisabled();
    expect(posts).toHaveLength(0);
  });

  it('허용하지 않는 형식은 고르는 시점에 막는다', async () => {
    const { posts } = renderPanel();
    await screen.findByText('시험성적서.pdf');
    await userEvent.upload(
      screen.getByLabelText(t.upload),
      new File(['MZ'], 'setup.exe', { type: 'application/octet-stream' }),
      { applyAccept: false },
    );

    expect(await screen.findByText(t.unsupported)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.submit })).toBeDisabled();
    expect(posts).toHaveLength(0);
  });

  it('10MB 를 넘는 파일은 보내지 않고 안내한다', async () => {
    const { posts } = renderPanel();
    await screen.findByText('시험성적서.pdf');
    const big = new File([new Uint8Array(10 * 1024 * 1024 + 1)], '큰스캔.pdf', {
      type: 'application/pdf',
    });
    await userEvent.upload(screen.getByLabelText(t.upload), big);

    expect(await screen.findByText(t.tooLarge)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.submit })).toBeDisabled();
    expect(posts).toHaveLength(0);
  });
});
