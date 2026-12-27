import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, vi } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { SessionProvider, type Session } from '../../patterns/session';
import { DRAWING_MAX_BYTES } from './layout-draft';
import type { StockBalance } from './location-stock';
import { LayoutEditorDialog } from './layout-editor-dialog';
import { WarehouseLayoutScreen } from './screen';

export const t = messages.warehouseLayout;
export const wl = messages.warehouseLocation;

export const WAREHOUSE_ID = 12;
// ui-check-ignore: C-13 시험 자료 — 화면 문구가 아니라 창고 선택지 표기를 그대로 맞춘 값
export const WAREHOUSE_LABEL = 'SYN-WH-12 · 합성 창고';
export const LAYOUT_PATH = `/mdm/warehouses/${String(WAREHOUSE_ID)}/layout`;
export const WAREHOUSES_PATH = '/mdm/warehouses';
export const LOCATIONS_PATH = '/mdm/locations';
export const UPLOAD_PATH = '/app/attachments';
const BALANCES_PATH = '/inventory/balances';
const STOCKED_LOCATIONS_PATH = '/inventory/stocked-locations';
const UOMS_PATH = '/mdm/uoms';
const CODE_VALUES_PATH = '/mdm/code-values';
export const UOM_ID = 70;

export const stockRow = (
  locationId: number,
  itemCode: string,
  lotNo: string | null,
  onHandQty: number,
): StockBalance => ({
  groupBy: 'LOCATION',
  warehouseId: WAREHOUSE_ID,
  locationId,
  itemId: 1,
  itemCode,
  itemName: `${itemCode} 합성 품목`,
  lotNo,
  ownershipTypeCode: 'OWNED',
  onHandQty,
  reservedQty: 0,
  pickedQty: 0,
  blockedQty: 0,
  inTransitQty: 0,
  availableQty: onHandQty,
  uomId: UOM_ID,
  qualityStatusCode: 'NORMAL',
});
export const OLD_ATTACHMENT_ID = 100;
export const NEW_ATTACHMENT_ID = 5001;
export const ROUTE = `/?warehouse=${String(WAREHOUSE_ID)}`;
export const BLOB_URL = 'blob:drawing';

export const PNG_BYTES = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

export const pathOf = (request: Request): string => new URL(request.url).pathname;

export const contentPath = (attachmentId: number): string =>
  `/app/attachments/${String(attachmentId)}/content`;

export interface MarkerSeed {
  locationId: number;
  x: number;
  y: number;
  width?: number;
  height?: number;
  rotation?: number;
}

export interface LayoutSeed {
  etag: string;
  drawingAttachmentId: number | null;
  markers: MarkerSeed[];
}

export interface ReplaceBody {
  markers: MarkerSeed[];
  drawingAttachmentId?: number;
}

export interface PutRecord {
  headers: Headers;
  body: ReplaceBody;
}

export type LocationSeed = components['schemas']['Location'];

export const locationSeed = (
  locationId: number,
  locationCode: string,
  extra: Partial<LocationSeed> = {},
): LocationSeed => ({
  locationId,
  warehouseId: WAREHOUSE_ID,
  parentLocationId: null,
  locationCode,
  locationName: `${locationCode} 위치`,
  aliasName: null,
  locationLevelCode: 'ZONE',
  systemRoleCode: null,
  isActive: true,
  isLeaf: true,
  hasItemRestriction: false,
  itemRestricted: false,
  ...extra,
});

export const LOCATION_ROWS: LocationSeed[] = [
  locationSeed(7, 'SYN-LOC-07', { locationName: '합성 위치 가' }),
  locationSeed(8, 'SYN-LOC-08', { locationName: '합성 위치 나' }),
];

export const listBody = (items: unknown[]) => ({
  items,
  page: { page: 1, size: 20, total: items.length },
});

export const SERVER_MARKER_SHAPE = { width: 0.05, height: 0.05, rotation: 0 };

export const layoutResponse = (seed: LayoutSeed): Response =>
  jsonResponse(
    {
      warehouseId: WAREHOUSE_ID,
      ...(seed.drawingAttachmentId === null
        ? {}
        : { drawingAttachmentId: seed.drawingAttachmentId }),
      markers: seed.markers.map((marker) => ({ ...SERVER_MARKER_SHAPE, ...marker })),
    },
    { headers: { ETag: seed.etag } },
  );

export const attachmentBody = (attachmentId: number) => ({
  attachmentId,
  targetTypeCode: 'WAREHOUSE',
  targetId: WAREHOUSE_ID,
  fileName: 'layout.png',
  contentType: 'image/png',
  byteSize: PNG_BYTES.length,
  uploadedAt: '2026-09-15T09:00:00+09:00',
});

export const conflictResponse = (): Response =>
  jsonResponse(
    { conflictCause: 'user', message: '다른 사용자가 먼저 수정했습니다.' },
    { status: 409 },
  );

export const pngFile = (name = 'layout.png'): File =>
  new File([PNG_BYTES], name, { type: 'image/png' });

export const hugePngFile = (): File => {
  const file = pngFile('큰도면.png');

  Object.defineProperty(file, 'size', { value: DRAWING_MAX_BYTES + 1 });

  return file;
};

export const deferred = (): {
  promise: Promise<Response>;
  settle: (response: Response) => void;
} => {
  let settle!: (response: Response) => void;
  const promise = new Promise<Response>((resolve) => {
    settle = resolve;
  });

  return { promise, settle };
};

export interface Script {
  layouts: LayoutSeed[];
  locations?: LocationSeed[];
  content?: () => Response | Promise<Response>;
  upload?: () => Response | Promise<Response>;
  puts?: (() => Response | Promise<Response>)[];
  balances?: StockBalance[];
  stock?: (() => Response | Promise<Response>)[];
  extraRoutes?: StubRoute[];
}

type Subject = 'screen' | 'editor';

const renderSubject = (subject: Subject, script: Script, options: RenderOptions = {}) => {
  const layoutGets: Request[] = [];
  const uploads: string[] = [];
  const puts: PutRecord[] = [];
  const contentGets: Request[] = [];
  const warehouseGets: Request[] = [];
  const putResponders = script.puts ?? [];

  const at = <T,>(list: T[], index: number): T => list[Math.min(index, list.length - 1)] as T;

  const stockGets: Request[] = [];
  const routes: StubRoute[] = [
    ...(script.extraRoutes ?? []),
    {
      match: (request) => request.method === 'GET' && pathOf(request) === BALANCES_PATH,
      respond: (request) => {
        const index = stockGets.length;

        stockGets.push(request);

        return script.stock === undefined
          ? jsonResponse(listBody(script.balances ?? []))
          : at(script.stock, index)();
      },
    },
    {
      match: (request) => request.method === 'GET' && pathOf(request) === STOCKED_LOCATIONS_PATH,
      respond: () =>
        jsonResponse({
          locationIds: [...new Set((script.balances ?? []).flatMap((row) => row.locationId ?? []))],
          inTransitLocationIds: [],
        }),
    },
    {
      match: (request) => request.method === 'GET' && pathOf(request) === UOMS_PATH,
      respond: () => jsonResponse(listBody([{ uomId: UOM_ID, uomCode: 'EA', isActive: true }])),
    },
    {
      match: (request) =>
        request.method === 'GET' &&
        pathOf(request) === CODE_VALUES_PATH &&
        new URL(request.url).searchParams.get('codeGroupCode') === 'LOT_STATUS',
      respond: () =>
        jsonResponse(
          listBody([{ code: 'NORMAL', codeName: '정상', nameKo: '정상', isActive: true }]),
        ),
    },
    {
      match: (request) => request.method === 'GET' && pathOf(request) === WAREHOUSES_PATH,
      respond: (request) => {
        warehouseGets.push(request);
        return jsonResponse(
          listBody([
            {
              warehouseId: WAREHOUSE_ID,
              warehouseCode: 'SYN-WH-12',
              warehouseName: '합성 창고',
              isActive: true,
            },
          ]),
        );
      },
    },
    {
      match: (request) => request.method === 'GET' && pathOf(request) === LOCATIONS_PATH,
      respond: () => jsonResponse(listBody(script.locations ?? LOCATION_ROWS)),
    },
    {
      match: (request) => request.method === 'GET' && pathOf(request) === LAYOUT_PATH,
      respond: (request) => {
        const seed = at(script.layouts, layoutGets.length);

        layoutGets.push(request);

        return layoutResponse(seed);
      },
    },
    {
      match: (request) => request.method === 'GET' && pathOf(request).endsWith('/content'),
      respond: (request) => {
        contentGets.push(request);

        return (
          script.content ??
          (() => new Response(PNG_BYTES, { status: 200, headers: { 'Content-Type': 'image/png' } }))
        )();
      },
    },
    {
      match: (request) => request.method === 'POST' && pathOf(request) === UPLOAD_PATH,
      respond: async (request) => {
        uploads.push(await request.clone().text());

        return (
          script.upload ?? (() => jsonResponse(attachmentBody(NEW_ATTACHMENT_ID), { status: 201 }))
        )();
      },
    },
    {
      match: (request) => request.method === 'PUT' && pathOf(request) === LAYOUT_PATH,
      respond: async (request) => {
        const index = puts.length;

        puts.push({
          headers: new Headers(request.headers),
          body: (await request.clone().json()) as ReplaceBody,
        });

        return putResponders.length === 0
          ? layoutResponse({ ...at(script.layouts, 99), etag: '"99"' })
          : at(putResponders, index)();
      },
    },
  ];

  const user = userEvent.setup();
  const onClose = vi.fn();
  const onSaved = vi.fn();
  const view = renderWithProviders(
    subject === 'screen' ? (
      <SessionProvider>
        <WarehouseLayoutScreen />
      </SessionProvider>
    ) : (
      <LayoutEditorDialog
        warehouseId={WAREHOUSE_ID}
        warehouseLabel={WAREHOUSE_LABEL}
        onClose={onClose}
        onSaved={onSaved}
      />
    ),
    {
      fetch: createStubFetch(routes),
      route: ROUTE,
      session: options.session ?? SYNTHETIC_SESSION,
    },
  );

  return {
    ...view,
    user,
    layoutGets,
    uploads,
    puts,
    contentGets,
    warehouseGets,
    stockGets,
    onClose,
    onSaved,
  };
};

interface RenderOptions {
  session?: Session;
}

export const renderScreen = (script: Script, options?: RenderOptions) =>
  renderSubject('screen', script, options);

export const renderEditor = (script: Script, options?: RenderOptions) =>
  renderSubject('editor', script, options);

export const loaded = async (): Promise<void> => {
  await screen.findByRole('group', { name: t.map.imageLabel });
};

export const fileInput = (): HTMLElement =>
  screen.getByLabelText(t.map.upload, { selector: 'input' });

export const uploadButton = (): HTMLElement => screen.getByRole('button', { name: t.map.upload });

export const board = (): HTMLElement => screen.getByRole('group', { name: t.map.imageLabel });

export const stubBoardRect = (element: HTMLElement): void => {
  element.getBoundingClientRect = (): DOMRect =>
    ({
      left: 40,
      top: 30,
      width: 200,
      height: 100,
      right: 240,
      bottom: 130,
      x: 40,
      y: 30,
      toJSON: () => ({}),
    }) as DOMRect;
};

export const busyOverlay = (): HTMLElement => {
  const overlay = document.querySelector<HTMLElement>('.drawing-busy');

  if (overlay === null) throw new Error('가림막이 서 있지 않습니다.');

  return overlay;
};

export const hasBusyOverlay = (): boolean => document.querySelector('.drawing-busy') !== null;

export const pinName = (code: string): RegExp => new RegExp(`^${code}(?: |$)`, 'u');

export const locationButton = (code: string): HTMLElement =>
  within(screen.getByRole('region', { name: t.panes.locations })).getByRole('button', {
    name: code,
  });

export const withDrawing = (
  markers: MarkerSeed[] = [{ locationId: 7, x: 0.1, y: 0.2 }],
): LayoutSeed => ({
  etag: '"7"',
  drawingAttachmentId: OLD_ATTACHMENT_ID,
  markers,
});

export const withoutDrawing = (
  markers: MarkerSeed[] = [{ locationId: 7, x: 0.1, y: 0.2 }],
): LayoutSeed => ({
  etag: '"7"',
  drawingAttachmentId: null,
  markers,
});

export const stubObjectUrls = (): void => {
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => BLOB_URL);
    URL.revokeObjectURL = vi.fn();
  });
};

export const TREE_ROWS: LocationSeed[] = [
  locationSeed(1, 'Z01', { aliasName: 'A구역', isLeaf: false }),
  locationSeed(7, 'Z01-R001', { parentLocationId: 1, locationLevelCode: 'RACK', isLeaf: false }),
  locationSeed(9, 'Z01-R001-L01', { parentLocationId: 7, locationLevelCode: 'LEVEL' }),
  locationSeed(3, 'SYS-STAGING', { locationName: 'STAGING', systemRoleCode: 'PUTAWAY_STAGING' }),
];

export const locationTable = (): HTMLElement =>
  within(screen.getByRole('region', { name: t.panes.locations })).getByRole('table');

export const rowOf = (code: string): HTMLElement => {
  const row = locationButton(code).closest('tr');
  if (row === null) throw new Error(`${code} 줄이 없습니다.`);
  return row;
};
