import type { SendContent, SendContentLine } from '@omf-mes/api-client';
import { EmptyState, SkeletonText, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useRef } from 'react';

import { useClientPage } from '../../patterns/client-page';
import { CutHint } from '../../patterns/cut-hint';
import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { itemSpecCell, itemSpecColumn } from '../../patterns/item-spec';
import { ListTable } from '../../patterns/list-table';
import { LoadErrorBanner } from '../../patterns/load-error-banner';
import { PageNav } from '../../patterns/page-nav';
import { quantityText, sendStateText, warehousesText, type SendContentKind } from './send-content';
import { useSendContent } from './send-content-queries';
import './layout.css';

const t = messages.integrationSync.sendContent;
const EMPTY = messages.integrationSync.values.empty;

const orEmpty = (value: string | null): string => (value === null || value === '' ? EMPTY : value);

const quantityOrEmpty = (value: number | null): string =>
  value === null ? EMPTY : quantityText(value);

const cellsOf = (content: SendContent, kind: SendContentKind): DetailHeadCell[] => {
  const head: DetailHeadCell[] = [
    { key: 'state', label: t.state, value: sendStateText(content) },
    { key: 'erpOrderNo', label: t.fields.erpOrderNo, value: orEmpty(content.erpOrderNo) },
  ];
  const warehouses = orEmpty(warehousesText(content.storageLocationCodes));
  const body: DetailHeadCell[] =
    kind === 'receipt'
      ? [
          { key: 'itemCode', label: t.fields.itemCode, value: orEmpty(content.itemCode) },
          { key: 'itemName', label: t.fields.itemName, value: orEmpty(content.itemName) },
          itemSpecCell({ itemCode: content.itemCode }),
          { key: 'goodQty', label: t.fields.goodQty, value: quantityOrEmpty(content.goodQty) },
          {
            key: 'defectQty',
            label: t.fields.defectQty,
            value: quantityOrEmpty(content.defectQty),
          },
          { key: 'warehouse', label: t.fields.receiptWarehouse, value: warehouses },
          { key: 'reportDate', label: t.fields.reportDate, value: orEmpty(content.reportDate) },
        ]
      : [
          {
            key: 'movementType',
            label: t.fields.movementType,
            value: orEmpty(content.movementTypeCode),
          },
          { key: 'warehouse', label: t.fields.issueWarehouse, value: warehouses },
          {
            key: 'lineCount',
            label: t.fields.lineCount,
            value: content.lineCount === 0 ? EMPTY : t.lineCount(content.lineCount),
          },
          { key: 'reportDate', label: t.fields.issueDate, value: orEmpty(content.reportDate) },
        ];
  const reason: DetailHeadCell[] =
    content.blockedReason === null || content.blockedReason === ''
      ? []
      : [
          {
            key: 'blockedReason',
            label: t.fields.blockedReason,
            value: content.blockedReason,
            size: 'row',
          },
        ];
  const hasContent = content.stateCode === 'SENT' || content.stateCode === 'READY';
  const shown = hasContent
    ? [...head, ...body]
    : [...head, ...body].filter((cell) => cell.key === 'state' || cell.value !== EMPTY);
  return [...shown, ...reason];
};

const LINE_COLUMNS: Column<SendContentLine>[] = [
  { key: 'itemCode', header: t.lines.itemCode, width: '136px' },
  {
    key: 'itemName',
    header: t.lines.itemName,
    render: (line) => {
      const name = orEmpty(line.itemName);
      return (
        <CutHint className="cut-hint-text" text={name}>
          {name}
        </CutHint>
      );
    },
  },
  itemSpecColumn((row) => ({ itemCode: row.itemCode })),
  {
    key: 'qty',
    header: t.lines.qty,
    width: '88px',
    align: 'end',
    render: (line) => quantityText(line.qty),
  },
  {
    key: 'uomCode',
    header: t.lines.uom,
    width: '56px',
    align: 'center',
    render: (line) => orEmpty(line.uomCode),
  },
  { key: 'storageLocationCode', header: t.lines.warehouse, width: '88px', align: 'center' },
];

const Lines = ({ lines }: { lines: readonly SendContentLine[] }) => {
  const page = useClientPage(lines);

  return (
    <>
      <h3 className="pane-title send-content-lines-title">{t.lines.title}</h3>
      <ListTable
        label={t.lines.title}
        storageKey="omf-mes:integration-sync:send-content-lines:columns:v1"
        minWidth="28rem"
        columns={LINE_COLUMNS}
        rows={page.rows}
        getRowId={(line) => `${line.itemCode}:${line.storageLocationCode}`}
        empty={<EmptyState size="sm" live title={t.lines.empty} />}
      />
      <PageNav {...page.nav} buttonSize="md" />
    </>
  );
};

export interface SendContentSectionProps {
  integrationMessageId: number;
  kind: SendContentKind;
  revealWhenLoaded?: boolean;
}

export const SendContentSection = ({
  integrationMessageId,
  kind,
  revealWhenLoaded = false,
}: SendContentSectionProps) => {
  const content = useSendContent(integrationMessageId);
  const sectionRef = useRef<HTMLElement>(null);
  const loaded = content.data !== undefined;

  useEffect(() => {
    if (revealWhenLoaded && loaded) sectionRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [revealWhenLoaded, loaded]);

  return (
    <section className="send-content" aria-label={t.title} ref={sectionRef}>
      <h3 className="pane-title send-content-title">{t.title}</h3>
      {content.isError ? (
        <LoadErrorBanner error={content.error} onRetry={() => void content.refetch()} />
      ) : content.data === undefined ? (
        <div role="status" aria-label={t.loading}>
          <SkeletonText lines={3} />
        </div>
      ) : (
        <>
          <DetailHead
            label={t.title}
            className="erp-detail-grid"
            cells={cellsOf(content.data, kind)}
          />
          {kind === 'issue' && content.data.lines.length > 0 && (
            <Lines lines={content.data.lines} />
          )}
        </>
      )}
    </section>
  );
};
