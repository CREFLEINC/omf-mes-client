import { Chip, Icon } from '@crefle/web-ui';
import type { MaterialPackage } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { Link } from 'react-router';

import { CutHint } from '../../patterns/cut-hint';
import { locationOptionLabel } from '../../patterns/location-label';
import { toPlantDateTimeParts } from '../../patterns/plant-time';
import { SERVER_STATUS_WORDS, type StatusWord } from '../../patterns/status-words';
import { formatDate } from './period';
import { formatQty, OneLine } from './receipt-status';
import {
  hasLot,
  isMigratedInboundLot,
  lotRowQtyOf,
  stageGroupTone,
  stageTone,
  stageWord,
} from './stage';
import type { InboundLotProgress, InboundStageGroup } from './types';

const t = messages.inboundSchedule;

const dateOf = (value: string | null | undefined): string =>
  value === null || value === undefined || value === ''
    ? t.values.empty
    : formatDate(toPlantDateTimeParts(value)?.date ?? value.slice(0, 10));

export const StageChip = ({ code }: { code: string }) => (
  <Chip variant="status" status={stageTone(code)} size="sm">
    {stageWord(code)}
  </Chip>
);

export const StageGroupChip = ({ group, count }: { group: InboundStageGroup; count?: number }) => (
  <Chip variant="status" status={stageGroupTone(group)} size="sm">
    {count === undefined ? t.stage.group[group] : t.stage.groupCount(t.stage.group[group], count)}
  </Chip>
);

export const TreeToggle = ({
  isExpanded,
  label,
  onToggle,
}: {
  isExpanded: boolean;
  label: string;
  onToggle: () => void;
}) => (
  <button
    type="button"
    className="po-board-tree-toggle"
    aria-expanded={isExpanded}
    aria-label={label}
    onClick={onToggle}
  >
    <Icon name="expand_more" size={20} />
  </button>
);

export const TreeGuide = ({ isLast }: { isLast: boolean }) => (
  <span
    className="po-board-tree-guide"
    aria-hidden="true"
    data-lot-row="true"
    {...(isLast ? { 'data-last': 'true' } : {})}
  />
);

export const lotReceivedOn = (lot: InboundLotProgress): string =>
  t.lot.receivedOn(dateOf(lot.receiptDatetime));

export const lotWholeQty = (lot: InboundLotProgress): string | null =>
  lotRowQtyOf(lot) === lot.allocatedQty && lot.allocatedQty !== lot.receivedQty
    ? t.lot.evidence.wholeQty(formatQty(lot.receivedQty), lot.uomCode)
    : null;

export const WORK_RECORD_PATH = '/logistics/inbound-work-record';

export const workRecordHref = (inboundLotId: number): string =>
  `${WORK_RECORD_PATH}?${new URLSearchParams({ open: String(inboundLotId) }).toString()}`;

export const packageText = (pkg: MaterialPackage): string =>
  t.lot.package(pkg.uomName ?? pkg.uomCode, formatQty(pkg.count), formatQty(pkg.qtyPerPackage));

export const LotNoCell = ({ lot }: { lot: InboundLotProgress }) => {
  if (lot.lotNo === null) {
    return <span className="po-board-lot-meta">{t.lot.labelMissing}</span>;
  }

  return (
    <CutHint className="po-board-lot-no" text={lot.lotNo} always delay={0}>
      <span data-cut-text className="cut-hint-text" aria-label={lot.lotNo}>
        {t.lot.viewLot}
      </span>
    </CutHint>
  );
};

export const LotDetailCell = ({
  lot,
  canOpenWorkRecord = false,
}: {
  lot: InboundLotProgress;
  canOpenWorkRecord?: boolean;
}) => {
  const wholeQty = lotWholeQty(lot);
  const isNewFlow =
    lot.inboundLotId !== null &&
    lot.inboundLotNo !== null &&
    !isMigratedInboundLot(lot.inboundLotNo);

  return (
    <span className="po-board-lot-detail">
      <span className="po-board-lot-meta po-board-lot-pack">
        {hasLot(lot)
          ? lot.package !== null && packageText(lot.package)
          : t.lot.evidence.receiptNo(lot.inboundReceiptNo)}
      </span>
      <span className="po-board-lot-meta po-board-lot-date">{lotReceivedOn(lot)}</span>
      {wholeQty !== null && <span className="po-board-lot-meta">{wholeQty}</span>}
      {isNewFlow && lot.inboundLotId !== null && canOpenWorkRecord && (
        <Link className="po-board-lot-link" to={workRecordHref(lot.inboundLotId)}>
          {t.lot.workRecordLink}
        </Link>
      )}
    </span>
  );
};

export const lotLocation = (lot: InboundLotProgress): string => {
  const place = lot.putawayLocation ?? lot.putaway;

  if (place === null || place.locationCode === null) return '';

  return locationOptionLabel({
    locationCode: place.locationCode,
    locationName: place.locationName,
    aliasName: place.locationAliasName,
  });
};

export const PUTAWAY_MODE_WORDS: Record<
  NonNullable<InboundLotProgress['putawayModeCode']>,
  StatusWord
> = {
  DESIGNATED: 'Fixed',
  UNDESIGNATED: 'Free',
  TEMPORARY: 'Temp',
};

const nextActionText = (lot: InboundLotProgress): string => {
  if (lot.nextActionCode === 'ISSUE_LABEL') return t.lot.issueLabelOnPop;
  if (lot.nextActionCode === 'PUTAWAY') return t.lot.putawayOnPda;

  return '';
};

export const LotPlaceCell = ({ lot }: { lot: InboundLotProgress }) => {
  const place = lotLocation(lot);
  const mode = lot.putawayModeCode;
  const action = nextActionText(lot);
  const defective = lot.lotStatusCode === 'DEFECTIVE' && (
    <Chip variant="status" status="error" size="sm">
      {SERVER_STATUS_WORDS.LOT_STATUS.DEFECTIVE}
    </Chip>
  );

  if (place !== '') {
    return (
      <span className="po-board-lot-location">
        <OneLine text={place} />
        {mode != null && (
          <Chip variant="status" status="idle" size="sm">
            {PUTAWAY_MODE_WORDS[mode]}
          </Chip>
        )}
        {defective}
      </span>
    );
  }

  if (action === '' && lot.blockedReasons.length === 0 && defective === false) return null;

  return (
    <span className="po-board-lot-location">
      {action !== '' && <span className="po-board-lot-note">{action}</span>}
      {lot.blockedReasons.map((reason) => (
        <OneLine key={reason.code} text={reason.name} />
      ))}
      {defective}
    </span>
  );
};
