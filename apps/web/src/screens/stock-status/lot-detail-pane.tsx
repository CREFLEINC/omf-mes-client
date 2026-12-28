import { Button, Chip, type ChipStatus, type Column, EmptyState, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { InfoTip } from '../../patterns/info-tip';
import { formatQty } from '../../patterns/package-qty';
import { formatTransactionAt } from './as-of';
import { DetailBlock, InfoTable, type InfoItem } from './detail-block';
import type { StockCodeNames } from './code-names';
import { qualityTone } from './code-tone';
import { classifyExpiry } from './expiry';
import { describeReference, toReference, type ReferenceSource } from './lookups';
import { LotHoldTable } from './lot-hold-table';
import { StockFigures, type Figure } from './stock-figures';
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
    align: 'center',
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
    align: 'center',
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
  places?: ReactNode;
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
  places,
  actions,
  hideQuantities = false,
  countInput,
}: LotDetailPaneProps) => {
  const { lot } = detail;
  const expiry = classifyExpiry(lot.expiryDate, today);

  const rowUom = describeReference(toReference(uomLookup, row.uomId));

  const quantities: Figure[] = [
    { key: 'available', label: t.detail.availableQty, value: row.availableQty, tone: 'main' },
    { key: 'onHand', label: t.detail.onHandQty, value: row.onHandQty },
    { key: 'reserved', label: t.detail.reservedQty, value: row.reservedQty },
    { key: 'picked', label: t.detail.pickedQty, value: row.pickedQty },
    { key: 'blocked', label: t.detail.blockedQty, value: row.blockedQty },
  ];

  const attributes: InfoItem[] = [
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
      <div className="material-stock-detail">
        <div className="stock-status-detail-head">
          <div className="material-stock-item">
            <strong>{lot.lotNo}</strong>
            <span className="stock-status-item-code">{row.itemCode}</span>
            <span>{row.itemName}</span>
            {row.itemSpec != null && row.itemSpec !== '' && (
              <span className="material-stock-spec">
                {messages.common.itemSpec} {row.itemSpec}
              </span>
            )}
          </div>
          {actions}
        </div>
        {hideQuantities ? (
          <span className="info-label">
            <Chip variant="status" size="sm" status="idle">
              {messages.stocktaking.inStatus.blindBadge}
            </Chip>
            <InfoTip text={messages.stocktaking.inStatus.blindHidden} />
          </span>
        ) : (
          <StockFigures figures={quantities} uom={rowUom} />
        )}
      </div>

      {countInput}

      {!hideQuantities && places}

      <DetailBlock title={t.detail.info} divided>
        <InfoTable label={t.detail.attributes(lot.lotNo)} items={attributes} />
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
