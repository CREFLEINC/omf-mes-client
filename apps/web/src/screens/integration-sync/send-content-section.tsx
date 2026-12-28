import type { DaySource, MoveReceipt, SendContent, SendContentLine } from '@omf-mes/api-client';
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
import { formatDateTime } from './message-status';
import { useDaySources, useMoveReceipts, useSendContent } from './send-content-queries';
import './layout.css';

const t = messages.integrationSync.sendContent;
const EMPTY = messages.integrationSync.values.empty;

const orEmpty = (value: string | null): string => (value === null || value === '' ? EMPTY : value);

const receivingText = (lines: readonly SendContentLine[]): string =>
  orEmpty(
    warehousesText([
      ...new Set(
        lines.flatMap((line) =>
          line.toStorageLocationCode == null ? [] : [line.toStorageLocationCode],
        ),
      ),
    ]),
  );

const quantityOrEmpty = (value: number | null): string =>
  value === null ? EMPTY : quantityText(value);

const bodyCells = (
  content: SendContent,
  kind: SendContentKind,
  warehouses: string,
): DetailHeadCell[] => {
  if (kind === 'move')
    return [
      {
        key: 'movementType',
        label: t.fields.movementType,
        value: orEmpty(content.movementTypeCode),
      },
      { key: 'fromWarehouse', label: t.fields.fromWarehouse, value: warehouses },
      { key: 'toWarehouse', label: t.fields.toWarehouse, value: receivingText(content.lines) },
      {
        key: 'lineCount',
        label: t.fields.itemCount,
        value: content.lineCount === 0 ? EMPTY : t.lineCount(content.lineCount),
      },
      { key: 'reportDate', label: t.fields.moveDate, value: orEmpty(content.reportDate) },
    ];
  return kind === 'receipt'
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
};

const cellsOf = (content: SendContent, kind: SendContentKind): DetailHeadCell[] => {
  const state: DetailHeadCell = { key: 'state', label: t.state, value: sendStateText(content) };
  const head: DetailHeadCell[] =
    kind === 'move'
      ? [state]
      : [
          state,
          { key: 'erpOrderNo', label: t.fields.erpOrderNo, value: orEmpty(content.erpOrderNo) },
        ];
  const warehouses = orEmpty(warehousesText(content.storageLocationCodes));
  const body: DetailHeadCell[] = bodyCells(content, kind, warehouses);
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
    align: 'center',
    render: (line) => quantityText(line.qty),
  },
  {
    key: 'uomCode',
    header: t.lines.uom,
    width: '56px',
    align: 'center',
    render: (line) => orEmpty(line.uomCode),
  },
  { key: 'storageLocationCode', header: t.lines.warehouse, width: '88px' },
];

const MOVE_LINE_COLUMNS: Column<SendContentLine>[] = LINE_COLUMNS.filter(
  (column) => column.key !== 'storageLocationCode',
);

const RECEIPT_COLUMNS: Column<MoveReceipt>[] = [
  {
    key: 'receivedAt',
    header: t.receipts.receivedAt,
    width: '140px',
    align: 'center',
    render: (row) => orEmpty(formatDateTime(row.receivedAt)),
  },
  {
    key: 'type',
    header: t.receipts.type,
    width: '104px',
    align: 'center',
    render: (row) =>
      row.isCancellation
        ? t.receipts.cancelled(t.receipts.types[row.documentTypeCode])
        : t.receipts.types[row.documentTypeCode],
  },
  { key: 'sourceDocumentNo', header: t.receipts.sourceDocumentNo, width: '120px', align: 'center' },
  {
    key: 'itemName',
    header: t.lines.itemName,
    render: (row) => {
      const name = orEmpty(row.itemName);
      return (
        <CutHint className="cut-hint-text" text={name}>
          {name}
        </CutHint>
      );
    },
  },
  {
    key: 'qty',
    header: t.lines.qty,
    width: '88px',
    align: 'center',
    render: (row) => quantityText(row.qty),
  },
  {
    key: 'uomCode',
    header: t.lines.uom,
    width: '56px',
    align: 'center',
    render: (row) => orEmpty(row.uomCode),
  },
];

const MoveReceipts = ({ integrationMessageId }: { integrationMessageId: number }) => {
  const receipts = useMoveReceipts(integrationMessageId, true);
  const page = useClientPage(receipts.data?.items ?? []);

  return (
    <>
      <h3 className="pane-title send-content-lines-title">{t.receipts.title}</h3>
      {receipts.isError ? (
        <LoadErrorBanner error={receipts.error} onRetry={() => void receipts.refetch()} />
      ) : receipts.data === undefined ? (
        <div role="status" aria-label={t.receipts.loading}>
          <SkeletonText lines={2} />
        </div>
      ) : (
        <>
          <ListTable
            label={t.receipts.title}
            storageKey="omf-mes:integration-sync:move-receipts:columns:v1"
            minWidth="34rem"
            columns={RECEIPT_COLUMNS}
            rows={page.rows}
            getRowId={(row) =>
              `${row.documentTypeCode}:${String(row.documentId)}:${row.itemCode}:${String(row.isCancellation)}`
            }
            empty={<EmptyState size="sm" live title={t.receipts.empty} />}
          />
          <PageNav {...page.nav} buttonSize="md" />
        </>
      )}
    </>
  );
};

const DAY_SOURCE_COLUMNS: Column<DaySource>[] = [
  {
    key: 'occurredAt',
    header: messages.integrationSync.table.createdAt,
    width: '140px',
    align: 'center',
    render: (row) => orEmpty(formatDateTime(row.occurredAt)),
  },
  {
    key: 'documentNo',
    header: messages.integrationSync.table.messageKey,
    width: '148px',
    align: 'center',
    render: (row) => {
      const documentNo = orEmpty(row.documentNo);
      return (
        <CutHint className="cut-hint-text" text={documentNo}>
          {documentNo}
        </CutHint>
      );
    },
  },
  { key: 'itemCode', header: t.lines.itemCode, width: '136px' },
  {
    key: 'itemName',
    header: t.lines.itemName,
    render: (row) => {
      const name = orEmpty(row.itemName);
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
    align: 'center',
    render: (row) => quantityText(row.qty),
  },
  {
    key: 'uomCode',
    header: t.lines.uom,
    width: '56px',
    align: 'center',
    render: (row) => orEmpty(row.uomCode),
  },
  {
    key: 'kind',
    header: t.daySources.kind,
    width: '64px',
    align: 'center',
    render: (row) => (row.isCancellation ? t.daySources.cancelled : EMPTY),
  },
];

const DaySources = ({ integrationMessageId }: { integrationMessageId: number }) => {
  const sources = useDaySources(integrationMessageId);
  const page = useClientPage(sources.data?.items ?? []);

  return (
    <>
      <h3 className="pane-title send-content-lines-title">{t.daySources.title}</h3>
      {sources.isError ? (
        <LoadErrorBanner error={sources.error} onRetry={() => void sources.refetch()} />
      ) : sources.data === undefined ? (
        <div role="status" aria-label={t.daySources.loading}>
          <SkeletonText lines={2} />
        </div>
      ) : (
        <>
          <ListTable
            label={t.daySources.title}
            storageKey="omf-mes:integration-sync:day-sources:columns:v1"
            minWidth="44rem"
            columns={DAY_SOURCE_COLUMNS}
            rows={page.rows}
            getRowId={(row) =>
              `${String(row.sourceMessageId)}:${row.itemCode}:${String(row.isCancellation)}`
            }
            empty={<EmptyState size="sm" live title={t.daySources.empty} />}
          />
          <PageNav {...page.nav} buttonSize="md" />
        </>
      )}
    </>
  );
};

const Lines = ({
  lines,
  columns = LINE_COLUMNS,
}: {
  lines: readonly SendContentLine[];
  columns?: Column<SendContentLine>[];
}) => {
  const page = useClientPage(lines);

  return (
    <>
      <h3 className="pane-title send-content-lines-title">{t.lines.title}</h3>
      <ListTable
        label={t.lines.title}
        storageKey="omf-mes:integration-sync:send-content-lines:columns:v1"
        minWidth="28rem"
        columns={columns}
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
  dayBundle?: boolean;
  revealWhenLoaded?: boolean;
}

export const SendContentSection = ({
  integrationMessageId,
  kind,
  dayBundle = false,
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
          {kind === 'move' && (
            <>
              <Lines lines={content.data.lines} columns={MOVE_LINE_COLUMNS} />
              {!dayBundle && <MoveReceipts integrationMessageId={integrationMessageId} />}
            </>
          )}
        </>
      )}
      {dayBundle && <DaySources integrationMessageId={integrationMessageId} />}
    </section>
  );
};
