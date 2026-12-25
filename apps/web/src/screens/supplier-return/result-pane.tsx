import { Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import type { ReturnResultView } from './types';

const t = messages.supplierReturn;

export interface ResultLineSummary {
  ordinal: number;
  item: string;
  lot: string;
  qty: string;
}

export interface ResultPaneProps {
  result: ReturnResultView;
  lines: readonly ResultLineSummary[];
  statusName?: string;
  onOpenHistory: () => void;
}

export const ResultPane = ({ result, lines, statusName, onOpenHistory }: ResultPaneProps) => (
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

    <p>{t.result.nextStep}</p>

    <Button variant="outlined" onClick={onOpenHistory}>
      {t.result.openHistory}
    </Button>
  </div>
);
