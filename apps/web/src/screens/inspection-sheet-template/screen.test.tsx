import type { InspectionSheetTemplate } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { SessionProvider, type Session } from '../../patterns/session';
import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
} from '../../test/api-harness';
import { InspectionSheetTemplateScreen } from './screen';

const t = messages.inspectionSheetTemplate;
const LIST = '/quality/inspection-sheet-templates';

const session: Session = {
  userId: 8101,
  loginId: 'SYN-LOGIN-01',
  userName: '합성 사용자 가',
  scopes: [{ businessUnitId: 8301 }],
  mustChangePassword: false,
};

const template = (overrides: Partial<InspectionSheetTemplate> = {}): InspectionSheetTemplate => ({
  inspectionSheetTemplateId: 11,
  itemId: 5,
  itemCode: 'AAR4',
  itemName: 'OA 본체',
  templateVersion: 2,
  templateCode: 'SHEET-AAR4',
  templateName: 'OA 본체 검사표',
  businessUnitId: 8301,
  formLayoutCode: 'OP',
  statusCode: 'DRAFT',
  materialText: '방청 처리',
  structureText: null,
  rohsFlag: true,
  productNameText: null,
  powerText: null,
  motorText: null,
  remarks: null,
  confirmedBy: null,
  confirmedAt: null,
  lotSources: [],
  steps: [
    {
      stepCode: 'PROCESS_1',
      sequenceNo: 1,
      nameKo: '공정검사1',
      nameVi: null,
      signRequired: true,
      items: [
        {
          inspectionSheetTemplateItemId: 101,
          sequenceNo: 1,
          checkItemCode: 'S 403',
          nameKo: '배선',
          nameVi: null,
          methodCode: 'FULL',
        },
      ],
    },
  ],
  ...overrides,
});

interface Recorded {
  method: string;
  path: string;
  search: URLSearchParams;
  headers: Headers;
  body: string;
}

const setup = (
  detail: InspectionSheetTemplate,
  plantCode = 'PL13',
  auditEvents: Record<string, unknown>[] = [],
  discardError: Record<string, unknown> | null = null,
  listRows: InspectionSheetTemplate[] = [detail],
) => {
  const requests: Recorded[] = [];
  const stub = createStubFetch([
    {
      match: (r) =>
        new URL(r.url).pathname.endsWith('/mdm/code-values') &&
        new URL(r.url).searchParams.get('codeGroupCode') === 'INSPECTION_SHEET_PLANT',
      respond: () =>
        jsonResponse({
          items: [{ code: 'PL13', codeName: 'OA Plant' }],
          page: { page: 1, size: 100, total: 1 },
        }),
    },
    {
      match: (r) => new URL(r.url).pathname.endsWith('/mdm/plants'),
      respond: () =>
        jsonResponse({
          items: [
            {
              plantId: 8401,
              plantCode,
              plantName: '합성 공장',
              businessUnitId: 8301,
              isActive: true,
            },
          ],
          page: { page: 1, size: 100, total: 1 },
        }),
    },
    {
      match: (r) => r.method === 'GET' && new URL(r.url).pathname.endsWith(LIST),
      respond: () =>
        jsonResponse({ items: listRows, page: { page: 1, size: 50, total: listRows.length } }),
    },
    {
      match: (r) => r.method === 'GET' && new URL(r.url).pathname.endsWith(`${LIST}/11`),
      respond: () => jsonResponse(detail, { headers: { ETag: '"4"' } }),
    },
    {
      match: (r) => new URL(r.url).pathname.endsWith('/mdm/items'),
      respond: () =>
        jsonResponse({
          items: [{ itemId: 5001, itemCode: 'SYN-MODEL-1', itemName: '합성 모델', isActive: true }],
          page: { page: 1, size: 50, total: 1 },
        }),
    },
    {
      match: (r) => new URL(r.url).pathname.endsWith('/mdm/business-units'),
      respond: () =>
        jsonResponse({
          items: [
            {
              businessUnitId: 8301,
              businessUnitCode: 'OA',
              businessUnitName: 'OA 사업부',
              isActive: true,
            },
          ],
          page: { page: 1, size: 50, total: 1 },
        }),
    },
    {
      match: (r) => r.method === 'PUT',
      respond: () => jsonResponse(detail, { headers: { ETag: '"5"' } }),
    },
    {
      match: (r) => r.method === 'POST' && new URL(r.url).pathname.endsWith(':confirm'),
      respond: () => jsonResponse(detail),
    },
    {
      match: (r) => r.method === 'POST' && new URL(r.url).pathname.endsWith(':obsolete'),
      respond: () => jsonResponse({ ...detail, statusCode: 'OBSOLETE' }),
    },
    {
      match: (r) => r.method === 'POST' && new URL(r.url).pathname.endsWith(':reactivate'),
      respond: () => jsonResponse({ ...detail, statusCode: 'CONFIRMED' }),
    },
    {
      match: (r) => r.method === 'DELETE',
      respond: () =>
        discardError === null
          ? new Response(null, { status: 204 })
          : jsonResponse(discardError, { status: 400 }),
    },
    {
      match: (r) => new URL(r.url).pathname.endsWith('/audit/events'),
      respond: () =>
        jsonResponse({
          items: auditEvents,
          page: { page: 1, size: 100, total: auditEvents.length },
        }),
    },
    {
      match: (r) => r.method === 'POST',
      respond: () =>
        jsonResponse(
          { ...detail, inspectionSheetTemplateId: 12, statusCode: 'DRAFT' },
          { status: 201 },
        ),
    },
  ]);
  const fetch: StubFetch = async (request) => {
    requests.push({
      method: request.method,
      path: new URL(request.url).pathname,
      search: new URL(request.url).searchParams,
      headers: new Headers(request.headers),
      body: request.method === 'GET' ? '' : await request.clone().text(),
    });
    return stub(request);
  };
  const user = userEvent.setup();
  renderWithProviders(
    <SessionProvider>
      <InspectionSheetTemplateScreen />
    </SessionProvider>,
    { fetch, session },
  );
  return { user, requests };
};

const openRow = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: t.list.openRow('AAR4') }));
  await screen.findByText(t.editor.stepSection);
};

describe('검사표 기준', () => {
  it('작성중 기준의 단계 이름을 고쳐 저장하면 상세의 ETag 로 잠가 통째로 보낸다', async () => {
    const { user, requests } = setup(template());
    await openRow(user);

    const name = screen.getByLabelText(`${t.steps.PROCESS_1} ${t.editor.stepNameKo}`);
    await user.clear(name);
    await user.type(name, '조립 검사');
    expect(screen.getByRole('button', { name: t.editor.confirm })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: t.editor.save }));

    await waitFor(() => expect(requests.some((r) => r.method === 'PUT')).toBe(true));
    const put = requests.find((r) => r.method === 'PUT')!;
    expect(put.headers.get('If-Match')).toBe('"4"');
    expect(JSON.parse(put.body).steps).toEqual([
      expect.objectContaining({
        stepCode: 'PROCESS_1',
        nameKo: '조립 검사',
        items: [expect.objectContaining({ checkItemCode: 'S 403' })],
      }),
    ]);
  });

  it('작성중 기준을 확정하면 확인 뒤 :confirm 을 보낸다', async () => {
    const { user, requests } = setup(template());
    await openRow(user);

    await user.click(screen.getByRole('button', { name: t.editor.confirm }));
    const dialog = await screen.findByRole('dialog', { name: t.confirmDialog.title });
    await user.click(within(dialog).getByRole('button', { name: t.confirmDialog.ok }));

    await waitFor(() => expect(requests.some((r) => r.path.endsWith(':confirm'))).toBe(true));
    expect(requests.find((r) => r.path.endsWith(':confirm'))!.headers.get('If-Match')).toBe('"4"');
  });

  it('확정된 기준은 고칠 수 없고, 새 버전 만들기가 같은 품목·사업부로 복사해 등록한다', async () => {
    const { user, requests } = setup(
      template({ statusCode: 'CONFIRMED', confirmedBy: 1, confirmedAt: '2026-10-21T01:00:00Z' }),
    );
    await openRow(user);

    expect(screen.getByText(t.editor.readOnly)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.editor.save })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: t.editor.copyAsNew }));

    await waitFor(() =>
      expect(requests.some((r) => r.method === 'POST' && r.path.endsWith(LIST))).toBe(true),
    );
    const body = JSON.parse(
      requests.find((r) => r.method === 'POST' && r.path.endsWith(LIST))!.body,
    );
    expect(body).toMatchObject({
      templateCode: 'SHEET-AAR4',
      templateName: 'OA 본체 검사표',
      itemId: 5,
      businessUnitId: 8301,
      formLayoutCode: 'OP',
      materialText: '방청 처리',
    });
    expect(body.steps).toHaveLength(1);
  });

  it('기준코드가 없는 옛 기준은 「-」로 보이고, 새 버전 만들기는 코드 · 이름을 먼저 받아 등록한다', async () => {
    const { user, requests } = setup(
      template({
        templateCode: null,
        templateName: null,
        statusCode: 'CONFIRMED',
        confirmedBy: 1,
        confirmedAt: '2026-10-21T01:00:00Z',
      }),
    );
    await openRow(user);

    const facts = screen.getByText(t.editor.templateCode).closest('div')!;
    expect(within(facts).getByText('-')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: t.editor.copyAsNew }));
    const dialog = await screen.findByRole('dialog', { name: t.editor.codeHeading });
    await user.click(within(dialog).getByRole('button', { name: t.editor.basicConfirm }));
    expect(within(dialog).queryByText(t.editor.noTemplateName)).toBeInTheDocument();
    expect(requests.some((r) => r.method === 'POST')).toBe(false);

    await user.type(within(dialog).getByLabelText(t.editor.templateCode), 'SHEET-NEW');
    await user.type(within(dialog).getByLabelText(t.editor.templateName), '새 검사표');
    await user.click(within(dialog).getByRole('button', { name: t.editor.basicConfirm }));

    await waitFor(() =>
      expect(requests.some((r) => r.method === 'POST' && r.path.endsWith(LIST))).toBe(true),
    );
    expect(
      JSON.parse(requests.find((r) => r.method === 'POST' && r.path.endsWith(LIST))!.body),
    ).toMatchObject({ templateCode: 'SHEET-NEW', templateName: '새 검사표', itemId: 5 });
  });

  it('작성중 기준은 「기본 정보 수정」에서 기준코드 · 기준명만 고쳐 저장에 싣는다', async () => {
    const { user, requests } = setup(template());
    await openRow(user);

    await user.click(screen.getByRole('button', { name: t.editor.editBasic }));
    const dialog = await screen.findByRole('dialog', { name: t.editor.codeHeading });
    expect(within(dialog).queryByText(t.editor.layout)).not.toBeInTheDocument();
    const name = within(dialog).getByLabelText(t.editor.templateName);
    await user.clear(name);
    await user.type(name, '바꾼 이름');
    await user.click(within(dialog).getByRole('button', { name: t.editor.basicConfirm }));
    await user.click(screen.getByRole('button', { name: t.editor.save }));

    await waitFor(() => expect(requests.some((r) => r.method === 'PUT')).toBe(true));
    expect(JSON.parse(requests.find((r) => r.method === 'PUT')!.body)).toMatchObject({
      templateCode: 'SHEET-AAR4',
      templateName: '바꾼 이름',
    });
  });

  it('새 기준 등록은 기본 정보 팝업으로 열리고, 모델을 고르지 않으면 넘어가지 않는다', async () => {
    const { user, requests } = setup(template());
    await user.click(await screen.findByRole('button', { name: '기준' }));

    const dialog = await screen.findByRole('dialog', { name: t.editor.newHeading });
    await user.click(within(dialog).getByRole('button', { name: t.editor.basicConfirm }));

    expect(within(dialog).getByText(t.editor.noModel)).toBeInTheDocument();
    expect(within(dialog).queryByText(t.editor.templateCodePlaceholder)).not.toBeInTheDocument();
    expect(within(dialog).getByText(t.editor.noTemplateName)).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: t.editor.newHeading })).toBeInTheDocument();
    expect(requests.some((r) => r.method === 'POST')).toBe(false);
  });

  it('부품 공장 범위만 있는 계정은 「OA 사업부 전용」 안내만 보이고 기준을 조회하지 않는다', async () => {
    const { requests } = setup(template(), 'PL11');

    expect(await screen.findByText(messages.common.oaOnly.notice)).toBeInTheDocument();
    expect(requests.some((r) => r.path.endsWith(LIST))).toBe(false);
  });

  describe('작성 취소 · 폐기 · 변경 이력 (omf-all-around#214)', () => {
    it('작성중 버전은 「작성 취소」만 서고, 확인 뒤 DELETE 를 보낸다', async () => {
      const { user, requests } = setup(template());
      await openRow(user);

      expect(screen.queryByRole('button', { name: t.editor.obsolete })).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: t.editor.discard }));
      const dialog = await screen.findByRole('dialog', { name: t.discardDialog.title });
      await user.click(within(dialog).getByRole('button', { name: t.discardDialog.ok }));

      await waitFor(() => expect(requests.some((r) => r.method === 'DELETE')).toBe(true));
      expect(requests.find((r) => r.method === 'DELETE')!.path).toMatch(/\/11$/);
    });

    it('확정 버전은 「폐기」만 서고, 확인 뒤 :obsolete 를 잠금 버전과 함께 보낸다', async () => {
      const { user, requests } = setup(
        template({ statusCode: 'CONFIRMED', confirmedBy: 1, confirmedAt: '2026-10-21T01:00:00Z' }),
      );
      await openRow(user);

      expect(screen.queryByRole('button', { name: t.editor.discard })).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: t.editor.obsolete }));
      const dialog = await screen.findByRole('dialog', { name: t.obsoleteDialog.title });
      await user.click(within(dialog).getByRole('button', { name: t.obsoleteDialog.ok }));

      await waitFor(() => expect(requests.some((r) => r.path.endsWith(':obsolete'))).toBe(true));
      expect(requests.find((r) => r.path.endsWith(':obsolete'))!.headers.get('If-Match')).toBe(
        '"4"',
      );
    });

    it('폐기 버전은 「재사용」이 서고, 확인 뒤 :reactivate 를 잠금 버전과 함께 보낸다', async () => {
      const obsolete = template({
        statusCode: 'OBSOLETE',
        confirmedBy: 1,
        confirmedAt: '2026-10-21T01:00:00Z',
      });
      const { user, requests } = setup(obsolete, 'PL13', [], null, [
        { ...obsolete, statusCode: 'CONFIRMED' },
      ]);
      await openRow(user);

      expect(screen.queryByRole('button', { name: t.editor.obsolete })).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: t.editor.reactivate }));
      const dialog = await screen.findByRole('dialog', { name: t.reactivateDialog.title });
      await user.click(within(dialog).getByRole('button', { name: t.reactivateDialog.ok }));

      await waitFor(() => expect(requests.some((r) => r.path.endsWith(':reactivate'))).toBe(true));
      expect(requests.find((r) => r.path.endsWith(':reactivate'))!.headers.get('If-Match')).toBe(
        '"4"',
      );
    });

    it('「복사」는 「검사표 기준 복사」 창을 열고, 모델을 고르지 않으면 등록하지 않는다', async () => {
      const { user, requests } = setup(template());
      await openRow(user);

      await user.click(screen.getByRole('button', { name: t.editor.copyToModel }));
      const dialog = await screen.findByRole('dialog', { name: t.editor.copyHeading });
      await user.click(within(dialog).getByRole('button', { name: t.editor.basicConfirm }));

      expect(within(dialog).getByText(t.editor.noModel)).toBeInTheDocument();
      expect(requests.some((r) => r.method === 'POST')).toBe(false);
    });
  });
});
