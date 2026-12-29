import type { Messages } from '@omf-mes/i18n';
import { ko, vi } from '@omf-mes/i18n/locales';
import { describe, expect, it } from 'vitest';

import { NAV_ENTRIES, NAV_GROUPS } from './nav-tree';
import { LOCALE_CHOICE } from '../patterns/locale-select';
import type { LocalizedLabel } from '../patterns/localized-label';
import { SHELL_BRAND } from './shell-label';

const TRANSLATED = [
  'dashboard',
  'login',
  'session',
  'editability',
  'conflict',
  'httpError',
  'shellNav',
  'pendingCode',
  'stateLocked',
  'save',
  'approvalInbox',
  'notificationCenter',
  'alarmRecipientSettings',
  'zaloConnection',
  'dispatchHistory',
  'notice',
  'usersRoles',
  'approvalRoute',
  'terminalProcessMap',
  'passwordChange',
  'common',
  'productionOrder',
  'poChangeReview',
  'productionPlan',
  'workOrder',
  'workOrderRelease',
  'workOrderClose',
  'emergencyWorkOrder',
  'materialIssueRequest',
  'workOrderProgress',
  'lotTrace',
  'collectionChannel',
  'downtimeSummary',
  'equipmentFailure',
  'equipmentMaster',
  'gaugeCalibration',
  'gaugeMaster',
  'maintenanceOrder',
  'maintenanceResult',
  'shotConversion',
  'toolMaster',
  'toolPmOrder',
  'toolPmResult',
  'workCalendar',
  'disposalIssue',
  'documentProgress',
  'goodsReceipt',
  'inboundSchedule',
  'iqcInspection',
  'stockAdjust',
  'stockStatus',
  'stocktaking',
  'supplierReturn',
  'dispositionRequest',
  'expeditedShipment',
  'oqcInspection',
  'productDisposalRequest',
  'returnReceipt',
  'shipmentConfirm',
  'shipmentProcessing',
  'shipmentRequestCreate',
  'shipmentSchedule',
  'stockReinstatement',
  'dispositionDecision',
  'inspectionResultInsights',
  'lotStatusHistory',
  'lotStatusTransition',
  'suspiciousMaterialHold',
  'commonCode',
  'defectCauseCode',
  'inspectionStandard',
  'integrationSync',
  'itemExtendedAttrs',
  'masterChange',
  'routing',
  'warehouseLayout',
  'warehouseLocation',
  'downtimeRegister',
  'goodsIssueQr',
  'materialInputScan',
  'popLocationLabel',
  'inspectionDocuments',
  'inspectionHistory',
  'pqcInspectionRegister',
  'materialDefect',
  'popOqcInspection',
  'popShipmentComplete',
  'productLotSplit',
  'materialReturn',
  'popMaterialLotLabel',
  'pqcInspection',
  'productionResult',
  'reworkResultRegister',
  'runningChange',
  'toolUsage',
  'workHoldRegister',
  'workPrecheckGate',
  'workStart',
  'workerAssignment',
  'itemPicker',
  'screenPatterns',
  'erpWorkOrderFlow',
] as const satisfies readonly (keyof Messages)[];

const HANGUL = /[가-힣]/;

const leaves = (value: unknown, path: string, found: [string, string][]): void => {
  if (typeof value === 'string') {
    found.push([path, value]);
    return;
  }

  if (typeof value === 'function') {
    const args = Array.from(
      { length: (value as (...args: unknown[]) => unknown).length },
      () => '0',
    );

    try {
      const made = (value as (...args: unknown[]) => unknown)(...args);

      if (typeof made === 'string') {
        found.push([`${path}()`, made]);
      }
    } catch {}

    return;
  }

  if (value !== null && typeof value === 'object') {
    for (const [key, inner] of Object.entries(value)) {
      leaves(inner, path === '' ? key : `${path}.${key}`, found);
    }
  }
};

describe('베트남어 문구 — 관리웹', () => {
  it('대상 목록이 비어 있지 않다 — 아래 감지기가 무언가를 재고 있다', () => {
    expect(TRANSLATED.length).toBeGreaterThan(0);
  });

  it('목록에 적은 슬라이스가 실제로 옮겨져 있다', () => {
    const untouched = TRANSLATED.filter((name) => vi[name] === ko[name]);

    expect(untouched).toEqual([]);
  });

  it('화면에 나가는 값에 한국어가 남지 않는다', () => {
    const offenders: string[] = [];

    for (const name of TRANSLATED) {
      const found: [string, string][] = [];
      leaves(vi[name], name, found);

      for (const [path, text] of found) {
        if (HANGUL.test(text)) {
          offenders.push(`${path} — ${text}`);
        }
      }
    }

    expect(offenders).toEqual([]);
  });
});

describe('베트남어 이름 — 셸이 제 손으로 드는 것', () => {
  const hubs: LocalizedLabel[] = NAV_GROUPS.flatMap((group) => group.items).filter(
    (item) => item.tabs !== undefined,
  );
  const named: LocalizedLabel[] = [
    ...NAV_ENTRIES,
    ...hubs,
    ...NAV_GROUPS,
    SHELL_BRAND,
    LOCALE_CHOICE,
  ];

  it(`잴 이름이 있다 — 화면 ${NAV_ENTRIES.length} · 탭 묶음 ${hubs.length} · 섹션 ${NAV_GROUPS.length} · 제품 이름 · 언어칸`, () => {
    expect(hubs.length).toBeGreaterThan(0);
    expect(named).toHaveLength(NAV_ENTRIES.length + hubs.length + NAV_GROUPS.length + 2);
  });

  it('모든 이름에 베트남어가 있다', () => {
    expect(
      named.filter((entry) => entry.labelVi.trim() === '').map((entry) => entry.label),
    ).toEqual([]);
  });

  it('베트남어 이름에 한국어가 남지 않는다', () => {
    expect(
      named.filter((entry) => HANGUL.test(entry.labelVi)).map((entry) => entry.labelVi),
    ).toEqual([]);
  });

  const SAME_IN_BOTH_LANGUAGES = new Set(['BOM', 'ERP W/O', 'P/O']);

  it('베트남어 이름이 한국어 이름을 베끼지 않았다', () => {
    expect(
      named
        .filter((entry) => entry.labelVi === entry.label)
        .filter((entry) => !SAME_IN_BOTH_LANGUAGES.has(entry.label))
        .map((entry) => entry.label),
    ).toEqual([]);
  });
});
