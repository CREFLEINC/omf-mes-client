import { Chip, SkeletonText, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { Link } from 'react-router';

import { CutHint } from '../../patterns/cut-hint';
import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { itemSpecCell } from '../../patterns/item-spec';
import { ListTable } from '../../patterns/list-table';
import { LoadErrorAlert } from '../../patterns/load-error-banner';
import { formatBaseQty } from '../../patterns/package-qty';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { useUomLookup } from '../iqc-inspection/uom-lookup';
import { DispositionLink, DocumentLink } from './document-link';
import type { IncomingRejection, IncomingRejectionEvent } from './filters';
import { STAGE_TONE, dispositionsText, eventText } from './labels';
import { useIncomingRejection } from './queries';

const t = messages.incomingRejection;
const EMPTY = messages.common.reference.empty;

const headCells = (row: IncomingRejection, uomCode: string | null): DetailHeadCell[] => [
  {
    key: 'no',
    label: t.columns.nonconformanceNo,
    value: <DispositionLink id={row.nonconformanceId} no={row.nonconformanceNo} />,
  },
  {
    key: 'stage',
    label: t.columns.stage,
    value: (
      <Chip variant="status" size="sm" status={STAGE_TONE[row.stageCode]}>
        {t.stage[row.stageCode]}
      </Chip>
    ),
  },
  { key: 'origin', label: t.columns.origin, value: t.origin[row.originCode] },
  { key: 'itemCode', label: t.columns.itemCode, value: row.itemCode, code: true },
  { key: 'itemName', label: messages.common.itemName, value: row.itemName, size: 'wide' },
  itemSpecCell({ itemCode: row.itemCode }),
  { key: 'plant', label: t.detail.plant, value: row.plantName },
  ...(row.originCode === 'SUPPLIER'
    ? [
        { key: 'supplier', label: t.detail.supplier, value: row.supplierName ?? EMPTY },
        { key: 'inboundLot', label: t.detail.inboundLot, value: row.inboundLotNo ?? EMPTY },
      ]
    : [
        { key: 'fromPlant', label: t.detail.fromPlant, value: row.fromPlantName ?? EMPTY },
        {
          key: 'transfer',
          label: t.detail.stockTransfer,
          value:
            row.stockTransferId === null || row.stockTransferNo === null ? (
              EMPTY
            ) : (
              <DocumentLink
                typeCode="STOCK_TRANSFER"
                documentId={row.stockTransferId}
                documentNo={row.stockTransferNo}
              />
            ),
        },
      ]),
  {
    key: 'rejectedQty',
    label: t.columns.rejectedQty,
    value: formatBaseQty(row.rejectedQty, uomCode),
  },
  { key: 'decidedQty', label: t.detail.decidedQty, value: formatBaseQty(row.decidedQty, uomCode) },
  { key: 'sentOutQty', label: t.columns.sentOutQty, value: formatBaseQty(row.sentOutQty, uomCode) },
  {
    key: 'replacedQty',
    label: t.columns.replacedQty,
    value: formatBaseQty(row.replacedQty, uomCode),
  },
  {
    key: 'disposition',
    label: t.detail.disposition,
    value: dispositionsText(row, uomCode),
    size: 'row',
  },
];

const eventColumns = (
  row: IncomingRejection,
  uomCode: string | null,
): Column<IncomingRejectionEvent>[] => [
  {
    key: 'occurredAt',
    header: t.history.occurredAt,
    align: 'center',
    width: '136px',
    render: (event) => formatPlantDateTime(event.occurredAt) ?? EMPTY,
  },
  {
    key: 'event',
    header: t.history.event,
    align: 'center',
    render: (event) => {
      const text = eventText(event, row.originCode);
      return (
        <CutHint className="cut-hint-text" text={text}>
          {text}
        </CutHint>
      );
    },
  },
  {
    key: 'qty',
    header: t.history.qty,
    align: 'center',
    width: '96px',
    render: (event) => formatBaseQty(event.qty, uomCode),
  },
  {
    key: 'documentNo',
    header: t.history.documentNo,
    width: '160px',
    align: 'center',
    render: (event) =>
      event.documentNo === null ? (
        EMPTY
      ) : (
        <DocumentLink
          typeCode={event.documentTypeCode}
          documentId={event.documentId}
          documentNo={event.documentNo}
        />
      ),
  },
  {
    key: 'byName',
    header: t.history.byName,
    width: '104px',
    align: 'center',
    render: (event) => event.byName ?? EMPTY,
  },
];

type Linked = IncomingRejection['linked'][number];

export const RejectionDetail = ({
  nonconformanceId,
  linkTo,
}: {
  nonconformanceId: number;
  linkTo: (nonconformanceId: number) => string;
}) => {
  const query = useIncomingRejection(nonconformanceId);
  const uoms = useUomLookup();

  if (query.isError) {
    return <LoadErrorAlert error={query.error} onRetry={() => void query.refetch()} />;
  }
  if (query.data === undefined) {
    return (
      <div role="status" aria-label={t.detail.loading}>
        <SkeletonText lines={6} />
      </div>
    );
  }
  const { rejection, events } = query.data;
  const uomCode = uoms.codeOf(rejection.uomId);
  const linkedColumns: Column<Linked>[] = [
    {
      key: 'relation',
      header: t.linked.relation,
      align: 'center',
      render: (link) => t.linked.relations[link.relationCode] ?? link.relationCode,
    },
    {
      key: 'nonconformanceNo',
      header: t.columns.nonconformanceNo,
      align: 'center',
      render: (link) => <Link to={linkTo(link.nonconformanceId)}>{link.nonconformanceNo}</Link>,
    },
  ];

  return (
    <div className="parts-iqc-detail-body iqc-inbound-detail">
      <div className="po-board-list-head">
        <h2 className="pane-title">{t.detail.title}</h2>
      </div>
      <DetailHead label={t.detail.title} cells={headCells(rejection, uomCode)} />
      <section className="detail-section" aria-label={t.history.title}>
        <div className="detail-section-head">
          <h3>{t.history.title}</h3>
          <span className="detail-section-count">{t.history.count(events.length)}</span>
        </div>
        <ListTable
          label={t.history.title}
          storageKey="omf-mes:incoming-rejection:columns:history"
          columns={eventColumns(rejection, uomCode)}
          rows={events}
          getRowId={(event) =>
            `${event.eventCode}:${event.documentTypeCode}:${String(event.documentId)}`
          }
        />
      </section>
      {rejection.linked.length > 0 && (
        <section className="detail-section" aria-label={t.linked.title}>
          <div className="detail-section-head">
            <h3>{t.linked.title}</h3>
            <span className="detail-section-count">{t.history.count(rejection.linked.length)}</span>
          </div>
          <ListTable
            label={t.linked.title}
            storageKey="omf-mes:incoming-rejection:columns:linked"
            columns={linkedColumns}
            rows={rejection.linked}
            getRowId={(link) => `${link.relationCode}:${String(link.nonconformanceId)}`}
          />
        </section>
      )}
    </div>
  );
};
