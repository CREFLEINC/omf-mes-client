import { messages } from '@omf-mes/i18n';

import type { DetailHeadCell } from '../../patterns/detail-head';
import { itemSpecCell } from '../../patterns/item-spec';
import { lookupDisplayLabel } from '../../patterns/lookup-display';
import { OneLine } from '../../patterns/po-board';
import { splitCodeName } from '../../patterns/split-code-name';
import { sourceCodeLabel } from './codes';
import type { CodeOptionSource, RequestLookup } from './lookups';
import { formatDateTime, type Nonconformance, type TargetRow } from './types';

const t = messages.dispositionRequest;
const dash = t.values.notAvailable;

export const targetCells = (row: TargetRow, uoms: RequestLookup): DetailHeadCell[] => {
  const item = splitCodeName(row.itemText, dash);
  const cells: DetailHeadCell[] = [
    { key: 'lotNo', label: t.fields.lotNo, value: <OneLine text={row.lotNo} />, size: 'wide' },
    { key: 'itemCode', label: t.fields.itemCode, value: item.code, code: true },
    {
      key: 'qty',
      label: t.fields.qty,
      value: `${row.qtyText} ${lookupDisplayLabel(uoms, row.uomId)}`.trim(),
    },
    {
      key: 'itemName',
      label: t.fields.itemName,
      value: <OneLine text={item.name} />,
      size: 'wide',
    },
    itemSpecCell({ itemId: row.itemId }),
    { key: 'source', label: t.fields.sourceCode, value: sourceCodeLabel(row.sourceCode) },
  ];

  if (row.sourceCode === 'RETURN') {
    cells.push(
      { key: 'receivedAt', label: t.fields.receivedAt, value: row.receivedAtText ?? dash },
      { key: 'receiptNo', label: t.fields.receiptNo, value: row.receiptNo ?? dash },
      {
        key: 'partner',
        label: t.fields.partner,
        value: <OneLine text={row.partnerName ?? dash} />,
      },
      {
        key: 'warehouse',
        label: t.fields.warehouse,
        value: <OneLine text={row.warehouseName ?? dash} />,
        size: 'wide',
      },
    );
  } else {
    cells.push(
      {
        key: 'receivedAt',
        label: t.fields.receivedAt,
        value: row.receivedAtText ?? dash,
        size: 'wide',
      },
      {
        key: 'warehouse',
        label: t.fields.warehouse,
        value: <OneLine text={row.warehouseName ?? dash} />,
        size: 'row',
      },
    );
  }

  return cells;
};

const optionLabel = (source: CodeOptionSource, value: string): string | null =>
  source.options.find((option) => option.value === value)?.label ?? null;

export const nonconformanceCells = (
  detail: Nonconformance,
  severity: CodeOptionSource,
  departments: CodeOptionSource,
): DetailHeadCell[] => [
  { key: 'no', label: t.fields.nonconformanceNo, value: detail.nonconformanceNo },
  {
    key: 'severity',
    label: t.fields.severity,
    value: optionLabel(severity, detail.severityCode) ?? detail.severityCode,
  },
  { key: 'openedAt', label: t.fields.openedAt, value: formatDateTime(detail.openedAt) },
  {
    key: 'department',
    label: t.fields.department,
    value:
      detail.responsibleDepartmentId === null || detail.responsibleDepartmentId === undefined
        ? dash
        : (optionLabel(departments, String(detail.responsibleDepartmentId)) ?? dash),
    size: 'row',
  },
  {
    key: 'description',
    label: t.fields.description,
    value: detail.description,
    size: 'row',
    valueClassName: 'disposition-request-description',
  },
];
