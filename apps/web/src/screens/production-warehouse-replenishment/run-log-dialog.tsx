import { AlertBanner, Button, Chip, Dialog, EmptyState } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import type { ReplenishmentHistoryRow, ReplenishmentRun } from './api-types';
import { useWarehouseHistory, WAREHOUSE_HISTORY_SIZE } from './queries';
import { DialogWidthGrip } from '../../patterns/dialog-width-grip';
import { ItemSpec } from '../../patterns/item-spec';
import { formatDay, formatQty, plantMinute } from './types';

const t = messages.productionWarehouseReplenishment;
const tl = t.runLog;
const th = t.history;

const historyKind = (row: ReplenishmentHistoryRow): string =>
  row.kind === 'SETTING' ? th.kinds.SETTING : th.kinds[row.triggerCode ?? 'SCHEDULED'];

export const historyContent = (row: ReplenishmentHistoryRow): string => {
  if (row.kind === 'SETTING') {
    if (row.changeCode === 'AUTO_OFF') return th.autoOff;
    if (row.changeCode === 'RUN_TIME') return th.runTime(row.runTimeAfter);
    return th.autoOn[row.startCode ?? 'TODAY'];
  }
  return row.status === 'FAILED' ? th.failed(row.errorText) : th.done(row.createdRequestCount ?? 0);
};

const HistoryTable = ({ warehouseId }: { warehouseId: number }) => {
  const history = useWarehouseHistory(warehouseId);
  if (history.isPending) return null;
  if (history.isError) return <p className="field-note">{th.loadFailed}</p>;
  if (history.data.items.length === 0) return <EmptyState size="sm" title={th.empty} />;
  return (
    <>
      <div className="replenishment-table-scroll">
        <table className="replenishment-table" aria-label={th.listLabel}>
          <thead>
            <tr>
              <th scope="col">{th.columns.at}</th>
              <th scope="col">{th.columns.kind}</th>
              <th scope="col">{th.columns.content}</th>
              <th scope="col">{th.columns.user}</th>
            </tr>
          </thead>
          <tbody>
            {history.data.items.map((row, index) => (
              <tr
                key={`${row.kind}-${String(row.replenishmentRunId ?? index)}-${row.at}`}
                data-kind={row.kind}
              >
                <td data-align="center">{plantMinute(row.at)}</td>
                <td data-align="center">{historyKind(row)}</td>
                <td className="is-wrap">
                  {row.kind === 'RUN' && row.status === 'FAILED' ? (
                    <Chip size="sm" status="error">
                      {historyContent(row)}
                    </Chip>
                  ) : (
                    historyContent(row)
                  )}
                </td>
                <td>{row.userName ?? t.common.none}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {history.data.truncated && (
        <p className="field-note">{th.recentOnly(WAREHOUSE_HISTORY_SIZE)}</p>
      )}
    </>
  );
};

export const runWhen = (run: ReplenishmentRun): string =>
  run.finishedAt === null ? formatDay(run.runDate) : plantMinute(run.finishedAt);

export interface RunLogDialogProps {
  warehouseId?: number | undefined;
  warehouseName: string;
  runs: readonly ReplenishmentRun[];
  onClose: () => void;
}

export const RunLogDialog = ({ warehouseId, warehouseName, runs, onClose }: RunLogDialogProps) => (
  <Dialog
    className="dialog-icon-history replenishment-run-log-dialog"
    open
    onClose={onClose}
    title={tl.title(warehouseName)}
    size="lg"
    footer={
      <Button variant="outlined" onClick={onClose}>
        {tl.close}
      </Button>
    }
  >
    <DialogWidthGrip label={tl.widthGrip} storageKey="omf-mes:replenishment-run-log:width" />
    <div className="replenishment-detail">
      {warehouseId === undefined ? null : (
        <section aria-label={th.listLabel}>
          <h3 className="subsection-title">{th.title}</h3>
          <HistoryTable warehouseId={warehouseId} />
        </section>
      )}
      {warehouseId === undefined ? null : <h3 className="subsection-title">{th.linesTitle}</h3>}
      {runs.length === 0 ? <EmptyState size="sm" title={tl.empty} /> : null}
      {runs.map((run) => {
        const when = runWhen(run);
        const failed = run.status === 'FAILED';
        return (
          <section key={run.replenishmentRunId} aria-label={tl.linesLabel(when)}>
            <h3 className="subsection-title replenishment-chips">
              <span>{when}</span>
              <span className="field-note">
                {run.triggerCode === 'MANUAL' ? tl.manual(run.triggeredByUserName) : tl.scheduled}
              </span>
              <Chip size="sm" status={failed ? 'error' : 'success'}>
                {failed ? tl.statusFailed : tl.statusDone}
              </Chip>
              {failed ? null : (
                <span className="field-note">
                  {tl.checked(run.checkedItemCount, run.lines.length)}
                </span>
              )}
            </h3>
            {failed ? (
              <AlertBanner variant="error">
                <span className="replenishment-banner-line">
                  {tl.failedText(run.errorText ?? '')}
                </span>
                {run.triggerCode === 'SCHEDULED' ? (
                  <span className="replenishment-banner-line">{tl.noRerun}</span>
                ) : null}
              </AlertBanner>
            ) : null}
            {run.lines.length === 0 ? null : (
              <div className="replenishment-table-scroll">
                <table className="replenishment-table" aria-label={tl.linesLabel(when)}>
                  <thead>
                    <tr>
                      <th scope="col">{tl.columns.itemCode}</th>
                      <th scope="col">{tl.columns.itemName}</th>
                      <th scope="col">{messages.common.itemSpec}</th>
                      <th scope="col">{tl.columns.basis}</th>
                      <th scope="col">{tl.columns.result}</th>
                      <th scope="col" className="is-number">
                        {tl.columns.demand}
                      </th>
                      <th scope="col" className="is-number">
                        {tl.columns.usable}
                      </th>
                      <th scope="col" className="is-number">
                        {tl.columns.requested}
                      </th>
                      <th scope="col" className="is-number">
                        {tl.columns.shortage}
                      </th>
                      <th scope="col">{tl.columns.requestNo}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {run.lines.map((line, index) => (
                      <tr key={`${String(line.itemId)}-${String(index)}`}>
                        <td data-align="start" className="replenishment-code">
                          {line.itemCode}
                        </td>
                        <td data-align="start" className="is-wrap">
                          {line.itemName}
                        </td>
                        <td data-align="start" className="is-wrap">
                          <ItemSpec of={{ itemId: line.itemId }} />
                        </td>
                        <td data-align="center">{tl.basis[line.basisCode]}</td>
                        <td>{tl.results[line.resultCode]}</td>
                        <td data-align="center">
                          {line.demandQty === 0 ? t.common.none : formatQty(line.demandQty)}
                        </td>
                        <td data-align="center">{formatQty(line.usableQty)}</td>
                        <td data-align="center">
                          {line.requestedQty === 0 ? t.common.none : formatQty(line.requestedQty)}
                        </td>
                        <td data-align="center">
                          {line.shortageQty === 0 ? t.common.none : formatQty(line.shortageQty)}
                        </td>
                        <td className="replenishment-code">
                          {line.issueRequestNo ?? t.common.none}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        );
      })}
    </div>
  </Dialog>
);
