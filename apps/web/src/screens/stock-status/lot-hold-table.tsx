import { Chip, type Column, EmptyState, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { formatQty } from '../../patterns/package-qty';
import { formatTransactionAt } from './as-of';
import { describeReference, toReference, type ReferenceSource } from './lookups';
import type { LotHoldView } from './types';

const t = messages.stockStatus;

const WIDTH = {
  reason: '200px',
  status: '120px',
  holdQty: '128px',
  uom: '96px',
  heldAt: '168px',
  text: '200px',
} as const;

const orEmptyMark = (value: string | null): ReactNode => value ?? t.values.empty;

const codeChip = (code: string): ReactNode => (
  <Chip variant="status" size="sm">
    {code}
  </Chip>
);

export const buildHoldColumns = (uomLookup: ReferenceSource): Column<LotHoldView>[] => [
  {
    key: 'reasonCode',
    header: t.detail.holds.reason,
    width: WIDTH.reason,
    render: (hold) => codeChip(hold.reasonCode),
  },
  {
    key: 'statusCode',
    header: t.detail.holds.status,
    width: WIDTH.status,
    align: 'center',
    render: (hold) => codeChip(hold.statusCode),
  },
  {
    key: 'holdQty',
    header: t.detail.holds.holdQty,
    width: WIDTH.holdQty,
    align: 'center',
    render: (hold) => (hold.holdQty === null ? t.detail.holds.wholeLot : formatQty(hold.holdQty)),
  },
  {
    key: 'uom',
    header: t.detail.holds.uom,
    width: WIDTH.uom,
    align: 'center',
    render: (hold) =>
      hold.uomId === null ? t.values.empty : describeReference(toReference(uomLookup, hold.uomId)),
  },
  {
    key: 'heldAt',
    align: 'center',
    header: t.detail.holds.heldAt,
    width: WIDTH.heldAt,
    render: (hold) => orEmptyMark(formatTransactionAt(hold.heldAt)),
  },
  {
    key: 'releaseCondition',
    header: t.detail.holds.releaseCondition,
    width: WIDTH.text,
    render: (hold) => orEmptyMark(hold.releaseCondition),
  },
  {
    key: 'remarks',
    header: t.detail.holds.remarks,
    width: WIDTH.text,
    render: (hold) => orEmptyMark(hold.remarks),
  },
];

export interface LotHoldTableProps {
  holds: LotHoldView[];
  uomLookup: ReferenceSource;
}

export const LotHoldTable = ({ holds, uomLookup }: LotHoldTableProps) => (
  <>
    <div className="wide-table">
      <Table
        density="compact"
        caption={t.detail.holds.title}
        columns={buildHoldColumns(uomLookup)}
        rows={holds}
        getRowId={(hold) => String(hold.lotHoldId)}
        empty={<EmptyState size="sm" live title={t.detail.holds.emptyTitle} />}
      />
    </div>
  </>
);
