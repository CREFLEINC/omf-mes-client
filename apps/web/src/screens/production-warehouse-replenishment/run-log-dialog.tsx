import { AlertBanner, Button, Chip, Dialog, EmptyState } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import type { ReplenishmentHistoryItem, ReplenishmentRun } from './api-types';
import { useWarehouseHistory } from './queries';
import { DialogWidthGrip } from '../../patterns/dialog-width-grip';
import { formatDay, formatQty, plantMinute } from './types';

const t = messages.productionWarehouseReplenishment;
const tl = t.runLog;
const th = t.history;

/** 기록 한 줄의 「구분」 — 설정 · 정해진 시각 · 수동. */
const historyKind = (row: ReplenishmentHistoryItem): string =>
  row.kind === 'SETTING' ? th.kinds.SETTING : th.kinds[row.triggerCode ?? 'SCHEDULED'];

/** 기록 한 줄의 「내용」 — 켬 · 끔 · 시각 바꿈, 또는 실행 결과. */
export const historyContent = (row: ReplenishmentHistoryItem): string => {
  if (row.kind === 'SETTING') {
    if (row.changeCode === 'AUTO_OFF') return th.autoOff;
    if (row.changeCode === 'RUN_TIME') return th.runTime(row.runTimeAfter);
    return th.autoOn[row.startCode ?? 'TODAY'];
  }
  return row.status === 'FAILED' ? th.failed(row.errorText) : th.done(row.createdRequestCount ?? 0);
};

/**
 * 실행 · 설정 기록 표(서버 선행 계약 12-10 · 서버 PR ②) — 「정해진 시각에 안 돌았다」를 볼 때 그때 꺼져 있었는지 바로
 * 보이게 실행 줄과 켜고 끈 줄을 시간 역순으로 섞는다. 서버가 아직 이 목록을 주지 않으면 안내 한 줄만 둔다.
 */
const HistoryTable = ({ warehouseId }: { warehouseId: number }) => {
  const history = useWarehouseHistory(warehouseId);
  if (history.isPending) return null;
  if (history.isError) return <p className="field-note">{th.loadFailed}</p>;
  if (history.data.length === 0) return <EmptyState size="sm" title={th.empty} />;
  return (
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
          {history.data.map((row, index) => (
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
  );
};

/** 실행 시각 한 줄 — 끝난 시각이 있으면 그것, 없으면 날짜. */
export const runWhen = (run: ReplenishmentRun): string =>
  run.finishedAt === null ? formatDay(run.runDate) : plantMinute(run.finishedAt);

export interface RunLogDialogProps {
  /** 실행 · 설정 기록을 받을 창고. 없으면 기록 표를 두지 않는다. */
  warehouseId?: number | undefined;
  warehouseName: string;
  /** 그 창고의 실행 기록(최근 것부터). */
  runs: readonly ReplenishmentRun[];
  onClose: () => void;
}

/**
 * [기록 보기] — 날짜별 결과 표(screens/W-02-12.md 보기 2, 시안 States ③). 줄은 채울 품목뿐이고 나머지는
 * 「대상 품목 N 중 보충 필요 M」 수로만 보인다(R-10). 대상은 관리 품목 + 3근무일 안 W/O 출고 예정 품목(서버 #1315) —
 * 「구분」 칸이 어느 쪽인지, 「W/O 출고 예정」 칸이 그 양을 보인다. 실패면 오류 글과 「오늘은 다시 실행하지 않습니다」.
 */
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
    {/* 기본 폭을 넓히고, 좌우 가장자리 손잡이로 폭을 바꾼다(사용자 지시 2026-12-09). */}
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
                    {run.lines.map((line) => (
                      <tr key={line.itemId}>
                        <td className="replenishment-code">{line.itemCode}</td>
                        <td className="is-wrap">{line.itemName}</td>
                        <td data-align="center">{tl.basis[line.basisCode]}</td>
                        <td data-align="center">{tl.results[line.resultCode]}</td>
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
