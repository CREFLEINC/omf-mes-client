import { Button, Chip, type ChipStatus, type Column, EmptyState, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { formatQty } from '../../patterns/package-qty';
import { formatTransactionAt } from './as-of';
import { DetailBlock, InfoTable, type InfoItem } from './detail-block';
import type { StockCodeNames } from './code-names';
import { qualityTone } from './code-tone';
import { classifyExpiry } from './expiry';
import { describeReference, toReference, type ReferenceSource } from './lookups';
import { LotHoldTable } from './lot-hold-table';
import type { BalanceView, LotDetailView, LotExternalIdentifierView } from './types';

const t = messages.stockStatus;

const IDENTIFIER_WIDTH = {
  type: '200px',
  identifier: '240px',
  issuedBy: '240px',
  system: '248px',
} as const;

const orEmptyMark = (value: string | null): ReactNode => value ?? t.values.empty;

const codeChip = (code: string, status?: ChipStatus): ReactNode => (
  <Chip variant="status" size="sm" status={status}>
    {code}
  </Chip>
);

const buildIdentifierColumns = (
  partnerLookup: ReferenceSource,
): Column<LotExternalIdentifierView>[] => [
  {
    key: 'identifierTypeCode',
    align: 'center',
    header: t.detail.identifierType,
    width: IDENTIFIER_WIDTH.type,
    render: (identifier) =>
      codeChip(
        t.detail.identifierTypeNames[identifier.identifierTypeCode] ??
          identifier.identifierTypeCode,
      ),
  },
  {
    key: 'externalIdentifier',
    header: t.detail.externalIdentifier,
    width: IDENTIFIER_WIDTH.identifier,
    render: (identifier) => identifier.externalIdentifier,
  },
  {
    key: 'partner',
    header: t.detail.issuedBy,
    width: IDENTIFIER_WIDTH.issuedBy,
    render: (identifier) =>
      identifier.partnerId === null
        ? t.detail.issuedBySelf
        : describeReference(toReference(partnerLookup, identifier.partnerId)),
  },
  {
    key: 'externalSystemCode',
    header: t.detail.externalSystem,
    width: IDENTIFIER_WIDTH.system,
    render: (identifier) =>
      identifier.externalSystemCode === null
        ? t.values.empty
        : codeChip(identifier.externalSystemCode),
  },
];

export interface LotDetailPaneProps {
  row: BalanceView;
  detail: LotDetailView;
  today: Date;
  uomLookup: ReferenceSource;
  partnerLookup: ReferenceSource;
  onRetryReferences: () => void;
  codeNames?: StockCodeNames;
  isStacked?: boolean;
  actions?: ReactNode;
  hideQuantities?: boolean;
  countInput?: ReactNode;
}

export const LotDetailPane = ({
  row,
  detail,
  today,
  uomLookup,
  partnerLookup,
  onRetryReferences,
  codeNames,
  isStacked = false,
  actions,
  hideQuantities = false,
  countInput,
}: LotDetailPaneProps) => {
  const { lot } = detail;
  const expiry = classifyExpiry(lot.expiryDate, today);

  const rowUom = describeReference(toReference(uomLookup, row.uomId));

  const quantities: InfoItem[] = [
    { key: 'onHandQty', label: t.detail.onHandQty, value: formatQty(row.onHandQty) },
    { key: 'reservedQty', label: t.detail.reservedQty, value: formatQty(row.reservedQty) },
    { key: 'pickedQty', label: t.detail.pickedQty, value: formatQty(row.pickedQty) },
    { key: 'blockedQty', label: t.detail.blockedQty, value: formatQty(row.blockedQty) },
    {
      key: 'availableQty',
      label: t.detail.availableQty,
      value: formatQty(row.availableQty),
    },
    { key: 'uom', label: t.detail.uom, value: rowUom },
  ];

  const attributes: InfoItem[] = [
    { key: 'lotNo', label: t.fields.lot, value: lot.lotNo, wide: true },
    {
      key: 'lotTypeCode',
      label: t.detail.lotType,
      value: codeChip(codeNames?.lotType(lot.lotTypeCode) ?? lot.lotTypeCode),
    },
    {
      key: 'statusCode',
      label: t.detail.status,
      value: codeChip(
        codeNames?.quality(lot.statusCode) ?? lot.statusCode,
        qualityTone(lot.statusCode),
      ),
    },
    {
      key: 'manufacturedAt',
      label: t.detail.manufacturedAt,
      value: orEmptyMark(formatTransactionAt(lot.manufacturedAt)),
    },
    {
      key: 'expiryDate',
      label: t.detail.expiryDate,
      value: (
        <span className="stock-status-info-inline">
          <span>{orEmptyMark(lot.expiryDate)}</span>
          {expiry !== 'none' && (
            <Chip variant="status" status="warning" size="sm">
              {expiry === 'passed' ? t.detail.expiryPassed : t.detail.expirySoon}
            </Chip>
          )}
        </span>
      ),
    },
    {
      key: 'initialQty',
      label: t.detail.initialQty,
      value: hideQuantities ? (
        <Chip variant="status" size="sm" status="idle">
          {messages.stocktaking.inStatus.blindBadge}
        </Chip>
      ) : (
        `${formatQty(lot.initialQty)} ${describeReference(toReference(uomLookup, lot.uomId))}`
      ),
    },
    { key: 'remarks', label: t.detail.remarks, value: orEmptyMark(lot.remarks), wide: true },
  ];

  const hasReferenceError = uomLookup.isError || partnerLookup.isError;

  return (
    <>
      <DetailBlock title={t.detail.info} actions={actions}>
        <InfoTable label={t.detail.attributes(lot.lotNo)} items={attributes} />
      </DetailBlock>

      {countInput}

      <DetailBlock
        title={t.detail.quantities}
        titleInfo={hideQuantities ? messages.stocktaking.inStatus.blindHidden : undefined}
        divided
      >
        {!hideQuantities && (
          <InfoTable label={t.detail.quantities} items={quantities} inline={isStacked} />
        )}
      </DetailBlock>

      <div className="stock-status-detail-block is-divided">
        <div className="wide-table">
          <Table
            density="compact"
            caption={t.detail.externalIdentifiers}
            columns={buildIdentifierColumns(partnerLookup)}
            rows={detail.externalIdentifiers}
            getRowId={(identifier) => String(identifier.lotExternalIdentifierId)}
            empty={<EmptyState size="sm" title={t.detail.noExternalIdentifiers} />}
          />
        </div>
      </div>

      {!hideQuantities && (
        <div className="stock-status-detail-block is-divided">
          <LotHoldTable holds={detail.holds} uomLookup={uomLookup} />
        </div>
      )}

      {hasReferenceError && (
        <div className="field-cell">
          <span className="field-note">{t.detail.referencesFailed}</span>
          <Button variant="outlined" size="sm" onClick={onRetryReferences}>
            {messages.common.retry}
          </Button>
        </div>
      )}
    </>
  );
};
