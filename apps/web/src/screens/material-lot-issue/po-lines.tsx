import { SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { InfoTip } from '../../patterns/info-tip';
import { ListEmptyRow } from '../../patterns/list-empty';
import { LoadErrorAlert } from '../../patterns/load-error-banner';
import { formatBaseQty } from '../../patterns/package-qty';
import { formatDotDate } from '../../patterns/po-board';
import { useOpenPoLines } from './queries';
import type { Group } from './types';

const tp = messages.materialLotIssue.poLines;

export interface PoLinesProps {
  plantId: number;
  group: Group;
  uomId: number | null;
}

export const PoLines = ({ plantId, group, uomId }: PoLinesProps) => {
  const lines = useOpenPoLines(plantId, group, uomId);

  const body = () => {
    if (lines.isError) {
      return <LoadErrorAlert error={lines.error} onRetry={() => void lines.refetch()} />;
    }
    if (lines.isPending) return <SkeletonText lines={2} />;

    return (
      <div className="mlot-issue-table-scroll">
        <table className="mlot-issue-table" aria-label={tp.title}>
          <thead>
            <tr>
              <th scope="col">{tp.columns.purchaseOrderNo}</th>
              <th scope="col" className="is-number">
                {tp.columns.lineNo}
              </th>
              <th scope="col">{tp.columns.orderDate}</th>
              <th scope="col">{tp.columns.dueDate}</th>
              <th scope="col" className="is-number">
                {tp.columns.remainingQty}
              </th>
            </tr>
          </thead>
          <tbody>
            {lines.data.length === 0 ? <ListEmptyRow colSpan={5} title={tp.empty} /> : null}
            {lines.data.map((line) => (
              <tr key={line.purchaseOrderLineId}>
                <td className="mlot-issue-code">{line.purchaseOrderNo}</td>
                <td className="is-number" data-align="end">
                  {line.lineNo}
                </td>
                <td data-align="center">{formatDotDate(line.orderDate)}</td>
                <td data-align="center">
                  {line.expectedReceiptDate == null ? '—' : formatDotDate(line.expectedReceiptDate)}
                </td>
                <td className="is-number" data-align="end">
                  {formatBaseQty(line.remainingQty, group.uomCode)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <>
      <div className="mlot-issue-section-head">
        <h2 className="pane-title">
          {tp.title}
          {lines.data !== undefined && lines.data.length > 0 && (
            <>
              {' '}
              <span className="mlot-issue-count">{tp.count(lines.data.length)}</span>
            </>
          )}
        </h2>
        {lines.data !== undefined && lines.data.length > 0 && <InfoTip text={tp.fillOrder} />}
      </div>
      {body()}
    </>
  );
};
