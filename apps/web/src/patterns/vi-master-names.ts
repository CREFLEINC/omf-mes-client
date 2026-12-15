import { activeLocale, messages } from '@omf-mes/i18n';

/**
 * 서버가 베트남어 이름을 주지 않는 기준정보를 베트남어 화면에서만 번역표로 채운다(omf-all-around#501).
 * - 공통코드 값: 비어 있는 nameVi 만 채운다. codeName 은 공통코드 수정 창이 그대로 저장하므로 바꾸지 않는다.
 * - 알림 이벤트: eventName 을 바꾼다(이벤트는 코드로만 저장된다).
 * - 단위: uomName 을 바꾼다(단위를 고치는 화면이 없다).
 * - 공정·설비·생산라인 목록: 등록된 nameVi 가 있으면 이름을 nameVi 로 바꾸고 원래 이름은 registeredName 에 둔다.
 *   목록 경로만 바꾼다. 수정 창 값은 registeredNameOf 로 원래 이름을 채운다(공정·설비·계측기 매퍼) — 저장되는 이름은 그대로다.
 * - 그룹 번호(codeGroupId)로만 부른 코드값은 같은 세션에서 /mdm/code-groups 를 먼저 받아 둔 경우에만 번역된다.
 *   그 전에는 원래 이름이 그대로 보인다. 그룹 번호로 부르는 화면(공통코드·재고 조정)은 그룹 목록을 먼저 읽는다.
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

const NAME_FIELD = {
  processes: 'processName',
  equipments: 'equipmentName',
  lines: 'lineName',
} as const;

export const fillRegisteredNames = (body: unknown, field: string): unknown =>
  mapItems(body, (item) => {
    const vi = typeof item.nameVi === 'string' ? item.nameVi.trim() : '';
    const name = item[field];
    return vi === '' || typeof name !== 'string'
      ? item
      : { ...item, [field]: vi, registeredName: name };
  });

const pathOf = (url: string): string => new URL(url).pathname.replace(/\/+$/, '');

type Fill = (body: unknown, request: Request) => unknown;

/** 경로 끝 → 채우는 방법. 목록 경로만 둔다(상세 조회 …/{id} 는 손대지 않는다). */
const FILLS: readonly (readonly [suffix: string, fill: Fill])[] = [
  [
    '/mdm/code-values',
    (body, request) =>
      fillCodeValueNames(body, new URL(request.url).searchParams.get('codeGroupCode')),
  ],
  ['/app/notification-events', (body) => fillEventNames(body)],
  ['/mdm/uoms', (body) => fillUomNames(body)],
  ['/mdm/processes', (body) => fillRegisteredNames(body, NAME_FIELD.processes)],
  ['/mdm/equipments', (body) => fillRegisteredNames(body, NAME_FIELD.equipments)],
  ['/mdm/production-lines', (body) => fillRegisteredNames(body, NAME_FIELD.lines)],
];

/** 본문을 바꾸면 길이·압축 표시가 실제와 어긋나므로 그 두 머리글은 넘기지 않는다. */
const headersWithoutBodyFacts = (headers: Headers): Headers => {
  const copied = new Headers(headers);
  copied.delete('content-length');
  copied.delete('content-encoding');
  return copied;
};

const readJson = async (
  response: Response,
): Promise<{ ok: true; body: unknown } | { ok: false }> => {
  try {
    return { ok: true, body: (await response.clone().json()) as unknown };
  } catch {
    return { ok: false };
  }
};

/** 응답 JSON 에 번역을 채운다. 한국어 화면·다른 경로·GET 이 아닌 요청·실패 응답·JSON 아닌 응답은 손대지 않는다. */
export const withViMasterNames = async (
  request: Request,
  response: Response,
): Promise<Response> => {
  if (activeLocale() !== 'vi' || request.method !== 'GET' || !response.ok) return response;
  const path = pathOf(request.url);
  const isGroups = path.endsWith('/mdm/code-groups');
  const fill = FILLS.find(([suffix]) => path.endsWith(suffix))?.[1];
  if (!isGroups && fill === undefined) return response;
  const json = await readJson(response);
  if (!json.ok) return response;
  if (fill === undefined) {
    rememberCodeGroups(json.body);
    return response;
  }
  return new Response(JSON.stringify(fill(json.body, request)), {
    status: response.status,
    statusText: response.statusText,
    headers: headersWithoutBodyFacts(response.headers),
  });
};

/** 관리 화면의 「이름」 칸은 번역 전 등록 이름을 보인다 — 베트남어 이름은 옆 칸에 따로 있다(omf-all-around#501). */
export const registeredNameOf = (row: object, name: string): string => {
  const registered = (row as { registeredName?: unknown }).registeredName;
  return typeof registered === 'string' ? registered : name;
};
