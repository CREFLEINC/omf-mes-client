
export type CardRouteTable = Readonly<Record<string, string>>;

export const CARD_ROUTES: CardRouteTable = {};

export const cardPathOf = (
  cardCode: string,
  axes: URLSearchParams,
  routes: CardRouteTable,
): string | null => {
  if (cardCode === '') return null;

  const path = routes[cardCode];

  if (path === undefined) return null;

  const query = axes.toString();

  return query === '' ? path : `${path}?${query}`;
};
