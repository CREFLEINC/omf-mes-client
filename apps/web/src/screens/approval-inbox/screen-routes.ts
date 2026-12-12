
export interface ScreenRouteDescriptor {
  path: string;
  selectionKey: string;
}

export type ScreenRouteTable = Readonly<Record<string, ScreenRouteDescriptor>>;

export const SCREEN_ROUTES: ScreenRouteTable = {
  'W-04-02': { path: '/shipment/shipment-schedule', selectionKey: 'approvalRequestId' },
};

export const screenPathOf = (
  screenId: string,
  approvalRequestId: number,
  routes: ScreenRouteTable,
): string | null => {
  if (screenId === '') return null;

  if (!Object.hasOwn(routes, screenId)) return null;

  const route = routes[screenId];

  if (route === undefined) return null;

  const query = new URLSearchParams({ [route.selectionKey]: String(approvalRequestId) });

  return `${route.path}?${query.toString()}`;
};
