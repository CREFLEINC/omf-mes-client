
const MEDIA_WIDTH_MM = 100;
const MEDIA_HEIGHT_MM = 60;

const dots = (millimetres) => Math.round((millimetres / 25.4) * 203);

const FONT = '0';

const escapeTspl = (value) => String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');

const text = (x, y, point, content) =>
  `TEXT ${x},${y},"${FONT}",0,${point},${point},"${escapeTspl(content)}"`;

const dataMatrix = (x, y, size, content) =>
  `DMATRIX ${x},${y},${size},${size},"${escapeTspl(content)}"`;

const QR_MODULES = 25;

const qrCode = (x, y, targetDots, content) => {
  const cell = Math.max(1, Math.min(10, Math.round(targetDots / QR_MODULES)));

  return `QRCODE ${x},${y},M,${cell},A,0,"${escapeTspl(content)}"`;
};

const head = (widthMm, heightMm) => [
  `SIZE ${widthMm} mm,${heightMm} mm`,
  'GAP 2 mm,0 mm',
  'DIRECTION 1',
  'CLS',
];

const finish = (lines) => [...lines, 'PRINT 1'].join('\r\n') + '\r\n';

const MIN_POINT = 7;

function fit(content, point, available) {
  const widthAt = (pt) => String(content).length * pt * 0.5 * (203 / 72);

  let chosen = point;

  while (chosen > MIN_POINT && widthAt(chosen) > available) chosen -= 1;

  return chosen;
}

function clip(content, point, available) {
  const value = String(content);
  const room = Math.floor(available / (point * 0.5 * (203 / 72)));

  return value.length <= room ? value : `${value.slice(0, Math.max(room - 1, 1))}~`;
}

const join = (parts) => parts.map((part) => String(part).replace(/\|/g, ' ')).join('|');

const locationQrContent = (warehouseCode, locationCode) =>
  `${String(warehouseCode).replace(/\//g, '-')}/${String(locationCode)}`;

export function renderLotTspl(values) {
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

  const headText = `${values.type}  ${values.status}`;
  const partNoText = `PART NO.: ${values.partNo}`;
  const lotText = `LOT NO.: ${values.lotNo}`;
  const qtyText = `QTY: ${values.qty}`;
  const dateText = `MFG DT: ${values.mfgDt}`;

  const partNoPoint = fit(partNoText, 12, wTop);
  const qtyPoint = fit(qtyText, 12, wBelow);
  const headPoint = fit(headText, 10, wTop);
  const lotPoint = fit(lotText, 10, wBelow);
  const namePoint = fit(values.partName, 9, wTop);
  const capPoint = fit(dateText, 8, wBelow / 2);

  return finish([
    ...head(MEDIA_WIDTH_MM, MEDIA_HEIGHT_MM),
    `BOX 0,0,${width - 1},${height - 1},2`,
    text(left, rows.head, headPoint, clip(headText, headPoint, wTop)),
    text(left, rows.partNo, partNoPoint, clip(partNoText, partNoPoint, wTop)),
    text(left, rows.partName, namePoint, clip(values.partName, namePoint, wTop)),
    text(left, rows.qty, qtyPoint, clip(qtyText, qtyPoint, wBelow)),
    text(left, rows.lot, lotPoint, clip(lotText, lotPoint, wBelow)),
    text(left, rows.date, capPoint, clip(dateText, capPoint, wBelow / 2)),
    ...(values.extra === undefined
      ? []
      : [
          text(
            left + Math.round(wBelow / 2),
            rows.date,
            capPoint,
            clip(values.extra, capPoint, wBelow / 2),
          ),
        ]),
    dataMatrix(
      matrixX,
      matrixY,
      matrix,
      join(['L1', values.type, values.partNo, values.lotNo, values.qty]),
    ),
  ]);
}

export function renderLocationTspl(values) {
  const pad = dots(3);
  const left = pad + dots(2);
  const width = dots(100);
  const height = dots(60);
  const qr = dots(21);
  const qrX = width - pad - qr;
  const available = qrX - left - dots(3);
  const fullWidth = width - left - pad;

  const codePoint = fit(values.code, 28, available);
  const namePoint = fit(values.name, 13, fullWidth);
  const warehouseText = `WH: ${values.warehouse}`;
  const issueText = `ISSUE NO.: ${values.issueSeq}`;

  return finish([
    ...head(MEDIA_WIDTH_MM, MEDIA_HEIGHT_MM),
    `BOX 0,0,${width - 1},${height - 1},3`,
    text(left, dots(4), 12, clip(warehouseText, 12, available)),
    text(left, dots(13), codePoint, clip(values.code, codePoint, available)),
    text(left, dots(30), namePoint, clip(values.name, namePoint, fullWidth)),
    text(left, dots(40), 11, clip(issueText, 11, fullWidth)),
    text(left, dots(48), 9, clip(`ISSUED: ${values.issuedAt}`, 9, fullWidth)),
    qrCode(qrX, dots(5), qr, locationQrContent(values.warehouse, values.code)),
  ]);
}
