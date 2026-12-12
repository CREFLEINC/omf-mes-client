import { messages } from '@omf-mes/i18n';

import type { ReturnResultView } from './types';

const t = messages.supplierReturn;

export interface ResultLineSummary {
  ordinal: number;
  item: string;
  lot: string;
  qty: string;
}

type ErpQueueState = { kind: 'queued' } | { kind: 'notQueued' } | { kind: 'unknown' };

const describeErpQueue = (queued: boolean | null): ErpQueueState => {
  if (queued === null) return { kind: 'unknown' };

  return queued ? { kind: 'queued' } : { kind: 'notQueued' };
};

const erpQueueText = (state: ErpQueueState): string => {
  switch (state.kind) {
    case 'queued':
      return t.result.erpQueued;
    case 'notQueued':
      return t.result.erpNotQueued;
    case 'unknown':
      return t.result.erpUnknown;
  }
};

export interface ResultPaneProps {
  result: ReturnResultView;
  lines: readonly ResultLineSummary[];
  statusName?: string;
}

export const ResultPane = ({ result, lines, statusName }: ResultPaneProps) => (
  <div role="status" aria-label={t.result.label}>
    <p>{t.result.created}</p>

    <dl className="filter-bar">
      <div className="field-cell">
        <dt className="field-label">{t.result.goodsIssueNo}</dt>
        <dd>{result.goodsIssueNo}</dd>
      </div>
      <div className="field-cell">
        <dt className="field-label">{t.result.status}</dt>
        <dd>{statusName ?? result.statusCode}</dd>
      </div>
    </dl>

    <p>{t.result.lines}</p>
    <ul>
      {lines.map((line) => (
        <li key={line.ordinal}>{t.result.linePair(line.item, line.lot, line.qty)}</li>
      ))}
    </ul>

    <p>{erpQueueText(describeErpQueue(result.erpMessageQueued))}</p>

    <p className="field-note">{t.result.notConfirmed}</p>
  </div>
);
