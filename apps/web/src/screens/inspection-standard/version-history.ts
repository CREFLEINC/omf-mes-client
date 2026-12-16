import { messages } from '@omf-mes/i18n';

import type { CompareLabels } from './version-compare';

const t = messages.inspectionStandard;
const usage = messages.common.usage;

export interface VersionAuditEvent {
  auditEventId: number;
  occurredAt: string;
  eventTypeCode: string;
  beforeValue: Record<string, unknown> | null;
  afterValue: Record<string, unknown> | null;
  performedBy: number | null;
}

export interface HistoryChange {
  label: string;
  before?: string;
  after?: string;
  note?: 'added' | 'removed';
  usage?: true;
}

export interface HistoryRow {
  id: number;
  occurredAt: string;
  performedBy: number | null;
  action: string;
  changes: HistoryChange[];
}

type Fields = Record<string, unknown>;

const EMPTY = t.values.empty;

const usageText = (value: unknown): string =>
  typeof value === 'boolean' ? (value ? usage.active : usage.inactive) : raw(value);

const raw = (value: unknown): string => {
  if (value === null || value === undefined || value === '') return EMPTY;
  if (typeof value === 'boolean') return value ? t.compare.yes : t.compare.no;
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
};

const versionFields = (
  labels: CompareLabels,
): Record<string, { label: string; format: (value: unknown) => string }> => {
  const code = (find: (value: string) => string) => (value: unknown) =>
    value === null || value === undefined || value === '' ? EMPTY : find(String(value));
  return {
    effectiveFrom: { label: t.fields.effectiveFrom, format: raw },
    effectiveTo: { label: t.fields.effectiveTo, format: raw },
    samplingMethodCode: { label: t.fields.samplingMethod, format: code(labels.samplingMethod) },
    samplingRatio: { label: t.fields.samplingRatio, format: raw },
    samplingQty: { label: t.fields.samplingQty, format: raw },
    aqlValue: { label: t.fields.aqlValue, format: raw },
    aqlInspectionLevelCode: {
      label: t.fields.aqlInspectionLevel,
      format: code((value) => t.values.aqlLevels[value] ?? value),
    },
    acceptanceNumber: { label: t.fields.acceptanceNumber, format: raw },
    rejectionNumber: { label: t.fields.rejectionNumber, format: raw },
    inspectionFrequencyCode: {
      label: t.fields.inspectionFrequency,
      format: code(labels.inspectionFrequency),
    },
    frequencyIntervalValue: { label: t.fields.frequencyIntervalValue, format: raw },
    frequencyIntervalUomCode: {
      label: t.fields.frequencyIntervalUom,
      format: code(labels.frequencyIntervalUom),
    },
    guideText: { label: t.fields.guideText, format: raw },
    guideTextKo: { label: t.fields.guideText, format: raw },
    guideTextVi: { label: t.fields.guideText, format: raw },
    planVersion: { label: t.fields.planVersion, format: raw },
    statusCode: { label: t.fields.status, format: raw },
  };
};

const itemFields = (
  labels: CompareLabels,
): Record<string, { label: string; format: (value: unknown) => string; usage?: true }> => {
  const code = (find: (value: string) => string) => (value: unknown) =>
    value === null || value === undefined || value === '' ? EMPTY : find(String(value));
  return {
    inspectionItemName: { label: t.fields.inspectionItemName, format: raw },
    dataTypeCode: { label: t.fields.dataType, format: code(labels.dataType) },
    uomId: { label: t.fields.uom, format: code(labels.uom) },
    targetValue: { label: t.fields.targetValue, format: raw },
    lowerLimit: { label: t.fields.lowerLimit, format: raw },
    upperLimit: { label: t.fields.upperLimit, format: raw },
    measurementCount: { label: t.fields.measurementCount, format: raw },
    inspectionMethodCode: {
      label: t.fields.inspectionMethod,
      format: code(labels.inspectionMethod),
    },
    defaultInspectionEquipmentId: {
      label: t.fields.defaultInspectionEquipment,
      format: code(labels.equipment),
    },
    requiredFlag: { label: t.dialog.requiredFlagLabel, format: raw },
    automaticJudgment: { label: t.dialog.automaticJudgmentLabel, format: usageText, usage: true },
    sequenceNo: { label: t.fields.sequence, format: raw },
  };
};

const actionOf = (event: VersionAuditEvent): string => {
  const before = event.beforeValue ?? {};
  const after = event.afterValue ?? {};
  if (event.eventTypeCode === 'DELETE') return t.history.discarded;
  if (event.eventTypeCode === 'CREATE') {
    return Object.keys(after).length <= 2 && 'planVersion' in after
      ? t.history.revised
      : t.history.created;
  }
  if ('items' in before || 'items' in after) return t.history.itemsSaved;
  if (after.statusCode === 'CONFIRMED' && before.statusCode === 'OBSOLETE')
    return t.history.reactivated;
  if (after.statusCode === 'CONFIRMED') return t.history.confirmed;
  if (after.statusCode === 'OBSOLETE') return t.history.obsoleted;
  if (Object.keys(after).length > 0 || Object.keys(before).length > 0)
    return t.history.settingsSaved;
  return t.history.updated;
};

const itemLines = (before: Fields, after: Fields, labels: CompareLabels): HistoryChange[] => {
  const fields = itemFields(labels);
  const asList = (value: unknown): Fields[] =>
    Array.isArray(value)
      ? value.filter((item): item is Fields => typeof item === 'object' && item !== null)
      : [];
  const beforeItems = asList(before.items);
  const afterItems = asList(after.items);
  const codeOf = (item: Fields): string => raw(item.inspectionItemCode);
  const beforeByCode = new Map(beforeItems.map((item) => [codeOf(item), item]));
  const afterCodes = new Set(afterItems.map(codeOf));
  const lines: HistoryChange[] = [];

  for (const item of afterItems) {
    const old = beforeByCode.get(codeOf(item));
    if (old === undefined) {
      lines.push({ label: codeOf(item), note: 'added' });
      continue;
    }
    for (const key of Object.keys(item)) {
      if (key === 'inspectionItemCode') continue;
      const field = fields[key];
      const format = field?.format ?? raw;
      lines.push({
        label: t.history.itemField(codeOf(item), field?.label ?? key),
        before: format(old[key]),
        after: format(item[key]),
        ...(field?.usage === true ? { usage: true as const } : {}),
      });
    }
  }
  for (const item of beforeItems) {
    if (!afterCodes.has(codeOf(item))) lines.push({ label: codeOf(item), note: 'removed' });
  }
  return lines;
};

export const equipmentIdsOf = (events: readonly VersionAuditEvent[]): number[] =>
  events.flatMap((event) =>
    [event.beforeValue?.items, event.afterValue?.items].flatMap((items) =>
      Array.isArray(items)
        ? items.flatMap((item: unknown) =>
            typeof item === 'object' &&
            item !== null &&
            'defaultInspectionEquipmentId' in item &&
            typeof item.defaultInspectionEquipmentId === 'number'
              ? [item.defaultInspectionEquipmentId]
              : [],
          )
        : [],
    ),
  );

export const toHistoryRow = (event: VersionAuditEvent, labels: CompareLabels): HistoryRow => {
  const before = event.beforeValue ?? {};
  const after = event.afterValue ?? {};
  const fields = versionFields(labels);

  let changes: HistoryChange[];
  if ('items' in before || 'items' in after) {
    changes = itemLines(before, after, labels);
  } else if (event.eventTypeCode === 'CREATE' || event.eventTypeCode === 'DELETE') {
    changes = [];
  } else {
    const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
      (key) => key !== 'statusCode',
    );
    changes = keys.map((key) => {
      const field = fields[key];
      const format = field?.format ?? raw;
      return {
        label: field?.label ?? key,
        before: format(before[key]),
        after: format(after[key]),
      };
    });
  }

  return {
    id: event.auditEventId,
    occurredAt: event.occurredAt,
    performedBy: event.performedBy,
    action: actionOf(event),
    changes,
  };
};
