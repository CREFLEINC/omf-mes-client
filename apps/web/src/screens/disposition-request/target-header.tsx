import { messages } from '@omf-mes/i18n';

import type { DetailHeadCell } from '../../patterns/detail-head';
import { lookupDisplayLabel } from '../../patterns/lookup-display';
import { OneLine } from '../../patterns/po-board';
import { splitCodeName } from '../../patterns/split-code-name';
import { sourceCodeLabel } from './codes';
import type { CodeOptionSource, RequestLookup } from './lookups';
import { formatDateTime, type Nonconformance, type TargetRow } from './types';

const t = messages.dispositionRequest;
const dash = t.values.notAvailable;

/**
 * 대상 머리 표의 칸 — LOT No. / 품목코드 · 수량 / 품목명 / 원천 · 입고일 / 입고번호 · 거래처 / 창고(두 짝 폭에서의 줄).
 *
 * 원천은 **읽기 표시**다 — 화면이 고르지 않고 서버가 입고 경로로 정한다(스펙 §5-1-1). 반품은 입고 전표(입고번호 · 거래처)가
 * 근거라 그 칸이 서고, OQC 불합격은 전표가 없어 그 칸을 두지 않는다. 굵게는 품목코드만 — LOT 번호는 굵게 하지 않는다.
 */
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

/**
 * 부적합 머리 표의 칸 — 부적합 번호 · 심각도 · 등록 일시 / 담당 부서 / 내용. 심각도는 코드값 이름으로 적는다 —
 * 이름을 못 찾으면 코드를 그대로 보인다(지어내지 않는다).
 */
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
