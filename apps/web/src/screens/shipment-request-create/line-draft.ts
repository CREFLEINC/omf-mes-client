import type { SalesOrderLineView, ShipmentRequestLineDraft } from './types';

let draftSequence = 0;

const NO_WAREHOUSE = { warehouseId: '', warehouseFilled: false, warehouseCleared: false } as const;

const nextKey = (prefix: string): string => {
  draftSequence += 1;

  return `${prefix}:${String(draftSequence)}`;
};

export const lineDraftsFromSalesOrder = (
  lines: readonly SalesOrderLineView[],
): ShipmentRequestLineDraft[] =>
  lines
    .filter((line) => line.cancelledAt === null)
    .map((line) => ({ line, remaining: line.orderedQty - line.assignedQty }))
    .filter(({ remaining }) => remaining > 0)
    .map(({ line, remaining }) => ({
      key: nextKey('order'),
      salesOrderLineId: line.salesOrderLineId,
      itemId: String(line.itemId),
      requestedQty: String(remaining),
      allocatedQty: String(remaining),
      uomId: String(line.uomId),
      shippingInspectionRequired: false,
      ...NO_WAREHOUSE,
      splitOf: null,
      salesOrderLineNo: line.lineNo,
      erpStorageLocationCode: line.erpStorageLocationCode,
    }));

export const emptyLineDraft = (): ShipmentRequestLineDraft => ({
  key: nextKey('new'),
  salesOrderLineId: null,
  itemId: '',
  requestedQty: '',
  allocatedQty: '',
  uomId: '',
  shippingInspectionRequired: false,
  ...NO_WAREHOUSE,
  splitOf: null,
  salesOrderLineNo: null,
  erpStorageLocationCode: null,
});

export const firstLineWarehouse = (lines: readonly ShipmentRequestLineDraft[]): string =>
  lines[0]?.warehouseId ?? '';

const withFirstWarehouse = (
  line: ShipmentRequestLineDraft,
  warehouseId: string,
): ShipmentRequestLineDraft =>
  warehouseId === ''
    ? line
    : { ...line, warehouseId, warehouseFilled: true, warehouseCleared: false };

export const addLineDraft = (
  lines: readonly ShipmentRequestLineDraft[],
): ShipmentRequestLineDraft[] => [
  ...lines,
  withFirstWarehouse(emptyLineDraft(), firstLineWarehouse(lines)),
];

export const appendItemLines = (
  lines: readonly ShipmentRequestLineDraft[],
  items: readonly { itemId: number; baseUomId: number }[],
): ShipmentRequestLineDraft[] => {
  const warehouseId = firstLineWarehouse(lines);

  return [
    ...lines,
    ...items.map((item) =>
      withFirstWarehouse(lineDraftFromItem(item.itemId, item.baseUomId), warehouseId),
    ),
  ];
};

export const setLineWarehouse = (
  lines: readonly ShipmentRequestLineDraft[],
  key: string,
  warehouseId: string,
): ShipmentRequestLineDraft[] => {
  const isFirst = lines[0]?.key === key;

  return lines.map((line) => {
    if (line.key === key) {
      return { ...line, warehouseId, warehouseFilled: false, warehouseCleared: false };
    }
    if (isFirst && warehouseId !== '' && line.warehouseId === '' && !line.warehouseCleared) {
      return { ...line, warehouseId, warehouseFilled: true };
    }

    return line;
  });
};

export const splitLineDraft = (
  lines: readonly ShipmentRequestLineDraft[],
  key: string,
): ShipmentRequestLineDraft[] => {
  const origin = lines.find((line) => line.key === key);

  if (origin === undefined || origin.salesOrderLineId === null || origin.splitOf !== null) {
    return [...lines];
  }

  const split: ShipmentRequestLineDraft = withFirstWarehouse(
    {
      ...emptyLineDraft(),
      key: nextKey('split'),
      salesOrderLineId: origin.salesOrderLineId,
      itemId: origin.itemId,
      uomId: origin.uomId,
      allocatedQty: '0',
      shippingInspectionRequired: origin.shippingInspectionRequired,
      ...(origin.inspectionTouched === true ? { inspectionTouched: true as const } : {}),
      splitOf: origin.key,
      salesOrderLineNo: origin.salesOrderLineNo,
    },
    firstLineWarehouse(lines),
  );

  const lastIndexOfGroup = lines.reduce(
    (last, line, index) => (line.key === key || line.splitOf === key ? index : last),
    -1,
  );
  const next = [...lines];

  next.splice(lastIndexOfGroup + 1, 0, split);

  return next;
};

export const clearWarehousesOutside = (
  lines: readonly ShipmentRequestLineDraft[],
  allowedWarehouseIds: ReadonlySet<string>,
): ShipmentRequestLineDraft[] =>
  lines.map((line) =>
    line.warehouseId !== '' && !allowedWarehouseIds.has(line.warehouseId)
      ? { ...line, warehouseId: '', warehouseFilled: false, warehouseCleared: true }
      : line,
  );

export const lineDraftFromItem = (itemId: number, baseUomId: number): ShipmentRequestLineDraft => ({
  ...emptyLineDraft(),
  itemId: String(itemId),
  uomId: String(baseUomId),
});

export const removeLineDraft = (
  lines: readonly ShipmentRequestLineDraft[],
  key: string,
): ShipmentRequestLineDraft[] => lines.filter((line) => line.key !== key && line.splitOf !== key);

export const patchLineDraft = (
  lines: readonly ShipmentRequestLineDraft[],
  key: string,
  patch: Partial<Omit<ShipmentRequestLineDraft, 'key'>>,
): ShipmentRequestLineDraft[] =>
  lines.map((line) => (line.key === key ? { ...line, ...patch } : line));

export const fillWarehousesFromErp = (
  lines: readonly ShipmentRequestLineDraft[],
  warehouseIdByCode: ReadonlyMap<string, string>,
): ShipmentRequestLineDraft[] => {
  let changed = false;
  const next = lines.map((line) => {
    if (line.warehouseId !== '' || line.warehouseCleared || line.erpStorageLocationCode === null) {
      return line;
    }

    const warehouseId = warehouseIdByCode.get(line.erpStorageLocationCode);

    if (warehouseId === undefined) return line;
    changed = true;

    return { ...line, warehouseId, warehouseFilled: true };
  });

  return changed ? next : (lines as ShipmentRequestLineDraft[]);
};

export const setAllWarehouses = (
  lines: readonly ShipmentRequestLineDraft[],
  warehouseId: string,
): ShipmentRequestLineDraft[] =>
  lines.map((line) => ({ ...line, warehouseId, warehouseFilled: false, warehouseCleared: false }));

export const setAllInspection = (
  lines: readonly ShipmentRequestLineDraft[],
  required: boolean,
): ShipmentRequestLineDraft[] =>
  lines.map((line) => ({ ...line, shippingInspectionRequired: required, inspectionTouched: true }));

/** 사용자가 손대지 않은 줄의 「검사」를 품목 기본값으로 채운다. 손댄 줄은 그대로 둔다. */
export const resolveInspection = (
  lines: readonly ShipmentRequestLineDraft[],
  defaultOf: (itemId: string) => boolean,
): ShipmentRequestLineDraft[] =>
  lines.map((line) =>
    line.inspectionTouched === true
      ? line
      : { ...line, shippingInspectionRequired: defaultOf(line.itemId) },
  );
