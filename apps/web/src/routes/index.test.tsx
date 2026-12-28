import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import { useLocation, useRoutes, type RouteObject } from 'react-router';
import { describe, expect, it } from 'vitest';

import { AppLayout } from '../app/layout';
import { NAV_ENTRIES } from '../app/nav-tree';
import { SessionProvider } from '../patterns/session';
import { expandAllNavGroups } from '../test/nav-groups';
import { SYNTHETIC_SESSION, signedOutRoute, withSessionStub } from '../test/session-harness';
import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../test/api-harness';
import { appRouter } from './index';

const routedPaths = (): string[] =>
  (appRouter.routes[0]?.children ?? [])
    .map((route) => route.path)
    .filter((path): path is string => path !== undefined)
    .map((path) => `/${path}`);

const sidebarHrefs = (): string[] => {
  renderWithProviders(
    <SessionProvider>
      <AppLayout>본문</AppLayout>
    </SessionProvider>,
    { session: SYNTHETIC_SESSION },
  );

  expandAllNavGroups();

  return within(screen.getByRole('navigation', { name: '주 메뉴' }))
    .getAllByRole('link')
    .map((link) => link.getAttribute('href') ?? '');
};

const routesWithScreenAt = async (path: string): Promise<RouteObject[]> => {
  const [root] = appRouter.routes;
  const target = (root?.children ?? []).find((entry) => entry.path === path.slice(1));

  if (root === undefined || target === undefined) return [];

  const loaded = typeof target.lazy === 'function' ? await target.lazy() : {};

  return [{ ...root, children: [{ ...target, ...loaded, lazy: undefined }] } as RouteObject];
};

const AppRoutes = ({ routes }: { routes: RouteObject[] }) => useRoutes(routes);

const RoutedApp = ({ routes }: { routes: RouteObject[] }) => (
  <SessionProvider>
    <AppRoutes routes={routes} />
  </SessionProvider>
);

const LocationProbe = () => {
  const location = useLocation();

  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
};

const listBody = (items: unknown[]) => ({
  items,
  page: { page: 1, size: 50, total: items.length },
});

describe('appRouter', () => {
  it('사이드바가 가리키는 주소가 전부 라우트 표에 있다', () => {
    const routes = routedPaths();

    for (const href of sidebarHrefs()) {
      expect(routes).toContain(href);
    }
  });

  it('탭 막대가 가리키는 주소도 전부 라우트 표에 있다', () => {
    const routes = routedPaths();
    const missing = NAV_ENTRIES.map((entry) => entry.to).filter((to) => !routes.includes(to));

    expect(missing).toEqual([]);
  });

  const renderOldStocktaking = (path: string, route: string, stubs: StubRoute[] = []): void => {
    const oldRoute = (appRouter.routes[0]?.children ?? []).find(
      (entry) => entry.path === path.slice(1),
    );
    const OldAddress = () =>
      useRoutes([
        { path, element: oldRoute?.element },
        { path: '/logistics/stock-status', element: <LocationProbe /> },
        { path: '/shipment/product-stock-status', element: <LocationProbe /> },
      ]);

    renderWithProviders(<OldAddress />, {
      fetch: createStubFetch(stubs),
      route,
      session: SYNTHETIC_SESSION,
    });
  };

  it('결재함이 승인 앞머리로 등록돼 있다', () => {
    expect(routedPaths()).toContain('/approval/inbox');
    expect(routedPaths()).not.toContain('/system/approval-inbox');
    expect(routedPaths()).not.toContain('/app/approval-requests');
  });
});

describe('appRouter — 물류 전표 조회·취소의 진입 경로', () => {
  const docProgress = messages.documentProgress;

  const SYNTHETIC_DOCUMENT_NO = 'SYN-GR-2026-0001';

  it('그 주소로 들어가면 선택 칸의 목록만 받고 전표는 조회하지 않는다', async () => {
    const requests: Request[] = [];

    const routes = await routesWithScreenAt('/logistics/document-progress');

    renderWithProviders(<RoutedApp routes={routes} />, {
      session: SYNTHETIC_SESSION,
      route: '/logistics/document-progress',
      fetch: (request) => {
        requests.push(request);

        return Promise.resolve(jsonResponse(listBody([])));
      },
    });

    expect(await screen.findByText(docProgress.empty.noDocumentTypeTitle)).toBeInTheDocument();

    const isOaLookup = (request: Request) => {
      const url = new URL(request.url);
      return (
        url.pathname.endsWith('/mdm/plants') ||
        (url.pathname.endsWith('/mdm/code-values') &&
          url.searchParams.get('codeGroupCode') === 'INSPECTION_SHEET_PLANT')
      );
    };
    const isStatusOptions = (request: Request) => {
      const url = new URL(request.url);
      return (
        url.pathname.endsWith('/mdm/code-values') &&
        url.searchParams.get('codeGroupCode') === 'LOGISTICS_DOCUMENT_STATUS'
      );
    };
    const isWarehouseOptions = (request: Request) =>
      new URL(request.url).pathname.endsWith('/mdm/warehouses');
    const isBadge = (request: Request) =>
      new URL(request.url).pathname.endsWith('/app/pending-counts');
    expect(
      requests.filter(
        (request) =>
          !isOaLookup(request) &&
          !isStatusOptions(request) &&
          !isWarehouseOptions(request) &&
          !isBadge(request),
      ),
    ).toHaveLength(0);
  });
});
