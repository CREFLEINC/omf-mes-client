import { Chip, type Column, EmptyState } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { InfoTip } from '../../patterns/info-tip';
import { ItemSpec } from '../../patterns/item-spec';
import { ListTable } from '../../patterns/list-table';
import { lookupDisplayLabel } from '../../patterns/lookup-display';
import { PaneEmptyIcon } from '../../patterns/pane-empty-icon';
import { splitCodeName } from '../../patterns/split-code-name';
import { iqcResultLabel, IqcMatchChips } from './iqc-match';
import type { DispositionLookup } from './lookups';
import { NonconformanceLinkButton } from './nonconformance-link-button';
import { SeverityBadge } from './severity-badge';
import {
  removedLotCountOf,
  type NonconformanceDetailView,
  type NonconformanceLotRow,
  type RemovedFromRow,
} from './types';

export interface DerivedNonconformance {
  id: number;
  no: string;
}

export interface DetailPaneProps {
  view: NonconformanceDetailView;
  items: DispositionLookup;
  uoms: DispositionLookup;
  severity: DispositionLookup;
  lotStatuses?: Record<number, string>;
  remainingText?: string | undefined;
  onOpenNonconformance?: ((nonconformanceId: number) => void) | undefined;
  derivedNonconformances?: DerivedNonconformance[];
  status?: ReactNode;
}

export const DetailPane = ({
  view,
  items,
  uoms,
  severity,
  lotStatuses = {},
  remainingText,
  onOpenNonconformance,
  derivedNonconformances = [],
  status,
}: DetailPaneProps) => {
  const t = messages.dispositionDecision;
  const unitOf = (uomId: number | undefined): string =>
    uomId === undefined ? '' : ` ${lookupDisplayLabel(uoms, uomId)}`;
  const inboundLotNo = view.inboundLotNo ?? null;
  const isInbound = inboundLotNo !== null;
  const unmatched = view.unmatchedResults ?? [];
  const removedFrom = view.removedFrom ?? [];
  const columns: Column<NonconformanceLotRow>[] = [
    {
      key: 'lotNo',
      width: '260px',
      align: 'center',
      header: t.fields.lotNo,
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.lotNoText}>
          {row.lotNoText}
        </CutHint>
      ),
    },
    {
      key: 'qty',
      align: 'center',
      width: '110px',
      header: t.fields.qty,
      render: (row) => `${row.affectedQtyText}${unitOf(row.uomId)}`,
    },
    {
      key: 'qualityStatus',
      width: '110px',
      align: 'center',
      header: t.fields.qualityStatus,
      render: (row) => {
        const code = lotStatuses[row.lotId] ?? row.qualityStatusCode;
        return (
          <Chip
            size="sm"
            status={
              code === 'DEFECTIVE' || code === 'SCRAPPED'
                ? 'error'
                : code === 'NORMAL'
                  ? 'success'
                  : 'idle'
            }
          >
            {t.values.qualityStatus[code] ?? code}
          </Chip>
        );
      },
    },
    ...(isInbound
      ? [
          {
            key: 'iqcMatch',
            align: 'center',
            width: '180px',
            header: t.inboundLot.matching,
            render: (row) => {
              const matches = (
                <IqcMatchChips
                  results={row.matchedResults}
                  rejectedCount={row.rejectedResultCount}
                  emptyText={t.inboundLot.noMatch}
                />
              );
              const labels = (row.matchedResults ?? [])
                .map((result) => iqcResultLabel(result))
                .join(' ');

              return labels === '' ? (
                matches
              ) : (
                <CutHint className="cut-hint-text" text={labels}>
                  {matches}
                </CutHint>
              );
            },
          } satisfies Column<NonconformanceLotRow>,
        ]
      : []),
  ];
  const unit = unitOf(view.lots[0]?.uomId);
  const removedColumns: Column<RemovedFromRow>[] = [
    {
      key: 'lotNo',
      width: '260px',
      align: 'center',
      header: t.fields.lotNo,
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.lotNo}>
          {row.lotNo}
        </CutHint>
      ),
    },
    {
      key: 'qty',
      align: 'center',
      width: '110px',
      header: t.removedFrom.qty,
      render: (row) => `${row.qtyText}${unit}`,
    },
    {
      key: 'defects',
      width: '180px',
      header: t.removedFrom.defects,
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.defectsText}>
          {row.defectsText}
        </CutHint>
      ),
    },
    {
      key: 'inspectedAt',
      width: '150px',
      align: 'center',
      header: t.removedFrom.inspectedAt,
      render: (row) => row.inspectedAtText,
    },
  ];
  const inboundFacts: [string, ReactNode][] = isInbound
    ? [
        [t.inboundLot.inboundLotNo, inboundLotNo],
        [
          t.inboundLot.inspectionRequestNo,
          <>
            {view.inspectionRequestNo ?? messages.common.reference.empty}
            {view.sortedFrom !== null && view.sortedFrom !== undefined && (
              <Chip size="sm" status="error">
                {t.inboundLot.rejectedConfirmed}
              </Chip>
            )}
          </>,
        ],
      ]
    : [];
  const itemParts = splitCodeName(
    lookupDisplayLabel(items, view.itemId),
    messages.common.reference.empty,
  );
  const facts: [string, ReactNode, boolean?, string?][] = [
    [
      t.fields.nonconformanceNo,
      <span className="disposition-detail-no">
        {view.nonconformanceNo}
        {status}
      </span>,
      true,
    ],
    [t.fields.itemCode, itemParts.code, true],
    [t.fields.itemName, itemParts.name, true],
    [messages.common.itemSpec, <ItemSpec of={{ itemId: view.itemId }} />, true],
    [t.detail.affectedQty, `${view.affectedQtyText}${unit}`, true],
    ...(isInbound && remainingText !== undefined
      ? [[t.fields.remainingQty, remainingText, true] as [string, ReactNode, boolean]]
      : []),
    [
      t.fields.reasonText,
      view.description === '' ? messages.common.reference.empty : view.description,
    ],
    ...(view.supplierName === null || view.supplierName === undefined
      ? []
      : [[t.inboundLot.supplier, view.supplierName] as [string, ReactNode]]),
    [t.fields.openedAt, view.openedAtText],
    ...inboundFacts,
    ...(view.returnStockTransferNo == null
      ? []
      : [[t.inboundLot.returnTransferNo, view.returnStockTransferNo] as [string, ReactNode]]),
    ...(view.returnedFromNonconformanceNo == null
      ? []
      : [[t.inboundLot.returnedFrom, view.returnedFromNonconformanceNo] as [string, ReactNode]]),
    [t.fields.severityCode, <SeverityBadge severity={severity} code={view.severityCode} />],
    ...(view.sortedFrom === null || view.sortedFrom === undefined
      ? []
      : [
          [
            t.inboundLot.sortedFrom,
            onOpenNonconformance === undefined ? (
              view.sortedFrom.nonconformanceNo
            ) : (
              <NonconformanceLinkButton
                nonconformanceNo={view.sortedFrom.nonconformanceNo}
                text={t.inboundLot.sortedFromButton}
                label={t.inboundLot.openSortedFrom(view.sortedFrom.nonconformanceNo)}
                onClick={() => {
                  if (view.sortedFrom) onOpenNonconformance(view.sortedFrom.nonconformanceId);
                }}
              />
            ),
            false,
            t.inboundLot.sortedFromNote(view.sortedFrom.nonconformanceNo),
          ] as [string, ReactNode, boolean, string],
        ]),
    ...derivedNonconformances.map((derived): [string, ReactNode] => [
      t.inboundLot.derived,
      onOpenNonconformance === undefined ? (
        derived.no
      ) : (
        <NonconformanceLinkButton
          nonconformanceNo={derived.no}
          text={t.inboundLot.derivedButton}
          label={t.inboundLot.openDerived(derived.no)}
          onClick={() => onOpenNonconformance(derived.id)}
        />
      ),
    ]),
  ];

  return (
    <div className="disposition-detail">
      <div className="disposition-detail-box">
        <dl className="disposition-detail-facts">
          {facts.map(([label, value, isKey, info]) => (
            <div className="disposition-detail-fact" key={label}>
              <dt className="field-label">
                {label}
                {info !== undefined && <InfoTip text={info} />}
              </dt>
              <dd className={isKey === true ? 'disposition-detail-fact-key' : undefined}>
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <section className="disposition-subsection" aria-label={t.panes.lots}>
        <h3 className="disposition-subtitle">
          {t.panes.lots}
          <span className="disposition-count-badge">{t.decisions.count(view.lots.length)}</span>
        </h3>
        <ListTable
          label={t.panes.lots}
          storageKey="omf-mes:dispositions:columns:lots"
          className="disposition-lot-table"
          fitContent
          columns={columns}
          rows={view.lots}
          getRowId={(row) => String(row.nonconformanceLotId)}
          empty={
            <EmptyState
              size="sm"
              icon={<PaneEmptyIcon name="assignment" />}
              title={t.detail.noLots}
            />
          }
        />
        {isInbound && unmatched.length > 0 && (
          <p className="field-note">
            {t.inboundLot.unmatched(unmatched.map((result) => iqcResultLabel(result)).join(', '))}
          </p>
        )}
      </section>

      {removedFrom.length > 0 && (
        <section className="disposition-subsection" aria-label={t.removedFrom.title}>
          <h3 className="disposition-subtitle">
            {t.removedFrom.title}
            <span className="disposition-count-badge">
              {t.removedFrom.lotCount(removedLotCountOf(removedFrom))}
            </span>
          </h3>
          <ListTable
            label={t.removedFrom.title}
            storageKey="omf-mes:dispositions:columns:removed-from"
            className="disposition-lot-table"
            fitContent
            columns={removedColumns}
            rows={removedFrom}
            getRowId={(row) => String(row.inspectionResultId)}
          />
        </section>
      )}
    </div>
  );
};
