import { Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { DetailHead, type DetailHeadCell } from '../detail-head';
import { lotStatusTone } from './cells';
import type { TraceLot } from './types';

const t = messages.traceTree;

export type SummaryFact = DetailHeadCell;

export interface TraceSummaryCardProps {
  lot: TraceLot;
  kindLabel: string;
  statusName: string;
  serialNo: string | null;
  facts: readonly SummaryFact[];
  counts: readonly SummaryFact[];
}

export const TraceSummaryCard = ({
  lot,
  kindLabel,
  statusName,
  serialNo,
  facts,
  counts,
}: TraceSummaryCardProps) => (
  <DetailHead
    label={t.summary.label}
    className="trace-tree-summary"
    cells={[
      { key: 'lotNo', label: t.summary.lotNo, value: lot.lotNo, size: 'wide' },
      { key: 'kind', label: t.summary.lotKind, value: kindLabel },
      {
        key: 'status',
        label: t.summary.status,
        value: (
          <Chip variant="status" size="sm" status={lotStatusTone(lot.statusCode)}>
            {statusName}
          </Chip>
        ),
      },
      ...(serialNo === null ? [] : [{ key: 'serial', label: t.summary.serial, value: serialNo }]),
      ...facts,
      ...counts,
    ]}
  />
);
