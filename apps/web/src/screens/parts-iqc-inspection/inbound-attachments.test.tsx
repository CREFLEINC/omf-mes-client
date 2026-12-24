import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { InboundAttachmentTable } from './inbound-attachments';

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

describe('IQC 입하 LOT 파일 첨부', () => {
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
});
