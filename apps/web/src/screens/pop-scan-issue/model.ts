import type { ApiError, components } from '@omf-mes/api-client';
import { openPickedLotsOf, scanPickedLotOf, type OpenPickedLot } from '@omf-mes/domain';

type Schemas = components['schemas'];
export type PickingDetail = Schemas['PickingOrderDetailResponse'];
export type GoodsIssue = Schemas['GoodsIssue'];
export type GoodsIssueCreate = Schemas['GoodsIssueCreate'];
export type Pack = OpenPickedLot<Schemas['PickingLine'], Schemas['PickedLot']>;

export type ScanSets = ReadonlyMap<number, ReadonlySet<string>>;

const NONE: ReadonlySet<string> = new Set();
const PRODUCTION_ISSUE_TYPE = 'PRODUCTION';
const SERVER_FAULT = 500;
const NO_HTTP_STATUS = 0;

const hasPickedLeft = ({ pickedQty, issuedQty = 0 }: PickingDetail['lines'][number]): boolean =>
  pickedQty - issuedQty > 0;

export const packsOf = (detail: PickingDetail): Pack[] =>
  openPickedLotsOf(detail.lines.filter(hasPickedLeft));

const isUnpicked = (code: string, detail: PickingDetail): boolean =>
  openPickedLotsOf(detail.lines.filter((line) => !hasPickedLeft(line))).some(
    ({ lot }) => lot.lotNo === code,
  );

export const scannedOf = (scans: ScanSets, orderId: number): ReadonlySet<string> =>
  scans.get(orderId) ?? NONE;

export const checkedPacksOf = (packs: readonly Pack[], scanned: ReadonlySet<string>): Pack[] =>
  packs.filter((pack) => scanned.has(pack.key));

export const packNameOf = ({ lot }: Pack): string | null => {
  const parent = lot.splitFromLot?.lotNo;

  if (parent === undefined) return null;

  return lot.lotNo.startsWith(`${parent}-`) ? lot.lotNo.slice(parent.length + 1) : lot.lotNo;
};

type Hit = { kind: 'ok' | 'again'; orderId: number; packs: Pack[] };

export type ScanFound = Hit | { kind: 'issued' | 'box' | 'other' | 'unpicked' | 'several' };

export const findScanned = (
  code: string,
  details: readonly PickingDetail[],
  scans: ScanSets,
  chosenId: number | null,
): ScanFound => {
  const hits: Hit[] = [];
  let miss: ScanFound = { kind: 'other' };

  for (const detail of details) {
    const orderId = detail.pickingOrder.pickingOrderId;
    const found = scanPickedLotOf(code, detail.lines, packsOf(detail), scannedOf(scans, orderId));

    if (found.kind === 'ok' || found.kind === 'again') {
      hits.push({ kind: found.kind, orderId, packs: found.bags });
    } else if (isUnpicked(code, detail)) miss = { kind: 'unpicked' };
    else if (found.kind !== 'other') miss = { kind: found.kind };
  }

  const [first] = hits;

  if (first === undefined) return miss;
  if (hits.length === 1) return first;

  return hits.find(({ orderId }) => orderId === chosenId) ?? { kind: 'several' };
};

export const productionIssueTypeOf = (codes: readonly { code: string }[]): string | null =>
  codes.some(({ code }) => code === PRODUCTION_ISSUE_TYPE) ? PRODUCTION_ISSUE_TYPE : null;

export const toIssueBody = (
  { pickingOrder }: PickingDetail,
  packs: readonly Pack[],
  issueTypeCode: string,
  businessDate: string,
  now: Date,
): GoodsIssueCreate => {
  const occurredAt = now.toISOString();

  return {
    issueTypeCode,
    sourceDocumentTypeCode: 'PICKING_ORDER',
    sourceDocumentId: pickingOrder.pickingOrderId,
    sourceWarehouseId: pickingOrder.warehouseId,
    issuedAt: occurredAt,
    sendToErp: true,
    postImmediately: true,
    businessDate,
    occurredAt,
    lines: packs.map(({ line, lot, qty }) => ({
      pickingLineId: line.pickingLineId,
      itemId: line.itemId,
      lotId: lot.lotId,
      issueQty: qty,
      uomId: line.uomId,
      sourceLocationId: lot.locationId,
    })),
  };
};

export const isOutcomeUnknown = (error: ApiError): boolean =>
  error.kind === 'network' ||
  (error.kind === 'http' && (error.status === NO_HTTP_STATUS || error.status >= SERVER_FAULT));

export const refusalOf = (error: ApiError): string | null => {
  const texts =
    error.kind === 'validation' || error.kind === 'stateLocked'
      ? error.errors.map(({ message }) => message)
      : 'message' in error
        ? [error.message]
        : [];
  const text = [...new Set(texts)].filter((each) => each !== undefined && each !== '').join(' ');

  return text === '' ? null : text;
};
