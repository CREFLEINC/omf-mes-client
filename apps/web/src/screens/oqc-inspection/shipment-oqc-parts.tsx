import { Chip } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { useInListTable } from '../../patterns/list-table';
import { formatQty } from '../../patterns/package-qty';
import { formatPlantDateTime } from '../../patterns/plant-time';
import type { StatusWord } from '../../patterns/status-words';
import {
  lotJudgmentStatus,
  overviewStatus,
  type LotOverview,
  type PickedLotJudgment,
} from './shipment-oqc';

type ShipmentRequestLot = components['schemas']['ShipmentRequestLot'];

const s = messages.oqcInspection.shipment;

export const overviewText = (overview: LotOverview): string => {
  switch (overview.kind) {
    case 'skipped':
      return s.overview.skipped;
    case 'none':
      return s.overview.none;
    case 'rejected':
      return s.overview.rejected(overview.count);
    case 'held':
      return s.overview.held(overview.count);
    case 'notInspected':
      return s.overview.notInspected(overview.count);
    case 'allAccepted':
      return s.overview.allAccepted;
  }
};

const OVERVIEW_WORDS: Record<Exclude<LotOverview['kind'], 'none'>, StatusWord> = {
  skipped: 'Skip',
  rejected: 'Fail',
  held: 'Hold',
  notInspected: 'No QC',
  allAccepted: 'Pass',
};

const overviewWord = (overview: LotOverview): string => {
  if (overview.kind === 'none') return s.overview.none;
  const word = OVERVIEW_WORDS[overview.kind];
  return 'count' in overview ? `${word} ${String(overview.count)}` : word;
};

export const OverviewChip = ({
  overview,
  size = 'sm',
}: {
  overview: LotOverview;
  size?: 'sm' | 'md';
}) => {
  const inTable = useInListTable();

  return (
    <Chip variant="status" size={size} status={overviewStatus(overview)}>
      {inTable ? overviewWord(overview) : overviewText(overview)}
    </Chip>
  );
};

export const LotJudgmentChip = ({
  code,
  size = 'sm',
}: {
  code: PickedLotJudgment;
  size?: 'sm' | 'md';
}) => (
  <Chip variant="status" size={size} status={lotJudgmentStatus(code)}>
    {s.judgments[code]}
  </Chip>
);

export const portionsText = (
  lot: ShipmentRequestLot | null,
  stagingLabel?: string,
  uom?: string,
): string =>
  (lot?.portions ?? [])
    .map((portion) =>
      s.lots.portion(
        portion.warehouseName,
        stagingLabel !== undefined && portion.locationSystemRoleCode === 'PUTAWAY_STAGING'
          ? stagingLabel
          : portion.locationCode,
        uom === undefined || uom === ''
          ? formatQty(portion.qty)
          : `${formatQty(portion.qty)} ${uom}`,
      ),
    )
    .join(' · '); // ui-check-ignore: C-13 시안 W0403 · P0406 「창고 · 위치」 칸 표기

export const replacedText = (lot: ShipmentRequestLot | null): string => {
  const replacement = lot?.replacement ?? null;
  if (replacement === null) return s.lots.replacedFallback;
  const names: Readonly<Record<string, string>> = s.judgments;
  const judgment =
    replacement.judgment === null
      ? s.judgments.REJECTED
      : (names[replacement.judgment] ?? replacement.judgment);

  return s.lots.replacedLine(
    judgment,
    formatPlantDateTime(replacement.replacedAt) ?? replacement.replacedAt,
    replacement.worker?.workerName ?? '',
    replacement.nonconformanceNo,
  );
};
