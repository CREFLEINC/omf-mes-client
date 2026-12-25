import { waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router';
import { expect } from 'vitest';

import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import { WORK_ORDER_PROGRESS_PATH } from './filters';
import type { Session } from '../../patterns/session';
import { WorkOrderProgressScreen } from './screen';

export const NOW = new Date('2026-07-15T09:00:00+09:00');

export const WORK_ORDER = {
  workOrderId: 7001,
  workOrderNo: 'SYN-WO-0007',
  itemId: 5001,
  orderQty: 3000,
  uomId: 11,
  workOrderTypeCode: 'SYN_NORMAL',
  statusCode: 'SYN_RUN',
  priorityNo: 1,
  plannedEndAt: '2026-07-01T18:00:00+09:00',
};

export interface StubOptions {
  workOrders?: Record<string, unknown>[];
  total?: number;
  listStatus?: number;
  summary?: Record<string, unknown>;
  session?: Session;
  masters?: Record<string, Record<string, unknown>[]>;
  responses?: Record<string, { status?: number; body: unknown }>;
}

const stub = (options: StubOptions = {}): { urls: string[]; fetch: StubFetch } => {
  const urls: string[] = [];
  const fetch: StubFetch = async (request) => {
    const url = new URL(request.url);
    urls.push(`${url.pathname}${url.search}`);

    const fixed = options.responses?.[url.pathname];
    if (fixed !== undefined) return jsonResponse(fixed.body, { status: fixed.status ?? 200 });

    if (url.pathname === '/production/work-orders') {
      if (options.listStatus !== undefined) {
        return jsonResponse({ message: '실패' }, { status: options.listStatus });
      }

      const items = options.workOrders ?? [WORK_ORDER];
      const page = Number(url.searchParams.get('page') ?? '1');
      return jsonResponse({
        items,
        page: { page, size: 50, total: options.total ?? items.length },
        ...(options.summary === undefined ? {} : { summary: options.summary }),
      });
    }

    const detailId = /^\/production\/work-orders\/(\d+)$/.exec(url.pathname)?.[1];
    if (detailId !== undefined) {
      const found = (options.workOrders ?? [WORK_ORDER]).find(
        (workOrder) => String(workOrder.workOrderId) === detailId,
      );

      return found === undefined
        ? jsonResponse({ message: '없다' }, { status: 404 })
        : jsonResponse(found);
    }

    if (url.pathname === '/mdm/items/5001') {
      return jsonResponse({
        item: {
          itemId: 5001,
          itemCode: 'SYN-ITEM-0001',
          itemName: '합성 품목',
          isActive: true,
          erpSpec: 'SYN-MODEL EU,BLACK',
        },
        editability: {},
      });
    }

    const named: Record<string, unknown> = {
      '/mdm/code-values': {
        codeValueId: 9001,
        codeGroupId: 42,
        code: 'SYN_RUN',
        codeName: '진행중',
        displayOrder: 1,
        isActive: true,
      },
    };
    const items =
      options.masters?.[url.pathname] ??
      (named[url.pathname] === undefined ? [] : [named[url.pathname]]);

    return jsonResponse({ items, page: { page: 1, size: 200, total: items.length } });
  };

  return { urls, fetch };
};

const LocationProbe = () => <output data-testid="location">{useLocation().search}</output>;

export const renderScreen = (options: StubOptions & { route?: string } = {}) => {
  const { route, ...stubOptions } = options;
  const stubbed = stub(stubOptions);
  const rendered = renderWithProviders(
    <>
      <WorkOrderProgressScreen now={NOW} />
      <LocationProbe />
    </>,
    {
      withSessionProvider: true,
      session: options.session ?? null,
      fetch: stubbed.fetch,
      route: route ?? WORK_ORDER_PROGRESS_PATH,
    },
  );

  return { ...rendered, urls: stubbed.urls, user: userEvent.setup() };
};

export const listUrl = async (urls: string[]): Promise<string> => {
  await waitFor(() => {
    expect(urls.some((url) => url.startsWith('/production/work-orders?'))).toBe(true);
  });

  return urls.filter((url) => url.startsWith('/production/work-orders?')).at(-1) ?? '';
};
