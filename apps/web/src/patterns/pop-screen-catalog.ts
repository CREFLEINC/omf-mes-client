import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

type TerminalWorkCountKey = keyof components['schemas']['TerminalWorkCounts'];

export interface PopScreen {
  path: string;
  code: string;
  name: string;
  acceptsWorkOrderId?: true;
  countKey?: TerminalWorkCountKey;
  group: PopScreenGroupKey;
  workFlow?: 'step' | 'tab' | 'during';
  needsEquipment?: true;
  pcOnly?: true;
}

export const POP_WORK_ENTRY_PATH = '/pop/work-start';

export type PopScreenGroupKey = 'warehouse' | 'production' | 'quality' | 'shipping';

export const POP_SCREEN_GROUPS: readonly { key: PopScreenGroupKey; name: string }[] = (
  ['warehouse', 'production', 'quality', 'shipping'] as const
).map((key) => ({
  key,
  get name(): string {
    return messages.popChrome.nav.groups[key];
  },
}));

export const POP_SCREENS: readonly PopScreen[] = [
  {
    path: '/pop/stock',
    code: 'P-06-02',
    group: 'warehouse',
    get name(): string {
      return messages.popStockInquiry.title;
    },
  },
  {
    path: '/pop/issue-requests',
    code: 'P-06-05',
    group: 'warehouse',
    get name(): string {
      return messages.popIssueRequests.title;
    },
    pcOnly: true,
  },
  {
    path: '/pop/material-lot-label',
    code: 'P-01-01',
    group: 'warehouse',
    get name(): string {
      return messages.popMaterialLotLabel.title;
    },
  },
  {
    path: '/pop/goods-issue-qr',
    code: 'P-01-02',
    group: 'warehouse',
    get name(): string {
      return messages.goodsIssueQr.title;
    },
  },
  {
    path: '/pop/material-return',
    code: 'P-01-03',
    group: 'warehouse',
    get name(): string {
      return messages.materialReturn.title;
    },
  },
  {
    path: '/pop/product-lot-split',
    code: 'P-04-08',
    group: 'warehouse',
    get name(): string {
      return messages.productLotSplit.title;
    },
  },
  {
    path: '/pop/location-label',
    code: 'P-06-01',
    group: 'warehouse',
    get name(): string {
      return messages.popChrome.nav.screens.locationLabel;
    },
  },
  {
    path: '/pop/direct-lot-label',
    code: 'P-06-03',
    group: 'warehouse',
    get name(): string {
      return messages.popDirectLotLabel.title;
    },
  },
  {
    path: '/pop/label-history',
    code: 'P-06-04',
    group: 'warehouse',
    get name(): string {
      return messages.popLabelHistory.title;
    },
  },
  {
    path: '/pop/work-start',
    code: 'P-02-01',
    group: 'production',
    get name(): string {
      return messages.workStart.title;
    },
    countKey: 'workStart',
  },
  {
    path: '/pop/material-input',
    code: 'P-02-03',
    group: 'production',
    get name(): string {
      return messages.materialInputScan.title;
    },
    acceptsWorkOrderId: true,
    workFlow: 'tab',
  },
  {
    path: '/pop/production-result',
    code: 'P-02-04',
    group: 'production',
    get name(): string {
      return messages.productionResult.title;
    },
    acceptsWorkOrderId: true,
    workFlow: 'step',
  },
  {
    path: '/pop/work-hold',
    code: 'P-02-10',
    group: 'production',
    get name(): string {
      return messages.workHoldRegister.title;
    },
    acceptsWorkOrderId: true,
    workFlow: 'during',
  },
  {
    path: '/pop/running-change',
    code: 'P-02-11',
    group: 'production',
    get name(): string {
      return messages.runningChange.title;
    },
    acceptsWorkOrderId: true,
    workFlow: 'during',
  },
  {
    path: '/pop/rework-results',
    code: 'P-04-03',
    group: 'production',
    get name(): string {
      return messages.reworkResultRegister.title;
    },
    countKey: 'reworkResult',
  },
  {
    path: '/pop/material-defect',
    code: 'P-02-14',
    group: 'production',
    get name(): string {
      return messages.materialDefect.title;
    },
  },
  {
    path: '/pop/field-return',
    code: 'P-02-16',
    group: 'production',
    get name(): string {
      return messages.fieldReturn.title;
    },
    acceptsWorkOrderId: true,
  },
  {
    path: '/pop/work-history',
    code: 'P-02-17',
    group: 'production',
    get name(): string {
      return messages.popWorkHistory.title;
    },
  },
  {
    path: '/pop/tool-usage',
    code: 'P-05-01',
    group: 'production',
    get name(): string {
      return messages.toolUsage.title;
    },
    acceptsWorkOrderId: true,
    workFlow: 'during',
  },
  {
    path: '/pop/downtime',
    code: 'P-05-02',
    group: 'production',
    get name(): string {
      return messages.popChrome.nav.screens.downtime;
    },
    acceptsWorkOrderId: true,
    needsEquipment: true,
  },
  {
    path: '/pop/tool-label',
    code: 'P-05-03',
    group: 'production',
    get name(): string {
      return messages.popToolLabel.title;
    },
  },
  {
    path: '/pop/shipment-complete',
    code: 'P-04-07',
    group: 'shipping',
    get name(): string {
      return messages.popShipmentComplete.title;
    },
    countKey: 'shipmentCompletion',
  },
  {
    path: '/pop/shipment-history',
    code: 'P-04-09',
    group: 'shipping',
    get name(): string {
      return messages.popShipmentHistory.title;
    },
  },
  {
    path: '/pop/oqc-inspection',
    code: 'P-04-06',
    group: 'quality',
    get name(): string {
      return messages.popChrome.nav.screens.oqcInspection;
    },
    countKey: 'oqcInspection',
  },
  {
    path: '/pop/inspection-history',
    code: 'P-04-10',
    group: 'quality',
    get name(): string {
      return messages.popInspectionHistory.title;
    },
  },
];

export const POP_ENTRY_SCREEN_PATH = '/pop/home';

export const POP_HOME_PATH = '/pop/home';

export const POP_SETTINGS_PATH = '/pop/settings';

export const POP_SETTINGS_TABS = ['printer', 'terminal'] as const;
export type PopSettingsTab = (typeof POP_SETTINGS_TABS)[number];

export const popSettingsTabOf = (search: string): PopSettingsTab => {
  const value = new URLSearchParams(search).get('tab');
  return POP_SETTINGS_TABS.find((tab) => tab === value) ?? 'printer';
};

export const popSettingsPath = (tab: PopSettingsTab): string =>
  tab === 'printer' ? POP_SETTINGS_PATH : `${POP_SETTINGS_PATH}?tab=${tab}`;
