
export type ScreenRouteTable = Readonly<Record<string, string>>;

export const SCREEN_ROUTES: ScreenRouteTable = {};

export const screenPathOf = (screenId: string, routes: ScreenRouteTable): string | null =>
  screenId === '' ? null : (routes[screenId] ?? null);

export type ScreenOpenBlock = { kind: 'noScreenId' } | { kind: 'unmapped' };

export type ScreenOpenState = { kind: 'open'; path: string } | ScreenOpenBlock;

export const judgeScreenOpen = (screenId: string, routes: ScreenRouteTable): ScreenOpenState => {
  if (screenId === '') return { kind: 'noScreenId' };

  const path = screenPathOf(screenId, routes);

  return path === null ? { kind: 'unmapped' } : { kind: 'open', path };
};

export const describeScreenOpenBlock = (
  block: ScreenOpenBlock,
  texts: { noScreenId: string; unmapped: string },
): string => {
  switch (block.kind) {
    case 'noScreenId':
      return texts.noScreenId;
    case 'unmapped':
      return texts.unmapped;
  }
};
