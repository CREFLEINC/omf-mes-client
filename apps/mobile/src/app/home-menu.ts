import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

type TerminalWorkCountKey = keyof components['schemas']['TerminalWorkCounts'];

const t = messages.shellHome;

const PRODUCTION_WAREHOUSE = 'PRODUCTION';
const MATERIAL_WAREHOUSE = 'MATERIAL';
const PRODUCT_WAREHOUSE = 'PRODUCT';

export interface HomeScreen {
  to: string;
  label: string;
  icon: string;
  description: string;
  countKey?: TerminalWorkCountKey;
  extraCountKey?: TerminalWorkCountKey;
  parent?: string;
  onlyAtWarehouseTypes?: readonly string[];
  warehouseTypes?: readonly string[];
  needsWarehouse?: boolean;
}

export interface HomeArea {
  id: string;
  label: string;
  summary: string;
  icon: string;
  screens: HomeScreen[];
}

export const homeAreas: HomeArea[] = [
  {
    id: 'inbound',
    label: t.areas.inbound.label,
    summary: t.areas.inbound.summary,
    icon: 'local_shipping',
    screens: [
      {
        to: '/inbound-receipt',
        warehouseTypes: [MATERIAL_WAREHOUSE],
        label: messages.inboundReceipt.title,
        icon: 'local_shipping',
        description: t.screens.inboundReceipt,
      },
      {
        to: '/inbound-close',
        warehouseTypes: [MATERIAL_WAREHOUSE],
        label: messages.inboundClose.title,
        icon: 'assignment_turned_in',
        description: t.screens.inboundClose,
      },
      {
        to: '/product-receipt',
        warehouseTypes: [PRODUCT_WAREHOUSE],
        label: messages.productReceipt.title,
        icon: 'warehouse',
        description: t.screens.productReceipt,
      },
    ],
  },
  {
    id: 'warehouse',
    label: t.areas.warehouse.label,
    summary: t.areas.warehouse.summary,
    icon: 'warehouse',
    screens: [
      {
        to: '/putaway',
        warehouseTypes: [MATERIAL_WAREHOUSE],
        countKey: 'putaway',
        label: messages.putaway.title,
        icon: 'shelves',
        description: t.screens.putaway,
      },
      {
        to: '/material-return',
        warehouseTypes: [PRODUCTION_WAREHOUSE],
        label: messages.materialReturn.pda.title,
        icon: 'assignment_return',
        description: messages.materialReturn.pda.menuDescription,
      },
      {
        to: '/putaway-history',
        warehouseTypes: [MATERIAL_WAREHOUSE],
        label: messages.putawayHistory.title,
        icon: 'history',
        description: t.screens.putawayHistory,
      },
      {
        to: '/stock-transfer',
        countKey: 'stockTransferArrival',
        label: messages.stockTransfer.title,
        icon: 'swap_horiz',
        description: t.screens.stockTransfer,
      },
      {
        to: '/location-move',
        label: messages.locationMove.title,
        icon: 'move_location',
        description: t.screens.locationMove,
        needsWarehouse: true,
      },
      {
        to: '/material-picking',
        warehouseTypes: [MATERIAL_WAREHOUSE],
        countKey: 'materialPicking',
        label: messages.materialPicking.title,
        icon: 'outbox',
        description: t.screens.materialPicking,
      },
      {
        to: '/production-issue',
        countKey: 'productionIssue',
        onlyAtWarehouseTypes: [PRODUCTION_WAREHOUSE],
        label: messages.productionIssue.title,
        icon: 'conveyor_belt',
        description: messages.productionIssue.menuDescription,
      },
      {
        to: '/shopfloor-receipt',
        warehouseTypes: [PRODUCTION_WAREHOUSE],
        countKey: 'shopfloorReceipt',
        extraCountKey: 'shopfloorReceiptPartial',
        label: messages.shopfloorReceipt.title,
        icon: 'factory',
        description: t.screens.shopfloorReceipt,
      },
      {
        to: '/physical-count',
        label: messages.physicalCount.title,
        icon: 'fact_check',
        description: t.screens.physicalCount,
      },
      {
        to: '/material-location',
        label: messages.materialLocation.title,
        icon: 'pin_drop',
        description: t.screens.materialLocation,
      },
      {
        to: '/stock-inquiry',
        label: messages.stockInquiry.title,
        icon: 'inventory_2',
        description: t.screens.stockInquiry,
        needsWarehouse: true,
      },
    ],
  },
  {
    id: 'shipping',
    label: t.areas.shipping.label,
    summary: t.areas.shipping.summary,
    icon: 'inventory_2',
    screens: [
      {
        to: '/product-picking',
        warehouseTypes: [PRODUCT_WAREHOUSE],
        countKey: 'shipmentPicking',
        label: messages.productPicking.title,
        icon: 'inventory',
        description: t.screens.productPicking,
      },
      {
        to: '/product-lot-split-confirm',
        warehouseTypes: [PRODUCT_WAREHOUSE],
        label: messages.productLotSplitConfirm.title,
        icon: 'call_split',
        description: t.screens.productLotSplitConfirm,
      },
    ],
  },
];

export const hiddenScreens: HomeScreen[] = [
  {
    to: '/temporary-putaway',
    label: messages.temporaryPutaway.title,
    icon: 'move_to_inbox',
    description: t.screens.temporaryPutaway,
    parent: '/putaway',
  },
  {
    to: '/inbound-variance',
    label: messages.inboundVariance.title,
    icon: 'report',
    description: t.screens.inboundVariance,
  },
  {
    to: '/recycle-entry',
    label: messages.recycleEntry.title,
    icon: 'recycling',
    description: t.screens.recycleEntry,
  },
  {
    to: '/repair-roundtrip',
    label: messages.repairRoundtrip.title,
    icon: 'build',
    description: t.screens.repairRoundtrip,
  },
  {
    to: '/equipment-inspection',
    label: messages.equipmentInspection.title,
    icon: 'checklist',
    description: t.screens.equipmentInspection,
  },
  {
    to: '/equipment-failure',
    label: messages.equipmentFailureReport.title,
    icon: 'warning',
    description: t.screens.equipmentFailure,
  },
];

export const homeScreens: HomeScreen[] = homeAreas.flatMap((area) => area.screens);

export const screenOf = (path: string): HomeScreen | undefined =>
  homeScreens.find((screen) => screen.to === path);

export const isWorkScreen = (path: string): boolean =>
  screenOf(path) !== undefined || hiddenScreens.some((screen) => screen.to === path);

export const parentScreenOf = (path: string): HomeScreen | undefined => {
  const parent = hiddenScreens.find((screen) => screen.to === path)?.parent;

  return parent === undefined ? undefined : screenOf(parent);
};

export const visibleScreens = (
  area: HomeArea,
  warehouse: { typeCode?: string } | null | undefined,
): HomeScreen[] => {
  const typeCode = warehouse?.typeCode;

  return area.screens.filter(
    (screen) =>
      (screen.needsWarehouse !== true || warehouse !== null) &&
      (typeCode === undefined ||
        screen.onlyAtWarehouseTypes === undefined ||
        screen.onlyAtWarehouseTypes.includes(typeCode)),
  );
};

export const belongsToWarehouse = (screen: HomeScreen, typeCode: string | undefined): boolean =>
  typeCode === undefined ||
  screen.warehouseTypes === undefined ||
  screen.warehouseTypes.includes(typeCode);

export const splitByWarehouse = (
  screens: readonly HomeScreen[],
  typeCode: string | undefined,
): { main: HomeScreen[]; other: HomeScreen[] } => {
  const main = screens.filter((screen) => belongsToWarehouse(screen, typeCode));
  const other = screens.filter((screen) => !belongsToWarehouse(screen, typeCode));

  return main.length === 0 ? { main: [...screens], other: [] } : { main, other };
};

export const isAreaForWarehouse = (
  area: HomeArea,
  warehouse: { typeCode?: string } | null | undefined,
): boolean =>
  visibleScreens(area, warehouse).some((screen) => belongsToWarehouse(screen, warehouse?.typeCode));

export const areaOf = (id: string | undefined): HomeArea | undefined =>
  homeAreas.find((area) => area.id === id);

export const areaOfScreen = (path: string): HomeArea | undefined =>
  homeAreas.find((area) => area.screens.some((screen) => screen.to === path));
