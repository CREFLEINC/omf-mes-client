import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { InboundAttachmentTable, UploadWithLotsButton } from './inbound-attachments';

const t = messages.iqcInboundLot.attachments;

const lot = (lotId: number) => ({
  lotId,
  lotNo: `TST-ITEM|1000|991111|TS01|${String(lotId).padStart(4, '0')}`,
  lotQty: 1000,
  package: null,
  statusCode: 'INSPECTION_PENDING',
  goodsReceived: false,
});
const LOTS = [lot(1), lot(2), lot(3)];

const attachment = (attachmentId: number, targetId: number, fileName: string) => ({
  attachmentId,
  targetId,
  fileName,
  contentType: 'application/pdf',
  byteSize: 2048,
  uploadedAt: '2099-11-11T01:00:00Z',
  uploadedBy: 9,
});

const path = (request: Request) => new URL(request.url).pathname;

/** 첨부 파일 탭 [파일 첨부] — 파일을 먼저 고르고 LOT 창이 뜬다(#493). */
const uploadFlow = (props: { lotRequired?: boolean; initialLotIds?: number[] } = {}) => {
  const posted: string[] = [];
  const fetch = createStubFetch([
    {
      match: (request) => request.method === 'POST' && path(request) === '/app/attachments',
      respond: async (request) => {
        const body = await request.clone().text();
        const field = (name: string): string =>
          new RegExp(`name="${name}"\\r\\n\\r\\n([^\\r\\n]*)`).exec(body)?.[1] ?? '';
        posted.push(`${field('targetTypeCode')}:${field('targetId')}`);
        return jsonResponse(attachment(posted.length, Number(field('targetId')), 'report.pdf'), {
          status: 201,
        });
      },
    },
  ]);
  renderWithProviders(
    <UploadWithLotsButton inspectionRequestId={501} lots={LOTS} uomCode="EA" {...props} />,
    { fetch, session: null },
  );
  return posted;
};

const pickFile = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.upload(
    screen.getByLabelText(t.pick),
    new File(['%PDF-1.4'], 'report.pdf', { type: 'application/pdf' }),
  );
  return within(await screen.findByRole('dialog', { name: t.linkTitle }));
};

describe('IQC 입하 LOT 파일 첨부', () => {
  it('#493 [파일 첨부]는 파일을 먼저 고르고 LOT 창이 뜬다 — 고른 LOT 마다 올린다', async () => {
    const user = userEvent.setup();
    const posted = uploadFlow();

    expect(screen.queryByRole('dialog')).toBeNull();
    const dialog = await pickFile(user);
    expect(dialog.getByText('report.pdf')).toBeInTheDocument();
    for (const lot of LOTS)
      expect(dialog.getByRole('checkbox', { name: lot.lotNo })).not.toBeChecked();
    await user.click(dialog.getByRole('checkbox', { name: LOTS[0]?.lotNo }));
    await user.click(dialog.getByRole('checkbox', { name: LOTS[1]?.lotNo }));
    await user.click(dialog.getByRole('button', { name: t.save }));

    await waitFor(() => expect(posted).toEqual(['LOT:1', 'LOT:2']));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('#493 LOT 을 고르지 않고 저장하면 검사 건 전체에 한 번 붙인다(omf-all-around#296)', async () => {
    const user = userEvent.setup();
    const posted = uploadFlow();

    const dialog = await pickFile(user);
    await user.click(dialog.getByRole('button', { name: t.save }));
    await waitFor(() => expect(posted).toEqual(['INSPECTION_REQUEST:501']));
  });

  it('#493 판정 확정 뒤에는 LOT 을 하나 이상 골라야 저장된다', async () => {
    const user = userEvent.setup();
    const posted = uploadFlow({ lotRequired: true });

    const dialog = await pickFile(user);
    expect(dialog.getByRole('button', { name: t.save })).toBeDisabled();
    await user.click(dialog.getByRole('checkbox', { name: LOTS[2]?.lotNo }));
    await user.click(dialog.getByRole('button', { name: t.save }));
    await waitFor(() => expect(posted).toEqual(['LOT:3']));
  });

  it('LOT 을 스캔해 왔으면 그 LOT 만 골라 둔다(omf-all-around#356)', async () => {
    const user = userEvent.setup();
    uploadFlow({ initialLotIds: [2] });

    const dialog = await pickFile(user);
    expect(dialog.getByRole('checkbox', { name: LOTS[1]?.lotNo })).toBeChecked();
    expect(dialog.getByRole('checkbox', { name: LOTS[0]?.lotNo })).not.toBeChecked();
    expect(dialog.getByRole('checkbox', { name: LOTS[2]?.lotNo })).not.toBeChecked();
  });

  it('#493 LOT 에 붙은 파일도 [LOT 수정]으로 연결 LOT 을 바꾼다 — 그 파일의 LOT 첨부 행과 고친 LOT 을 보낸다', async () => {
    const user = userEvent.setup();
    const sent: unknown[] = [];
    const fetch = createStubFetch([
      {
        match: (request) => request.method === 'GET' && path(request) === '/app/attachments',
        respond: (request) => {
          const params = new URL(request.url).searchParams;
          const targetId = Number(params.get('targetId'));
          if (params.get('targetTypeCode') === 'INSPECTION_REQUEST')
            return jsonResponse({ items: [] });
          return jsonResponse({
            items: targetId === 3 ? [] : [attachment(10 + targetId, targetId, 'report.pdf')],
          });
        },
      },
      {
        match: (request) =>
          request.method === 'POST' && path(request) === '/app/attachments:relink-lots',
        respond: async (request) => {
          sent.push(await request.clone().json());
          return jsonResponse({ items: [] });
        },
      },
    ]);
    renderWithProviders(
      <InboundAttachmentTable inspectionRequestId={501} lots={LOTS} uomCode="EA" canLink />,
      { fetch, session: null },
    );

    await user.click(await screen.findByRole('button', { name: t.relinkLabel('report.pdf') }));
    const dialog = within(await screen.findByRole('dialog', { name: t.linkTitle }));
    expect(dialog.getByRole('checkbox', { name: LOTS[0]?.lotNo })).toBeChecked();
    expect(dialog.getByRole('checkbox', { name: LOTS[1]?.lotNo })).toBeChecked();
    expect(dialog.getByRole('checkbox', { name: LOTS[2]?.lotNo })).not.toBeChecked();

    await user.click(dialog.getByRole('checkbox', { name: LOTS[0]?.lotNo }));
    await user.click(dialog.getByRole('checkbox', { name: LOTS[2]?.lotNo }));
    await user.click(dialog.getByRole('button', { name: t.save }));

    await waitFor(() =>
      expect(sent).toEqual([{ inspectionRequestId: 501, attachmentIds: [11, 12], lotIds: [2, 3] }]),
    );
  });

  it('#493 [LOT 수정]에서 LOT 을 모두 빼면 연결 해제로 저장한다 — 빈 lotIds 를 보낸다', async () => {
    const user = userEvent.setup();
    const sent: unknown[] = [];
    const fetch = createStubFetch([
      {
        match: (request) => request.method === 'GET' && path(request) === '/app/attachments',
        respond: (request) => {
          const params = new URL(request.url).searchParams;
          const targetId = Number(params.get('targetId'));
          if (params.get('targetTypeCode') === 'INSPECTION_REQUEST')
            return jsonResponse({ items: [] });
          return jsonResponse({ items: targetId === 1 ? [attachment(11, 1, 'report.pdf')] : [] });
        },
      },
      {
        match: (request) =>
          request.method === 'POST' && path(request) === '/app/attachments:relink-lots',
        respond: async (request) => {
          sent.push(await request.clone().json());
          return jsonResponse({ items: [] });
        },
      },
    ]);
    renderWithProviders(
      <InboundAttachmentTable inspectionRequestId={501} lots={LOTS} uomCode="EA" canLink />,
      { fetch, session: null },
    );

    await user.click(await screen.findByRole('button', { name: t.relinkLabel('report.pdf') }));
    const dialog = within(await screen.findByRole('dialog', { name: t.linkTitle }));
    await user.click(dialog.getByRole('checkbox', { name: LOTS[0]?.lotNo }));
    expect(dialog.getByText(t.unlinkNote)).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: t.save }));

    await waitFor(() =>
      expect(sent).toEqual([{ inspectionRequestId: 501, attachmentIds: [11], lotIds: [] }]),
    );
  });

  it('#493 판정 확정 뒤(canLink 거짓)에는 [LOT 수정]이 없다', async () => {
    const fetch = createStubFetch([
      {
        match: (request) => request.method === 'GET' && path(request) === '/app/attachments',
        respond: (request) => {
          const params = new URL(request.url).searchParams;
          const targetId = Number(params.get('targetId'));
          if (params.get('targetTypeCode') === 'INSPECTION_REQUEST')
            return jsonResponse({ items: [] });
          return jsonResponse({ items: [attachment(10 + targetId, targetId, 'report.pdf')] });
        },
      },
    ]);
    renderWithProviders(
      <InboundAttachmentTable inspectionRequestId={501} lots={LOTS} uomCode="EA" canLink={false} />,
      { fetch, session: null },
    );

    expect(await screen.findByText('report.pdf')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.relinkLabel('report.pdf') })).toBeNull();
  });

  it('표는 여러 LOT 에 붙은 같은 파일을 한 줄로 모아 연결 LOT 를 함께 보인다', async () => {
    const fetch = createStubFetch([
      {
        match: (request) => request.method === 'GET' && path(request) === '/app/attachments',
        respond: (request) => {
          const params = new URL(request.url).searchParams;
          const targetId = Number(params.get('targetId'));
          if (params.get('targetTypeCode') === 'INSPECTION_REQUEST')
            return jsonResponse({ items: [attachment(20, 501, 'summary.xlsx')] });
          return jsonResponse({
            items:
              targetId === 3
                ? [attachment(13, 3, 'photo.png')]
                : [attachment(10 + targetId, targetId, 'report.pdf')],
          });
        },
      },
    ]);
    renderWithProviders(
      <InboundAttachmentTable inspectionRequestId={501} lots={LOTS} uomCode="EA" canLink={false} />,
      {
        fetch,
        session: null,
      },
    );

    const table = await screen.findByRole('table', { name: t.tableTitle });
    await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(4));
    const report = within(table).getByText('report.pdf').closest('tr') as HTMLElement;
    expect(report).toHaveTextContent('0001');
    expect(report).toHaveTextContent('0002');
    expect(report).not.toHaveTextContent('0003');
    expect(within(table).getByText('summary.xlsx').closest('tr')).toHaveTextContent('-');
    expect(screen.getByText(t.count(3))).toBeInTheDocument();
  });

  it('LOT 없이 올린 파일은 [LOT 연결]로 고른 LOT 에 연결한다 — 확정 뒤에는 단추가 없다', async () => {
    const user = userEvent.setup();
    let linked: unknown = null;
    const fetch = createStubFetch([
      {
        match: (request) => request.method === 'GET' && path(request) === '/app/attachments',
        respond: (request) =>
          jsonResponse({
            items:
              new URL(request.url).searchParams.get('targetTypeCode') === 'INSPECTION_REQUEST' &&
              linked === null
                ? [attachment(20, 501, 'summary.xlsx')]
                : [],
          }),
      },
      {
        match: (request) =>
          request.method === 'POST' && path(request) === '/app/attachments/20:link-lots',
        respond: async (request) => {
          linked = await request.json();
          return jsonResponse({ items: [] });
        },
      },
    ]);
    const { unmount } = renderWithProviders(
      <InboundAttachmentTable inspectionRequestId={501} lots={LOTS} uomCode="EA" canLink />,
      { fetch, session: null },
    );

    await user.click(await screen.findByRole('button', { name: t.linkLabel('summary.xlsx') }));
    const dialog = await screen.findByRole('dialog', { name: t.linkTitle });
    // #493 처음엔 아무 LOT 도 안 골라 두고, 1개 이상 골라야 [저장]이 켜진다.
    for (const box of within(dialog).getAllByRole('checkbox')) expect(box).not.toBeChecked();
    expect(within(dialog).getByRole('button', { name: t.save })).toBeDisabled();
    expect(linked).toBeNull();

    await user.click(within(dialog).getByRole('checkbox', { name: /0002/ }));
    await user.click(within(dialog).getByRole('button', { name: t.save }));
    await waitFor(() => expect(linked).toEqual({ lotIds: [2] }));
    unmount();

    linked = null;
    renderWithProviders(
      <InboundAttachmentTable inspectionRequestId={501} lots={LOTS} uomCode="EA" canLink={false} />,
      { fetch, session: null },
    );
    await screen.findByText('summary.xlsx');
    expect(screen.queryByRole('button', { name: t.linkLabel('summary.xlsx') })).toBeNull();
  });
});
