import { activeLocale, messages } from '@omf-mes/i18n';

/**
 * 서버가 베트남어 이름을 주지 않는 기준정보를 베트남어 화면에서만 번역표로 채운다(omf-all-around#501).
 * - 공통코드 값: 비어 있는 nameVi 만 채운다. codeName 은 공통코드 수정 창이 그대로 저장하므로 바꾸지 않는다.
 * - 알림 이벤트: eventName 을 바꾼다(이벤트는 코드로만 저장된다).
 * - 단위: uomName 을 바꾼다(단위를 고치는 화면이 없다).
 */
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const groupCodeById = new Map<number, string>();

const mapItems = (body: unknown, map: (item: Record<string, unknown>) => unknown): unknown =>
  isRecord(body) && Array.isArray(body.items)
    ? { ...body, items: body.items.map((item: unknown) => (isRecord(item) ? map(item) : item)) }
    : body;

export const rememberCodeGroups = (body: unknown): void => {
  if (!isRecord(body) || !Array.isArray(body.items)) return;
  for (const item of body.items) {
    if (
      isRecord(item) &&
      typeof item.codeGroupId === 'number' &&
      typeof item.groupCode === 'string'
    )
      groupCodeById.set(item.codeGroupId, item.groupCode);
  }
};

export const fillCodeValueNames = (body: unknown, groupCode: string | null): unknown =>
  mapItems(body, (item) => {
    const current = typeof item.nameVi === 'string' ? item.nameVi.trim() : '';
    if (current !== '' || typeof item.code !== 'string') return item;
    const group =
      groupCode ??
      (typeof item.codeGroupId === 'number' ? groupCodeById.get(item.codeGroupId) : undefined);
    const vi = group === undefined ? undefined : messages.codeValueNames[group]?.[item.code];
    return vi === undefined ? item : { ...item, nameVi: vi };
  });

export const fillEventNames = (body: unknown): unknown =>
  mapItems(body, (item) => {
    const vi =
      typeof item.eventCode === 'string'
        ? messages.notificationEventNames[item.eventCode]
        : undefined;
    return vi === undefined ? item : { ...item, eventName: vi };
  });

export const fillUomNames = (body: unknown): unknown =>
  mapItems(body, (item) => {
    const vi = typeof item.uomCode === 'string' ? messages.uomNames[item.uomCode] : undefined;
    return vi === undefined ? item : { ...item, uomName: vi };
  });

const pathOf = (url: string): string => new URL(url).pathname.replace(/\/+$/, '');

/** 응답 JSON 에 번역을 채운다. 한국어 화면·다른 경로·실패 응답은 손대지 않는다. */
export const withViMasterNames = async (
  request: Request,
  response: Response,
): Promise<Response> => {
  if (activeLocale() !== 'vi' || request.method !== 'GET' || !response.ok) return response;
  const path = pathOf(request.url);
  const kind = path.endsWith('/mdm/code-values')
    ? 'values'
    : path.endsWith('/mdm/code-groups')
      ? 'groups'
      : path.endsWith('/app/notification-events')
        ? 'events'
        : path.endsWith('/mdm/uoms')
          ? 'uoms'
          : null;
  if (kind === null) return response;
  let body: unknown;
  try {
    body = await response.clone().json();
  } catch {
    return response;
  }
  if (kind === 'groups') {
    rememberCodeGroups(body);
    return response;
  }
  const filled =
    kind === 'events'
      ? fillEventNames(body)
      : kind === 'uoms'
        ? fillUomNames(body)
        : fillCodeValueNames(body, new URL(request.url).searchParams.get('codeGroupCode'));
  return new Response(JSON.stringify(filled), {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
};
