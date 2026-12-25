import type { InspectionSheet } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SessionProvider, type Session } from '../../patterns/session';
import { pickDate } from '../../test/date-picker';
import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
} from '../../test/api-harness';
import { downloadSheetXlsx } from './export';
import { InspectionSheetScreen } from './screen';

vi.mock('./export', () => ({ downloadSheetXlsx: vi.fn(async () => undefined) }));

const t = messages.inspectionSheet;
const d = t.detail;

const session = (permissions: string[]): Session => ({
  userId: 8101,
  loginId: 'SYN-LOGIN-01',
  userName: '합성 사용자 가',
  scopes: [{ businessUnitId: 8301 }],
  mustChangePassword: false,
  roles: [],
  permissions,
});

const sheet = (overrides: Partial<InspectionSheet> = {}): InspectionSheet => ({
  inspectionSheetId: 9,
  serialNumberId: 3,
  serialNo: 'SN-0001',
  itemId: 5,
  itemCode: 'AAR4',
  itemName: 'FS-539',
  lotId: 40,
  lotNo: 'PL-001',
  workOrderId: 70,
  workOrderNo: 'WO-070',
  inspectionSheetTemplateId: 11,
  templateVersion: 1,
  formLayoutCode: 'OP',
  statusCode: 'IN_PROGRESS',
  modelText: 'AAR4',
  specText: 'WY5',
  destinationText: null,
  pcbLotNo: 'PCB-1',
  sdLotNo: null,
  stapleLotNo: null,
  fwProductionVersion: '1.02',
  fwQualityVersion: null,
  materialText: null,
  structureText: null,
  rohsFlag: true,
  productNameText: null,
  powerText: null,
  motorText: null,
  tempPackNote: null,
  overallResultCode: null,
  lotCandidates: { pcb: [], sd: [], staple: [] },
  fourMChanges: [
    {
      lotNo: 'ML-4M',
      itemCode: 'F537',
      itemName: 'PCB ASSY',
      changeTypeCode: 'MATERIAL',
      remarks: '공급처 변경',
    },
  ],
  writtenWorkerNo: 'W-1',
  writtenWorkerName: '작업자',
  createdAt: '2026-10-21T01:00:00Z',
  approvedBy: null,
  approvedByName: null,
  approvedAt: null,
  checkedBy: null,
  checkedByName: null,
  checkedAt: null,
  steps: [
    {
      stepCode: 'PROCESS_1',
      sequenceNo: 1,
      nameKo: '공정검사1',
      nameVi: null,
      signRequired: true,
      result: {
        firstJudgmentCode: 'NG',
        finalJudgmentCode: 'OK',
        sourceCode: 'SHEET',
        inspectedWorkerNo: 'W-1',
        inspectedWorkerName: '작업자',
        inspectedAt: '2026-10-21T02:00:00Z',
        signedBy: null,
        signedByName: null,
        signedAt: null,
      },
      items: [
        {
          inspectionSheetTemplateItemId: 101,
          sequenceNo: 1,
          checkItemCode: 'S 403',
          nameKo: '배선',
          nameVi: null,
          methodCode: 'FULL',
          judgmentCode: 'NG',
        },
      ],
    },
  ],
  ngs: [
    {
      sequenceNo: 1,
      foundDepartmentCode: 'QUALITY',
      foundStepCode: 'PROCESS_1',
      occurrenceProcessText: null,
      standardNo: null,
      checkItemCode: 'S 403',
      ngContent: '배선 정리 불량',
      investigationText: null,
      ngTypeCode: 'WORK',
      repairDepartmentCode: 'PRODUCTION',
      repairWorkerNo: 'W-1',
      repairWorkerName: '작업자',
      repairedAt: null,
      recheckResultCode: 'OK',
      recheckWorkerNo: null,
      recheckWorkerName: null,
      recheckedAt: null,
    },
  ],
  events: [],
  ...overrides,
});

interface Recorded {
  method: string;
  path: string;
  query: URLSearchParams;
  headers: Headers;
  body: string;
}

const setup = (permissions: string[], current: InspectionSheet = sheet(), plantCode = 'PL13') => {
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
      match: (r) => new URL(r.url).pathname.endsWith('/production/work-orders'),
      respond: () =>
        jsonResponse({
          items: [
            { workOrderId: 71, workOrderNo: 'WO-070-1' },
            { workOrderId: 70, workOrderNo: 'WO-070' },
          ],
          page: { page: 1, size: 50, total: 2 },
        }),
    },
    {
      match: (r) =>
        r.method === 'GET' && new URL(r.url).pathname.endsWith('/quality/inspection-sheets'),
      respond: (r) => {
        const lotNo = new URL(r.url).searchParams.get('lotNo');
        if (lotNo !== null && lotNo !== 'PL-001')
          return jsonResponse({ items: [], page: { page: 1, size: 1, total: 0 } });
        return jsonResponse({
          items: [
            {
              inspectionSheetId: 9,
              serialNo: 'SN-0001',
              itemCode: 'AAR4',
              itemName: 'FS-539',
              lotNo: 'PL-001',
              workOrderNo: 'WO-070',
              statusCode: current.statusCode,
              recordedStepCount: 1,
              stepCount: 7,
              ngStepCount: 1,
              writtenWorkerName: '작업자',
              approvedByName: null,
              checkedByName: null,
              createdAt: '2026-10-21T01:00:00Z',
            },
          ],
          page: { page: 1, size: 50, total: 1 },
        });
      },
    },
    {
      match: (r) => r.method === 'GET' && new URL(r.url).pathname.endsWith('/inspection-sheets/9'),
      respond: () => jsonResponse(current, { headers: { ETag: '"6"' } }),
    },
    {
      match: (r) => new URL(r.url).pathname.endsWith('/mdm/code-values'),
      respond: () =>
        jsonResponse({
          items: [{ code: 'MATERIAL', codeName: '자재' }],
          page: { page: 1, size: 50, total: 1 },
        }),
    },
    {
      match: (r) => r.method === 'PUT',
      respond: () => jsonResponse(current, { headers: { ETag: '"7"' } }),
    },
    {
      match: (r) => r.method === 'POST',
      respond: () => jsonResponse(current, { headers: { ETag: '"7"' } }),
    },
  ]);
  const fetch: StubFetch = async (request) => {
    requests.push({
      method: request.method,
      path: decodeURIComponent(new URL(request.url).pathname),
      query: new URL(request.url).searchParams,
      headers: new Headers(request.headers),
      body: request.method === 'GET' ? '' : await request.clone().text(),
    });
    return stub(request);
  };
  const user = userEvent.setup();
  renderWithProviders(
    <SessionProvider>
      <InspectionSheetScreen />
    </SessionProvider>,
    { fetch, session: session(permissions) },
  );
  return { user, requests };
};

const open = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: t.list.openRow('SN-0001') }));
  await screen.findByRole('table', { name: t.detail.stepsCaption });
};

describe('제품 검사표 조회', () => {
  it('조건 더보기로 작업지시 번호를 적으면 그 작업지시의 번호(id)로 거른다', async () => {
    const { user, requests } = setup(['W-03-13']);
    await screen.findByRole('table', { name: t.list.caption });
    expect(screen.getByLabelText(t.list.workOrder)).not.toBeVisible();

    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
    await user.type(screen.getByLabelText(t.list.workOrder), 'wo-070');
    await user.click(screen.getByRole('button', { name: t.list.search }));
    await waitFor(() =>
      expect(
        requests.some(
          (r) =>
            r.path.endsWith('/quality/inspection-sheets') &&
            r.query.get('workOrderId') === '70' &&
            r.query.get('size') === '100',
        ),
      ).toBe(true),
    );
    expect(screen.getByLabelText(t.list.model)).toBeVisible();

    const chip = `${t.columns.workOrder}: wo-070`;
    expect(screen.queryByText(chip)).toBeNull();
    await user.click(screen.getByRole('button', { name: messages.common.filterMore.close }));
    expect(screen.getByText(chip)).toBeInTheDocument();
    const before = requests.length;
    await user.click(
      screen.getByRole('button', { name: messages.common.filterMore.remove(t.columns.workOrder) }),
    );
    await waitFor(() => expect(requests.length).toBeGreaterThan(before));
    expect(screen.queryByText(chip)).toBeNull();
    expect(
      requests
        .filter((r) => r.path.endsWith('/quality/inspection-sheets'))
        .at(-1)
        ?.query.has('workOrderId'),
    ).toBe(false);
  });

  it('종료일 옆 양식을 고르면 그 양식으로 거른다', async () => {
    const { user, requests } = setup(['W-03-13']);
    await screen.findByRole('table', { name: t.list.caption });

    await user.click(screen.getByLabelText(t.list.layout));
    await user.click(screen.getByRole('option', { name: 'PP향 양식' }));

    await waitFor(() =>
      expect(
        requests.some(
          (r) =>
            r.path.endsWith('/quality/inspection-sheets') &&
            r.query.get('formLayoutCode') === 'PP' &&
            r.query.get('size') === '100',
        ),
      ).toBe(true),
    );
  });

  it('서명 권한이 있으면 단계 서명과 승인을 상세의 ETag 로 잠가 보낸다', async () => {
    const { user, requests } = setup(['W-03-13', 'W-03-14']);
    await open(user);

    await user.click(screen.getByRole('button', { name: t.actions.signRow('공정검사1') }));
    const confirm = await screen.findByRole('dialog', { name: t.signDialog.title });
    expect(requests.some((r) => r.path.endsWith(':sign'))).toBe(false);
    await user.click(within(confirm).getByRole('button', { name: t.signDialog.ok }));
    await waitFor(() =>
      expect(requests.some((r) => r.path.endsWith('/steps/PROCESS_1:sign'))).toBe(true),
    );
    expect(requests.find((r) => r.path.endsWith(':sign'))!.headers.get('If-Match')).toBe('"6"');

    expect(screen.getByRole('button', { name: t.actions.approve })).toBeDisabled();
    expect(screen.getByRole('button', { name: t.actions.check })).toBeDisabled();
    expect(screen.getByText(t.actions.blockedUnsigned('공정검사1'))).toBeInTheDocument();
  });

  it('막히는 조건이 없으면 승인이 켜지고 상세의 ETag 로 보낸다', async () => {
    const base = sheet();
    const step = base.steps[0]!;
    const { user, requests } = setup(
      ['W-03-13', 'W-03-14'],
      sheet({
        steps: [
          {
            ...step,
            result: {
              ...step.result!,
              signedBy: 1,
              signedByName: '관리자',
              signedAt: '2026-10-21T03:00:00Z',
            },
          },
        ],
      }),
    );
    await open(user);

    await user.click(screen.getByRole('button', { name: t.actions.approve }));
    const confirm = await screen.findByRole('dialog', { name: t.confirmDialog.title.approve });
    expect(requests.some((r) => r.path.endsWith(':approve'))).toBe(false);
    await user.click(within(confirm).getByRole('button', { name: t.confirmDialog.ok.approve }));
    await waitFor(() =>
      expect(requests.some((r) => r.path.endsWith('/inspection-sheets/9:approve'))).toBe(true),
    );
    expect(requests.find((r) => r.path.endsWith(':approve'))!.headers.get('If-Match')).toBe('"6"');
  });

  it('승인 취소는 사유가 비면 보내지 않고, 적으면 사유를 실어 보낸다', async () => {
    const { user, requests } = setup(
      ['W-03-13', 'W-03-14'],
      sheet({ approvedBy: 1, approvedByName: '관리자', approvedAt: '2026-10-21T03:00:00Z' }),
    );
    await open(user);

    await user.click(screen.getByRole('button', { name: t.actions.reopen.approve }));
    const dialog = await screen.findByRole('dialog', { name: t.actions.reopen.approve });
    expect(within(dialog).getByText(t.reopenDialog.body.approve)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: t.actions.reopen.approve }));
    expect(within(dialog).getByText(t.reopenDialog.required)).toBeInTheDocument();
    expect(requests.some((r) => r.path.endsWith(':reopen'))).toBe(false);

    await user.type(within(dialog).getByLabelText(t.reopenDialog.reason), '머리 값 오기');
    await user.click(within(dialog).getByRole('button', { name: t.actions.reopen.approve }));
    await waitFor(() => expect(requests.some((r) => r.path.endsWith(':reopen'))).toBe(true));
    expect(
      await screen.findByText(t.actions.reopened(t.actions.reopen.approve)),
    ).toBeInTheDocument();
    expect(JSON.parse(requests.find((r) => r.path.endsWith(':reopen'))!.body)).toEqual({
      reason: '머리 값 오기',
    });
  });

  it('엑셀 다운로드는 연 검사표 한 장을 고객 양식 엑셀로 내려받는다', async () => {
    const { user } = setup(['W-03-13']);
    await open(user);

    await user.click(screen.getByRole('button', { name: t.excel.button }));

    await waitFor(() => expect(downloadSheetXlsx).toHaveBeenCalledOnce());
    expect(vi.mocked(downloadSheetXlsx).mock.calls[0]?.[0].serialNo).toBe('SN-0001');
  });

  it('승인된 검사표를 확인하면 확정 창에 완료 안내가 붙고, 완료되면 완료 알림을 띄운다', async () => {
    const step = sheet().steps[0]!;
    const current = sheet({
      steps: [
        {
          ...step,
          result: {
            ...step.result!,
            signedBy: 1,
            signedByName: '관리자',
            signedAt: '2026-10-21T03:00:00Z',
          },
        },
      ],
      approvedBy: 1,
      approvedByName: '관리자',
      approvedAt: '2026-10-21T03:00:00Z',
    });
    const { user, requests } = setup(['W-03-13', 'W-03-14'], current);
    await open(user);

    await user.click(screen.getByRole('button', { name: t.actions.check }));
    const confirm = await screen.findByRole('dialog', { name: t.confirmDialog.title.check });
    expect(within(confirm).getByText(t.confirmDialog.completes)).toBeInTheDocument();
    Object.assign(current, {
      checkedBy: 2,
      checkedByName: '확인자',
      checkedAt: '2026-10-21T03:10:00Z',
      statusCode: 'COMPLETED',
    });
    await user.click(within(confirm).getByRole('button', { name: t.confirmDialog.ok.check }));

    expect(await screen.findByText(t.actions.completed)).toBeInTheDocument();
    expect(requests.some((r) => r.path.endsWith('/inspection-sheets/9:check'))).toBe(true);
  });

  it('종료일이 시작일보다 빠르면 조회를 막고 까닭을 보인다', async () => {
    const { user, requests } = setup(['W-03-13']);
    await screen.findByRole('table', { name: t.list.caption });
    const before = requests.length;

    await pickDate(user, screen.getByLabelText(t.list.from), '2026-10-31');
    await pickDate(user, screen.getByLabelText(t.list.to), '2026-10-01');

    expect(screen.getByRole('button', { name: t.list.search })).toBeDisabled();
    expect(screen.getByText(t.list.periodReversed)).toBeInTheDocument();
    const searchForm = screen.getByRole('button', { name: t.list.search }).closest('form');
    if (searchForm === null) throw new Error('조회 폼을 찾지 못했다');
    fireEvent.submit(searchForm);
    expect(
      requests
        .slice(before)
        .some(
          (r) =>
            r.path.endsWith('/quality/inspection-sheets') && r.query.get('from') === '2026-10-31',
        ),
    ).toBe(false);
  });

  it.each([
    [{ checkedBy: 2, checkedByName: '확인자', checkedAt: '2026-10-21T03:00:00Z' }, 'check'],
    [
      {
        approvedBy: 1,
        approvedByName: '관리자',
        approvedAt: '2026-10-21T03:00:00Z',
        checkedBy: 2,
        checkedByName: '확인자',
        checkedAt: '2026-10-21T03:10:00Z',
        statusCode: 'COMPLETED' as const,
      },
      'all',
    ],
  ] as const)('취소 단추 — %o 이면 %s', async (overrides, kind) => {
    const { user } = setup(['W-03-13', 'W-03-14'], sheet(overrides));
    await open(user);

    await user.click(screen.getByRole('button', { name: t.actions.reopen[kind] }));
    const dialog = await screen.findByRole('dialog', { name: t.actions.reopen[kind] });
    expect(within(dialog).getByText(t.reopenDialog.body[kind])).toBeInTheDocument();
  });

  it('시리얼로 추가하면 시리얼로 검사표를 열고(사번 없이) 검사 입력 탭으로 연다', async () => {
    const { user, requests } = setup(['W-03-13']);
    await user.click(await screen.findByRole('button', { name: '검사표' }));
    const dialog = await screen.findByRole('dialog', { name: t.create.title });
    expect(within(dialog).getByRole('button', { name: t.create.open })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: t.create.note })).toBeInTheDocument();
    expect(within(dialog).queryByText(t.create.note)).not.toBeInTheDocument();

    await user.type(within(dialog).getByRole('textbox', { name: t.create.serial }), ' SN-0001 ');
    await user.click(within(dialog).getByRole('button', { name: t.create.open }));

    await waitFor(() =>
      expect(requests.some((r) => r.path.endsWith('/inspection-sheets:open-by-serial'))).toBe(true),
    );
    const opened = requests.find((r) => r.path.endsWith(':open-by-serial'))!;
    expect(JSON.parse(opened.body)).toEqual({ serialNo: 'SN-0001' });
    expect(opened.headers.get('X-Worker-No')).toBeNull();
    expect(await screen.findByRole('tab', { name: d.tabs.entry })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.queryByRole('dialog', { name: t.create.title })).not.toBeInTheDocument();
  });

  it('검사 입력 탭에서 머리 값과 단계 판정을 상세의 ETag 로 잠가 저장한다', async () => {
    const p = messages.inspectionSheetEntry;
    const { user, requests } = setup(['W-03-13']);
    await open(user);
    await user.click(screen.getByRole('tab', { name: d.tabs.entry }));
    expect(screen.getByRole('button', { name: p.header.note })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: p.ng.note })).toBeInTheDocument();
    expect(screen.queryByText(p.header.note)).not.toBeInTheDocument();

    await user.type(screen.getByRole('textbox', { name: p.header.destinationText }), '일본');
    await user.click(screen.getByRole('button', { name: p.header.save }));
    await waitFor(() =>
      expect(requests.some((r) => r.path.endsWith('/inspection-sheets/9/header'))).toBe(true),
    );
    const header = requests.find((r) => r.path.endsWith('/header'))!;
    expect(header.method).toBe('PUT');
    expect(header.headers.get('If-Match')).toBe('"6"');
    expect(header.headers.get('X-Worker-No')).toBeNull();
    expect(JSON.parse(header.body)).toMatchObject({ destinationText: '일본', pcbLotNo: 'PCB-1' });

    await user.click(screen.getByRole('button', { name: p.step.itemJudgment('S 403', 'OK') }));
    await user.click(screen.getByRole('button', { name: p.step.save }));
    await waitFor(() =>
      expect(requests.some((r) => r.path.endsWith('/inspection-sheets/9/steps/PROCESS_1'))).toBe(
        true,
      ),
    );
    const step = requests.find((r) => r.path.endsWith('/steps/PROCESS_1'))!;
    expect(step.headers.get('If-Match')).toBe('"6"');
    expect(JSON.parse(step.body)).toEqual({
      firstJudgmentCode: 'OK',
      finalJudgmentCode: 'OK',
      items: [{ inspectionSheetTemplateItemId: 101, judgmentCode: 'OK' }],
    });
  });

  it('부품 공장 범위만 있는 계정은 「OA 사업부 전용」 안내만 보이고 목록을 조회하지 않는다', async () => {
    const { requests } = setup(['W-03-13', 'W-03-14'], sheet(), 'PL11');

    expect(await screen.findByText(messages.common.oaOnly.notice)).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: t.list.caption })).not.toBeInTheDocument();
    expect(requests.some((r) => r.path.endsWith('/quality/inspection-sheets'))).toBe(false);
  });
});
