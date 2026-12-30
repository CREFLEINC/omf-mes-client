import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import {
  MATERIAL_WAREHOUSE,
  PRODUCTION_WAREHOUSE,
  PRODUCT_WAREHOUSE,
  receivesTransfersWithIssues,
} from '../patterns/warehouse-types';

type TerminalWorkCountKey = keyof components['schemas']['TerminalWorkCounts'];

const t = messages.shellHome;

const SHOPFLOOR_RECEIPT = '/shopfloor-receipt';
const ARRIVALS: TerminalWorkCountKey = 'stockTransferArrival';

export interface HomeScreen {
  to: string;
  label: string;
  icon: string;
  description: string;
  countKeys?: readonly TerminalWorkCountKey[];
  parent?: string;
  onlyAtWarehouseTypes?: readonly string[];
  warehouseTypes?: readonly string[];
  needsWarehouse?: boolean;
}

export const INBOUND_RECEIPT = '/inbound-receipt';

export const homeScreens: HomeScreen[] = [
  {
    to: INBOUND_RECEIPT,
    warehouseTypes: [MATERIAL_WAREHOUSE],
    label: messages.inboundReceipt.title,
    icon: 'local_shipping',
    description: t.screens.inboundReceipt,
  },
  {
    to: '/product-receipt',
    warehouseTypes: [PRODUCT_WAREHOUSE],
    label: messages.productReceipt.title,
    icon: 'warehouse',
    description: t.screens.productReceipt,
  },
  {
    to: SHOPFLOOR_RECEIPT,
    warehouseTypes: [PRODUCTION_WAREHOUSE],
    countKeys: ['shopfloorReceipt', 'shopfloorReceiptPartial'],
    label: messages.shopfloorReceipt.title,
    icon: 'factory',
    description: t.screens.shopfloorReceipt,
  },
  {
    to: '/putaway',
    warehouseTypes: [MATERIAL_WAREHOUSE, PRODUCTION_WAREHOUSE],
    countKeys: ['putaway'],
    label: messages.putaway.title,
    icon: 'shelves',
    description: t.screens.putaway,
  },
  {
    to: '/production-issue',
    countKeys: ['productionIssue'],
    onlyAtWarehouseTypes: [PRODUCTION_WAREHOUSE],
    label: messages.productionIssue.title,
    icon: 'conveyor_belt',
    description: messages.productionIssue.menuDescription,
  },
  {
    to: '/material-input',
    onlyAtWarehouseTypes: [PRODUCTION_WAREHOUSE],
    label: messages.materialInput.title,
    icon: 'input',
    description: messages.materialInput.menuDescription,
  },
  {
    to: '/material-picking',
    warehouseTypes: [MATERIAL_WAREHOUSE],
    countKeys: ['materialPicking'],
    label: messages.materialPicking.title,
    icon: 'shopping_cart',
    description: t.screens.materialPicking,
  },
  {
    to: '/material-issue',
    warehouseTypes: [MATERIAL_WAREHOUSE],
    label: messages.materialPicking.issueScreen.title,
    icon: 'outbox',
    description: messages.materialPicking.issueScreen.menuDescription,
  },
  {
    to: '/material-return',
    warehouseTypes: [PRODUCTION_WAREHOUSE],
    countKeys: ['materialReturn'],
    label: messages.materialReturn.pda.title,
    icon: 'assignment_return',
    description: messages.materialReturn.pda.menuDescription,
  },
  {
    to: '/product-picking',
    warehouseTypes: [PRODUCT_WAREHOUSE],
    countKeys: ['shipmentPicking'],
    label: messages.productPicking.title,
    icon: 'inventory',
    description: t.screens.productPicking,
  },
  {
    to: '/stock-transfer',
    countKeys: [ARRIVALS],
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
    to: '/stock-inquiry',
    label: messages.stockInquiry.title,
    icon: 'inventory_2',
    description: t.screens.stockInquiry,
  },
  {
    to: '/physical-count',
    label: messages.physicalCount.title,
    icon: 'fact_check',
    description: t.screens.physicalCount,
  },
];

export const hiddenScreens: HomeScreen[] = [
  {
    to: '/product-lot-split-confirm',
    label: messages.productLotSplitConfirm.title,
    icon: 'call_split',
    description: t.screens.productLotSplitConfirm,
    parent: '/product-picking',
  },
  {
    to: '/putaway-history',
    label: messages.putawayHistory.title,
    icon: 'history',
    description: t.screens.putawayHistory,
    parent: '/putaway',
  },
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

export const screenOf = (path: string): HomeScreen | undefined =>
  homeScreens.find((screen) => screen.to === path);

export const isWorkScreen = (path: string): boolean =>
  screenOf(path) !== undefined || hiddenScreens.some((screen) => screen.to === path);

export const parentScreenOf = (path: string): HomeScreen | undefined => {
  const parent = hiddenScreens.find((screen) => screen.to === path)?.parent;

  return parent === undefined ? undefined : screenOf(parent);
};

export const countKeysAt = (
  screen: HomeScreen,
  warehouseTypeCode: string | undefined,
): readonly TerminalWorkCountKey[] => {
  const keys = screen.countKeys ?? [];

  if (!receivesTransfersWithIssues(warehouseTypeCode)) return keys;

  return screen.to === SHOPFLOOR_RECEIPT
    ? [...keys, ARRIVALS]
    : keys.filter((key) => key !== ARRIVALS);
};

const dedicatedTypes = new Set(homeScreens.flatMap((screen) => screen.warehouseTypes ?? []));

const isForType = (screen: HomeScreen, typeCode: string | undefined): boolean => {
  if (typeCode === undefined) return true;
  if (screen.onlyAtWarehouseTypes !== undefined) {
    return screen.onlyAtWarehouseTypes.includes(typeCode);
  }

  return (
    screen.warehouseTypes === undefined ||
    !dedicatedTypes.has(typeCode) ||
    screen.warehouseTypes.includes(typeCode)
  );
};

export const visibleScreens = (warehouse: { typeCode?: string } | null | undefined): HomeScreen[] =>
  homeScreens.filter(
    (screen) =>
      (screen.needsWarehouse !== true || warehouse !== null) &&
      isForType(screen, warehouse?.typeCode),
  );
