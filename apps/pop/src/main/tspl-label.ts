
const MEDIA_WIDTH_MM = 100;
const MEDIA_HEIGHT_MM = 60;

const DOTS_PER_MM = 8;

const dots = (millimetres: number): number => Math.round((millimetres / 25.4) * 203);

const FONT = '0';

const MIN_POINT = 7;

export class LabelTooSmallError extends Error {
  constructor(point: number) {
    super(`글자를 ${String(point)}pt 로 줄일 수 없다 — 최소 ${String(MIN_POINT)}pt 다`);
    this.name = 'LabelTooSmallError';
  }
}

function text(x: number, y: number, point: number, content: string): string {
  if (point < MIN_POINT) throw new LabelTooSmallError(point);

  return `TEXT ${String(x)},${String(y)},"${FONT}",0,${String(point)},${String(point)},"${escapeTspl(content)}"`;
}

export function escapeTspl(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function fit(content: string, point: number, available: number): number {
  const widthAt = (pt: number): number => content.length * pt * 0.5 * (203 / 72);

  let chosen = point;

  while (chosen > MIN_POINT && widthAt(chosen) > available) chosen -= 1;

  return chosen;
}

function clip(content: string, point: number, available: number): string {
  const per = point * 0.5 * (203 / 72);
  const room = Math.floor(available / per);

  return content.length <= room ? content : `${content.slice(0, Math.max(room - 1, 1))}~`;
}

function dataMatrix(x: number, y: number, size: number, content: string): string {
  return `DMATRIX ${String(x)},${String(y)},${String(size)},${String(size)},"${escapeTspl(content)}"`;
}

function head(widthMm: number, heightMm: number): string[] {
  return [
    `SIZE ${String(widthMm)} mm,${String(heightMm)} mm`,
    'GAP 2 mm,0 mm',
    'DIRECTION 1',
    'CLS',
  ];
}

const finish = (lines: readonly string[]): string => [...lines, 'PRINT 1'].join('\r\n') + '\r\n';

export interface LotLabelFields {
  type: string;
  status: string;
  partNo: string;
  partName: string;
  lotNo: string;
  qty: string;
  uom: string;
  dateCaption: string;
  dateTime: string;
  extra?: string;
}

export function buildLotLabel(fields: LotLabelFields): string {
  const pad = dots(2);
  const left = pad + dots(1.5);
  const width = dots(80);
  const height = dots(30);

  const matrix = dots(12);
  const matrixX = width - pad - matrix;
  const matrixY = pad + dots(1);

  const wTop = matrixX - left - dots(2);
  const wBelow = width - left - pad;

  const rows = { head: 14, partNo: 48, partName: 90, qty: 122, lot: 164, date: 200 };

  const headText = `${fields.type}  ${fields.status}`;
  const partNoText = `PART NO.: ${fields.partNo}`;
  const lotText = `LOT NO.: ${fields.lotNo}`;
  const qtyText = `QTY: ${fields.qty} ${fields.uom}`;
  const dateText = `${fields.dateCaption}: ${fields.dateTime}`;

  const partNoPoint = fit(partNoText, 12, wTop);
  const qtyPoint = fit(qtyText, 12, wBelow);
  const headPoint = fit(headText, 10, wTop);
  const lotPoint = fit(lotText, 10, wBelow);
  const namePoint = fit(fields.partName, 9, wTop);
  const capPoint = fit(dateText, 8, wBelow / 2);

  return finish([
    ...head(MEDIA_WIDTH_MM, MEDIA_HEIGHT_MM),
    `BOX 0,0,${String(width - 1)},${String(height - 1)},2`,
    text(left, rows.head, headPoint, clip(headText, headPoint, wTop)),
    text(left, rows.partNo, partNoPoint, clip(partNoText, partNoPoint, wTop)),
    text(left, rows.partName, namePoint, clip(fields.partName, namePoint, wTop)),
    text(left, rows.qty, qtyPoint, clip(qtyText, qtyPoint, wBelow)),
    text(left, rows.lot, lotPoint, clip(lotText, lotPoint, wBelow)),
    text(left, rows.date, capPoint, clip(dateText, capPoint, wBelow / 2)),
    ...(fields.extra === undefined
      ? []
      : [
          text(
            left + Math.round(wBelow / 2),
            rows.date,
            capPoint,
            clip(fields.extra, capPoint, wBelow / 2),
          ),
        ]),
    dataMatrix(matrixX, matrixY, matrix, lotBarcode(fields)),
  ]);
}

export interface ShippingLabelFields {
  type: string;
  status: string;
  shipTo: string;
  customerPartNo: string;
  partNo: string;
  partName: string;
  lotNo: string;
  qty: string;
  uom: string;
  boxNo: string;
  shipmentNo: string;
  shipDateTime: string;
}

export function buildShippingLabel(fields: ShippingLabelFields): string {
  const matrix = 18 * DOTS_PER_MM;

  return finish([
    ...head(MEDIA_WIDTH_MM, MEDIA_HEIGHT_MM),
    text(16, 16, 13, fields.type),
    text(150, 16, 13, `STATUS: ${fields.status}`),
    text(16, 64, 11, `SHIP TO: ${fields.shipTo}`),
    text(16, 108, 15, `CUSTOMER P/N: ${fields.customerPartNo}`),
    text(16, 162, 12, `PART NO.: ${fields.partNo}`),
    text(16, 204, 11, fields.partName),
    text(16, 246, 12, `LOT NO.: ${fields.lotNo}`),
    text(16, 292, 15, `QTY: ${fields.qty} ${fields.uom}`),
    text(330, 296, 11, `BOX NO.: ${fields.boxNo}`),
    text(16, 348, 10, `SHIPMENT NO.: ${fields.shipmentNo}`),
    text(16, 388, 10, `SHIP DT: ${fields.shipDateTime}`),
    dataMatrix(570, 120, matrix, shippingBarcode(fields)),
  ]);
}

function lotBarcode(fields: LotLabelFields): string {
  return join(['L1', fields.type, fields.partNo, fields.lotNo, fields.qty, fields.uom]);
}

function shippingBarcode(fields: ShippingLabelFields): string {
  return join([
    'S1',
    fields.shipmentNo,
    fields.customerPartNo,
    fields.lotNo,
    fields.qty,
    fields.uom,
    fields.boxNo.split('/')[0] ?? fields.boxNo,
  ]);
}

const join = (parts: readonly string[]): string =>
  parts.map((part) => part.replace(/\|/g, ' ')).join('|');

export const SAMPLE_LOT: LotLabelFields = {
  type: 'WIP',
  status: 'OK',
  partNo: 'PRT-000001',
  partName: 'SAMPLE PART BLK',
  lotNo: '000000-A01',
  qty: '1000',
  uom: 'EA',
  dateCaption: 'MFG DT',
  dateTime: '26-08-05 14:25',
  extra: 'WO NO.: WO000000001',
};

export const SAMPLE_SHIPPING: ShippingLabelFields = {
  type: 'SHIP',
  status: 'RELEASED',
  shipTo: 'SAMPLE BUYER CO., LTD.',
  customerPartNo: 'CPN-000001',
  partNo: 'FGD-000001',
  partName: 'SAMPLE ASSY',
  lotNo: '000000-B01',
  qty: '100',
  uom: 'EA',
  boxNo: '07/40',
  shipmentNo: 'SHP-000001',
  shipDateTime: '26-08-05 17:40',
};
