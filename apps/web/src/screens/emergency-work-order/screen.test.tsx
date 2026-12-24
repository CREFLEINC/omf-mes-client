import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import { EmergencyWorkOrderScreen } from './screen';

const t = messages.emergencyWorkOrder;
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
});
