import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import { EmergencyWorkOrderScreen } from './screen';

const t = messages.emergencyWorkOrder;
const KNOWN_CODE = 'SYN_EMERGENCY';
const WORK_ORDER = { workOrderId: 7001, workOrderNo: 'SYN-WO-0007' };

const ITEM = {
  itemId: 5001,
  itemCode: 'SYN-ITEM-0001',
  itemName: '합성 품목',
  itemTypeCode: 'SYN_PRODUCT',
  baseUomId: 11,
  lotControlled: true,
  serialControlTypeCode: 'SYN_NONE',
  inspectionRequired: false,
  fifoPolicyCode: 'SYN_FIFO',
  negativeStockAllowed: false,
  isActive: true,
};

const BOM = {
  bomId: 71,
  parentItemId: 5001,
  bomCode: 'SYN-BOM-0001',
  bomVersion: 3,
  statusCode: 'SYN_ACTIVE',
  isDefault: true,
  effectiveFrom: '2026-01-01',
  baseQty: 1,
  baseUomId: 11,
};

const ROUTING = {
  routingId: 31,
  itemId: 5001,
  routingCode: 'SYN-RT-0001',
  routingVersion: 2,
  statusCode: 'SYN_ACTIVE',
};

const OPERATION = {
  routingOperationId: 901,
  routingId: 31,
  operationSeq: 10,
  processId: 41,
  operationName: '사출',
  mesManaged: true,
  materialInputManaged: true,
  productionResultManaged: true,
  inspectionManaged: false,
  outputLotRequired: true,
  equipmentRequired: false,
  moldRequired: false,
};

interface StubOptions {
  boms?: unknown[];
  routings?: unknown[];
  failRelease?: boolean;
  unreleased?: unknown[];
  failUnreleased?: boolean;
  rejectIssue?: boolean;
}

const UNRELEASED = {
  workOrderId: 7009,
  workOrderNo: 'SYN-WO-0009',
  productionPlanId: 3009,
  routingOperationId: 901,
  itemId: 5001,
  orderQty: 150,
  uomId: 11,
  workOrderTypeCode: 'EMERGENCY',
  statusCode: 'SYN_CONFIRMED',
  priorityNo: 1,
  remarks: '앞서 멈춘 발행',
};

const listOf = (items: unknown[]): Response =>
  jsonResponse({ items, page: { page: 1, size: 20, total: items.length } });

interface SentWrite {
  path: string;
  body: Record<string, unknown>;
}

const stub = (
  options: StubOptions = {},
): { paths: string[]; writes: SentWrite[]; fetch: StubFetch } => {
  const paths: string[] = [];
  const writes: SentWrite[] = [];

  const fetch: StubFetch = async (request) => {
    const path = new URL(request.url).pathname;
    paths.push(path);
    if (request.method !== 'GET') {
      writes.push({ path, body: (await request.clone().json()) as Record<string, unknown> });
    }

    if (path === '/mdm/items') return listOf([ITEM]);
    if (path === '/mdm/code-values')
      return listOf([{ code: 'SYN_PRODUCT', codeName: '합성 유형' }]);
    if (path === '/mdm/uoms') return listOf([{ uomId: 11, uomCode: 'EA', isActive: true }]);
    if (path === '/planning/boms') return listOf(options.boms ?? [BOM]);
    if (path === '/planning/routings') return listOf(options.routings ?? [ROUTING]);
    if (path === '/planning/routings/31/operations') return listOf([OPERATION]);
    if (path.endsWith(':release')) {
      return options.failRelease === true
        ? jsonResponse(
            { errors: [{ scope: 'screen', code: 'SYN_CODE', message: '서버 문구' }] },
            { status: 500 },
          )
        : jsonResponse(WORK_ORDER);
    }
    if (path === '/production/work-orders' && request.method === 'GET') {
      return options.failUnreleased === true
        ? jsonResponse({ message: '실패' }, { status: 500 })
        : listOf(options.unreleased ?? []);
    }
    if (path === '/production/work-orders') {
      return options.rejectIssue === true
        ? jsonResponse(
            {
              errors: [
                {
                  scope: 'screen',
                  code: 'SYN_CODE',
                  message: '고른 개정이 폐기되어 발행할 수 없습니다',
                },
              ],
            },
            { status: 400 },
          )
        : jsonResponse(WORK_ORDER, { status: 201, headers: { ETag: 'W/"9"' } });
    }
    if (path === '/production/work-orders/7001') {
      return jsonResponse(WORK_ORDER, { headers: { ETag: 'W/"3"' } });
    }

    throw new Error(`스텁에 없는 요청입니다: ${request.method} ${path}`);
  };

  return { paths, writes, fetch };
};

const renderScreen = (options: StubOptions & { typeCode?: string } = {}) => {
  const stubbed = stub(options);

  renderWithProviders(
    <EmergencyWorkOrderScreen typeCode={options.typeCode ?? KNOWN_CODE} isPlanlessIssueOpen />,
    { fetch: stubbed.fetch },
  );

  return { user: userEvent.setup(), paths: stubbed.paths, writes: stubbed.writes };
};

const renderWithScreenDefaultTypeCode = (options: StubOptions = {}) => {
  const stubbed = stub(options);

  renderWithProviders(<EmergencyWorkOrderScreen isPlanlessIssueOpen />, { fetch: stubbed.fetch });

  return { user: userEvent.setup(), paths: stubbed.paths, writes: stubbed.writes };
};

const fillForm = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(screen.getByLabelText(t.itemPicker.label));
  const dialog = within(await screen.findByRole('dialog'));
  await user.click(await dialog.findByRole('checkbox', { name: 'SYN-ITEM-0001' }));
  await user.click(dialog.getByRole('button', { name: t.itemPicker.confirm }));
  await user.type(await screen.findByLabelText(t.form.orderQty), '200');
  await user.type(screen.getByLabelText(t.form.reason), '고객 긴급 요청');
};

describe('EmergencyWorkOrderScreen', () => {
  it('⛔ 서버가 계획 없는 발행을 받지 않으면 입력 구획 없이 그 사실만 알린다', () => {
    const stubbed = stub();
    renderWithProviders(<EmergencyWorkOrderScreen typeCode={KNOWN_CODE} />, {
      fetch: stubbed.fetch,
    });

    expect(screen.getByText(t.lock.notOpenYet)).toBeVisible();
    expect(screen.queryByRole('button', { name: t.action })).toBeNull();
    for (const title of [t.fixedTerms.title, t.itemPicker.title, t.form.title, t.expansion.title]) {
      expect(screen.queryByRole('region', { name: title })).toBeNull();
    }
    expect(screen.queryByText(/문의\s*0?040/)).toBeNull();
  });

  it('발행이 닫혀 있어도 배포가 남은 W/O 는 보이고 재시도를 낼 수 있다', async () => {
    const stubbed = stub({ unreleased: [UNRELEASED] });
    renderWithProviders(<EmergencyWorkOrderScreen typeCode={KNOWN_CODE} />, {
      fetch: stubbed.fetch,
    });

    expect(await screen.findByRole('region', { name: t.handover.title })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'SYN-WO-0009' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.handover.retry })).toBeEnabled();
  });

  it('고정 조건·품목·발행 정보·자동 전개·발행 준비를 제목이 있는 구획으로 나눈다', () => {
    renderScreen();

    for (const title of [
      t.fixedTerms.title,
      t.itemPicker.title,
      t.form.title,
      t.expansion.title,
      t.actionTitle,
    ]) {
      const region = screen.getByRole('region', { name: title });
      expect(within(region).getByRole('heading', { level: 2, name: title })).toBeInTheDocument();
    }
  });

  it('긴급 발행 조건을 먼저 보이고, 품목을 고르기 전에는 발행이 잠겨 있다', () => {
    renderScreen();

    expect(screen.getByRole('region', { name: t.fixedTerms.title })).toBeInTheDocument();

    expect(screen.getByRole('button', { name: t.action })).toBeDisabled();
    expect(screen.getByLabelText(t.itemPicker.label)).toHaveValue('');
    expect(screen.queryByRole('button', { name: t.outcome.retryRelease })).not.toBeInTheDocument();
  });

  it('⛔ 유형 값이 없으면 잠그고 사유를 말한다 — 입력을 다 채우기 «전에»', () => {
    renderScreen({ typeCode: '' });

    const action = screen.getByRole('button', { name: t.action });
    expect(action).toBeDisabled();
    expect(action).toHaveAccessibleDescription(t.lock.typeCodeUnknown);
  });

  it('⛔ 화면이 쓰는 유형 값이 발행 본문에 그대로 실린다 — 새면 양산 지시가 조용히 만들어진다', async () => {
    const { user, writes } = renderWithScreenDefaultTypeCode();

    await fillForm(user);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: t.action })).toBeEnabled();
    });
    await user.click(screen.getByRole('button', { name: t.action }));

    await screen.findByText(t.outcome.released('SYN-WO-0007'));

    const created = writes.find((write) => write.path === '/production/work-orders');
    expect(created?.body).toMatchObject({ workOrderTypeCode: 'EMERGENCY' });
  });

  it('품목을 고르면 BOM·Routing 이 자동으로 펼쳐진다', async () => {
    const { user } = renderScreen();

    await fillForm(user);

    expect(await screen.findByText(/SYN-BOM-0001/)).toBeInTheDocument();
    expect(screen.getByText(/SYN-RT-0001/)).toBeInTheDocument();
    expect(screen.getByText('사출')).toBeInTheDocument();
  });

  it('⛔ BOM 이 없으면 막고 무엇이 없는지 말한다', async () => {
    const { user } = renderScreen({ boms: [] });

    await fillForm(user);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: t.action })).toHaveAccessibleDescription(
        t.lock.blocked.bomMissing,
      );
    });
    expect(screen.getByRole('button', { name: t.action })).toBeDisabled();
  });

  it('⛔ 개정이 여럿이면 고르기 전에는 발행하지 않는다', async () => {
    const { user } = renderScreen({
      routings: [ROUTING, { ...ROUTING, routingId: 32, routingVersion: 3 }],
    });

    await fillForm(user);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: t.action })).toHaveAccessibleDescription(
        t.lock.revisionNotChosen,
      );
    });
  });

  it('갖춰지면 발행이 열리고, 누르면 발행·배포가 끝난다', async () => {
    const { user, paths } = renderScreen();

    await fillForm(user);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: t.action })).toBeEnabled();
    });
    await user.click(screen.getByRole('button', { name: t.action }));

    expect(await screen.findByText(t.outcome.released('SYN-WO-0007'))).toBeInTheDocument();
    expect(paths).toContain('/production/work-orders');
    expect(paths).toContain('/production/work-orders/7001:release');
    expect(paths).not.toContain('/production/work-orders/7001');
  });

  it('⛔ 배포가 멈추면 「실패」가 아니라 번호와 함께 알리고 재시도를 낸다', async () => {
    const { user } = renderScreen({ failRelease: true });

    await fillForm(user);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: t.action })).toBeEnabled();
    });
    await user.click(screen.getByRole('button', { name: t.action }));

    expect(await screen.findByText(t.outcome.releaseUnknown('SYN-WO-0007'))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.outcome.retryRelease })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.action })).toBeDisabled();
  });

  it('⛔ 잠금 사유를 한 곳에서만 말한다 — 두 곳이면 갈라진다', async () => {
    const { user } = renderScreen({ boms: [] });

    await fillForm(user);

    await waitFor(() => {
      expect(screen.getAllByText(t.lock.blocked.bomMissing)).toHaveLength(1);
    });
  });

  describe('발행이 반려됐을 때', () => {
    it('⛔ 서버가 되돌린 문구를 그대로 보인다', async () => {
      const { user } = renderScreen({ rejectIssue: true });

      await fillForm(user);
      await waitFor(() => {
        expect(screen.getByRole('button', { name: t.action })).toBeEnabled();
      });
      await user.click(screen.getByRole('button', { name: t.action }));

      expect(
        await screen.findByText('고른 개정이 폐기되어 발행할 수 없습니다'),
      ).toBeInTheDocument();
    });

    it('⭐ 전개를 다시 받는다 — 낡은 목록으로 같은 개정을 또 고르지 않게', async () => {
      const { user, paths } = renderScreen({ rejectIssue: true });

      await fillForm(user);
      await waitFor(() => {
        expect(screen.getByRole('button', { name: t.action })).toBeEnabled();
      });

      const before = paths.filter((path) => path === '/planning/routings').length;
      await user.click(screen.getByRole('button', { name: t.action }));

      await waitFor(() => {
        expect(paths.filter((path) => path === '/planning/routings').length).toBeGreaterThan(
          before,
        );
      });
    });
  });

  describe('배포 안 된 W/O 이어받기', () => {
    it('⚠ 밀린 것이 없으면 구획이 서지 않는다', async () => {
      renderScreen();

      await screen.findByLabelText(t.itemPicker.label);
      expect(screen.queryByRole('region', { name: t.handover.title })).not.toBeInTheDocument();
    });

    it('밀린 것이 있으면 번호와 함께 보이고 배포 재시도를 낸다', async () => {
      renderScreen({ unreleased: [UNRELEASED] });

      expect(await screen.findByRole('region', { name: t.handover.title })).toBeInTheDocument();
      expect(screen.getByRole('cell', { name: 'SYN-WO-0009' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: t.handover.retry })).toBeInTheDocument();
    });

    it('⛔ 지금 화면이 들고 있는 W/O 는 목록에서 뺀다 — 배포 버튼이 둘이 되지 않게', async () => {
      const { user } = renderScreen({
        failRelease: true,
        unreleased: [{ ...UNRELEASED, workOrderId: 7001, workOrderNo: 'SYN-WO-0007' }],
      });

      await fillForm(user);
      await waitFor(() => {
        expect(screen.getByRole('button', { name: t.action })).toBeEnabled();
      });
      await user.click(screen.getByRole('button', { name: t.action }));

      expect(await screen.findByText(t.outcome.releaseUnknown('SYN-WO-0007'))).toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: t.outcome.retryRelease })).toHaveLength(1);
      expect(screen.queryByRole('button', { name: t.handover.retry })).not.toBeInTheDocument();
    });

    it('⛔ 목록을 받지 못하면 그 사실을 알린다', async () => {
      renderScreen({ failUnreleased: true });

      expect(await screen.findByText(t.handover.loadError)).toBeInTheDocument();
    });
  });
});
