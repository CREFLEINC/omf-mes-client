import { AlertBanner, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { UseQueryResult } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { useAdvanceTo } from '../../patterns/advance-to';
import { useBackStep } from '../../patterns/back-step';
import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { Button } from '../../patterns/button';
import { ConfirmDialog } from '../../patterns/confirm-dialog';
import { EmptyList } from '../../patterns/empty-list';
import { FailureBanner } from '../../patterns/failure-banner';
import { FitName } from '../../patterns/fit-name';
import { LoadingRows } from '../../patterns/list-loading';
import { useLoadFailure } from '../../patterns/load-failure';
import { useLocationLineages } from '../../patterns/locations';
import { listLotNos, lotLabelOf } from '../../patterns/lot-short-no';
import { useLotUnits, withLotUnit } from '../../patterns/lot-unit';
import { uomLabelOf, useItemLabels, useUomCodes } from '../../patterns/masters';
import { useOnlineStatus } from '../../patterns/online-status';
import { createIdempotencyKey } from '../../patterns/outbox';
import { formatPackQty } from '../../patterns/package-qty';
import { plantToday } from '../../patterns/plant-time';
import { toApiError } from '../../patterns/request';
import { rowNumberStyle } from '../../patterns/row-number';
import { signal } from '../../patterns/scan-feedback';
import { ScanZone } from '../../patterns/scan-zone';
import { useTerminalWarehouseScope } from '../../patterns/this-terminal';
import { useUnsavedGuard } from '../../patterns/unsaved-guard';
import { useScanField } from '../../patterns/use-scan-field';
import { useWorkerSession } from '../../patterns/worker-session';
import { Words } from '../../patterns/words';
import type { GoodsIssue, GoodsIssueLine } from './issue-cancel';
import { useIssueLines } from './issue-cancel-queries';
import {
  linesByItem,
  lotIdsOf,
  scanPostFailureOf,
  scanPostKindOf,
  type ScanPostFailure,
} from './scan-post';
import {
  useScanPost,
  useScanPostCutOffCount,
  useScanPostIssues,
  type ScanPostVariables,
} from './scan-post-queries';
import './screen.css';
import '../../patterns/list-box.css';

const t = messages.materialPicking.scanPost;
const required = messages.common.required;
const moreItems = messages.materialPicking.orders.moreItems;

const useMyScanPostIssues = (): UseQueryResult<GoodsIssue[]> => {
  const scope = useTerminalWarehouseScope();

  return useScanPostIssues(typeof scope === 'number' ? scope : null);
};

const useMyScanPostCutOffCount = (): number | null => {
  const scope = useTerminalWarehouseScope();

  return useScanPostCutOffCount(typeof scope === 'number' ? scope : null);
};

const partnerOf = (issue: GoodsIssue): string => issue.destinationPartnerName ?? t.selfDisposal;

export const ScanPostEntry = ({ onOpen }: { onOpen: () => void }) => {
  const issues = useMyScanPostIssues();

  if (issues.isPending || issues.data?.length === 0) return null;

  return (
    <button type="button" className="scan-post__entry" onClick={onOpen}>
      <span className="scan-post__entry-name">{t.open}</span>
      {issues.data === undefined ? null : <strong>{t.count(issues.data.length)}</strong>}
      <Icon name="chevron_right" size={20} />
    </button>
  );
};

export const ScanPostPanel = () => {
  const issues = useMyScanPostIssues();
  const [chosen, setChosen] = useState<GoodsIssue | null>(null);

  if (chosen === null) return <IssueList issues={issues} onChoose={setChosen} />;

  const latest = issues.data?.find((issue) => issue.goodsIssueId === chosen.goodsIssueId);

  return (
    <ScanPostDetail
      issue={latest ?? chosen}
      gone={issues.isSuccess && latest === undefined}
      onClose={() => {
        setChosen(null);
      }}
    />
  );
};

const IssueList = ({
  issues,
  onChoose,
}: {
  issues: UseQueryResult<GoodsIssue[]>;
  onChoose: (issue: GoodsIssue) => void;
}) => {
  const failureText = useLoadFailure();
  const cutOffCount = useMyScanPostCutOffCount();
  const list = issues.data ?? [];

  return (
    <section className="picking-out__section">
      <h2 className="picking-out__title">
        {t.legend}
        {list.length === 0 ? null : <span className="picking-out__count">{list.length}</span>}
      </h2>
      {issues.isError ? (
        <FailureBanner variant="error" title={failureText(issues.error, t.loadFailed)} />
      ) : null}
      {issues.isSuccess && list.length === 0 ? <EmptyList text={t.none} /> : null}
      {list.length === 0 && !issues.isPending ? null : (
        <div className="list-box">
          <table className="pick-table" style={rowNumberStyle(list.length)}>
            <colgroup>
              <col className="pick-table__col-no" />
              <col className="scan-post__col-kind" />
              <col />
              <col className="scan-post__col-item" />
              <col className="pick-table__col-go" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col" className="pick-table__no">
                  {t.columns.no}
                </th>
                <th scope="col">{t.columns.kind}</th>
                <th scope="col">{t.columns.partner}</th>
                <th scope="col">{t.columns.item}</th>
                <th scope="col" aria-hidden="true" />
              </tr>
            </thead>
            {issues.isPending ? <LoadingRows label={t.loading} columns={5} /> : null}
            <tbody>
              {list.map((issue, index) => (
                <tr
                  key={issue.goodsIssueId}
                  className="pick-table__row-open"
                  onClick={() => {
                    onChoose(issue);
                  }}
                >
                  <td className="pick-table__no">{index + 1}</td>
                  <td>{t.kinds[scanPostKindOf(issue)]}</td>
                  <td className="scan-post__partner">
                    <button
                      type="button"
                      className="pick-table__open"
                      aria-label={t.choose(issue.goodsIssueNo)}
                    >
                      <FitName text={partnerOf(issue)} min={10} />
                    </button>
                  </td>
                  <td className="pick-table__item scan-post__goods">
                    <span className="pick-table__lead">
                      <span className="pick-table__code">
                        {issue.leadItem?.itemCode ?? issue.goodsIssueNo}
                      </span>
                      {issue.itemCount > 1 ? <small>{moreItems(issue.itemCount - 1)}</small> : null}
                    </span>
                  </td>
                  <td className="pick-table__go">
                    <Icon name="chevron_right" size={20} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {cutOffCount === null ? null : <p className="list-cut-off">{t.cutOff(cutOffCount)}</p>}
    </section>
  );
};

type ScanNotice =
  { kind: 'confirmed' | 'again'; lines: GoodsIssueLine[] } | { kind: 'other'; lotNo: string };

const ScanPostDetail = ({
  issue,
  gone,
  onClose,
}: {
  issue: GoodsIssue;
  gone: boolean;
  onClose: () => void;
}) => {
  const failureText = useLoadFailure();
  const { worker } = useWorkerSession();
  const online = useOnlineStatus();
  const loaded = useIssueLines(issue.goodsIssueId);
  const lines = loaded.data ?? [];
  const items = useItemLabels(lines.map((line) => line.itemId));
  const unitOf = useLotUnits(lines);
  const uoms = useUomCodes(lines.length > 0);
  const lineageOf = useLocationLineages(lines.map((line) => line.sourceLocationId));
  const scanPost = useScanPost();

  const [scannedIds, setScannedIds] = useState<ReadonlySet<number>>(new Set());
  const [notice, setNotice] = useState<ScanNotice | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [failure, setFailure] = useState<ScanPostFailure | null>(null);
  const attempt = useRef<ScanPostVariables | null>(null);
  const failureRef = useRef<HTMLDivElement | null>(null);

  const lotIds = lotIdsOf(lines);
  const doneCount = lotIds.filter((lotId) => scannedIds.has(lotId)).length;
  const left = lotIds.length - doneCount;
  const busy = scanPost.isPending;
  const done = scanPost.data !== undefined;
  const settled = gone && !busy && !done && failure?.kind !== 'unknown';

  const lockReasonOf = (): string | undefined => {
    if (settled) return t.gone;
    if (!online) return t.needConnection;
    if (worker === null) return messages.materialPicking.noWorker;
    if (loaded.isSuccess && left > 0) return t.remaining(left);
    if (loaded.isSuccess && issue.versionNo === undefined) return t.noVersion;
    return undefined;
  };
  const lockReason = lockReasonOf();

  const itemCodeOf = (itemId: number): string => items.get(itemId)?.itemCode ?? '';
  const qtyOf = (own: readonly GoodsIssueLine[]): string =>
    `${formatPackQty(own.reduce((sum, line) => sum + line.issueQty, 0))} ${uomLabelOf(uoms.data, own[0]?.uomId ?? null)}`.trim();
  const placeOf = (locationId: number): string => lineageOf(locationId)?.at(-1) ?? '';

  useAdvanceTo(failure !== null, failureRef, 'end');
  useBackStep(true, onClose);
  const unsavedGuard = useUnsavedGuard(scannedIds.size > 0 && !done && !settled, onClose);
  useBackStep(confirming, () => {
    setConfirming(false);
  });
  useBackStep(busy, () => undefined);

  const scanField = useScanField({
    onScan: (value) => {
      if (!loaded.isSuccess || busy || confirming || settled) {
        signal('reject');
        return;
      }

      const lotNo = value.trim();
      const matched = lines.filter((line) => line.lotNo === lotNo);

      if (matched.length === 0) {
        setNotice({ kind: 'other', lotNo });
        signal('reject');
        return;
      }

      const again = matched.every((line) => scannedIds.has(line.lotId));

      setNotice({ kind: again ? 'again' : 'confirmed', lines: matched });
      setScannedIds((prev) => new Set([...prev, ...matched.map((line) => line.lotId)]));
      signal(again ? 'warn' : 'confirm');
    },
  });

  const send = async () => {
    if (worker === null || issue.versionNo === undefined || busy) return;

    setConfirming(false);
    setFailure(null);
    setNotice(null);
    attempt.current ??= {
      goodsIssueId: issue.goodsIssueId,
      workerNo: worker.workerNo,
      idempotencyKey: createIdempotencyKey(),
      body: {
        versionNo: issue.versionNo,
        lotIds,
        businessDate: plantToday(),
        occurredAt: new Date().toISOString(),
      },
    };

    try {
      await scanPost.mutateAsync(attempt.current);
      signal('confirm');
    } catch (cause) {
      const next = scanPostFailureOf(toApiError(cause), lines);

      if (next.kind !== 'unknown') attempt.current = null;
      setFailure(next);
      signal('reject');
    }
  };

  if (done) {
    return (
      <>
        <AlertBanner variant="success" title={t.done}>
          {t.doneSummary(partnerOf(issue), lotIds.length)}
        </AlertBanner>
        <Button variant="filled" size="2xl" className="picking-out__wide" onClick={onClose}>
          {t.toList}
        </Button>
      </>
    );
  }

  const groups = linesByItem(lines, placeOf);
  const shorts = listLotNos(lines.map((line) => line.lotNo));
  const firstNoOf = new Map<number, number>();
  groups.reduce((before, group) => {
    firstNoOf.set(group.itemId, before);
    return before + group.lines.length;
  }, 1);

  return (
    <>
      {loaded.isSuccess || loaded.isPending ? (
        <ScanZone
          field={scanField}
          label={required(t.scanLabel)}
          prompt={t.scanPrompt}
          checking={loaded.isPending ? t.linesLoading : null}
        />
      ) : null}
      {notice === null ? null : (
        <AlertBanner
          variant={notice.kind === 'other' ? 'error' : notice.kind === 'again' ? 'info' : 'success'}
          title={
            notice.kind === 'other'
              ? t.notInIssue
              : notice.kind === 'again'
                ? t.again(itemCodeOf(notice.lines[0]?.itemId ?? 0))
                : t.confirmed(itemCodeOf(notice.lines[0]?.itemId ?? 0), qtyOf(notice.lines))
          }
          onDismiss={() => {
            setNotice(null);
          }}
          dismissLabel={t.close}
        >
          {notice.kind === 'other' ? (
            <>
              <span className="scan-post__lot-no">{notice.lotNo}</span>
              <span className="issue-cancel__effect">
                <Words text={t.notInIssueWhy} />
              </span>
            </>
          ) : null}
        </AlertBanner>
      )}
      <dl className="issue-cancel__facts">
        <div>
          <dt>{t.facts.no}</dt>
          <dd>{issue.goodsIssueNo}</dd>
        </div>
        <div>
          <dt>
            {scanPostKindOf(issue) === 'supplierReturn' ? t.facts.supplier : t.facts.disposalSite}
          </dt>
          <dd className="scan-post__to">
            <FitName text={partnerOf(issue)} min={10} />
          </dd>
        </div>
      </dl>
      {loaded.isError ? (
        <FailureBanner variant="error" title={failureText(loaded.error, t.linesFailed)} />
      ) : null}
      {lines.length === 0 && !loaded.isPending ? null : (
        <section className="picking-out__section" aria-label={t.checkLegend}>
          <h2 className="picking-out__title">
            {loaded.isPending ? t.checkLegend : t.progress(doneCount, lotIds.length)}
          </h2>
          <div className="list-box">
            <table className="pick-table" style={rowNumberStyle(lines.length)}>
              <colgroup>
                <col className="pick-table__col-no" />
                <col />
                <col className="scan-post__col-place" />
                <col className="scan-post__col-qty" />
                <col className="scan-post__col-check" />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col" className="pick-table__no">
                    {t.columns.no}
                  </th>
                  <th scope="col">{t.columns.lot}</th>
                  <th scope="col">{t.columns.place}</th>
                  <th scope="col" className="pick-table__num">
                    {t.columns.qty}
                  </th>
                  <th scope="col" className="scan-post__check">
                    {t.columns.check}
                  </th>
                </tr>
              </thead>
              {loaded.isPending ? <LoadingRows label={t.linesLoading} columns={5} /> : null}
              {groups.map((group) => (
                <tbody key={group.itemId}>
                  <tr className="pick-table__group">
                    <th scope="rowgroup" colSpan={5}>
                      <span className="scan-post__item">
                        <span className="pick-table__code">{itemCodeOf(group.itemId)}</span>
                        <FitName
                          className="scan-post__name"
                          text={items.get(group.itemId)?.itemName ?? ''}
                          min={9}
                          lines={1}
                        />
                      </span>
                    </th>
                  </tr>
                  {group.lines.map((line, index) => {
                    const checked = scannedIds.has(line.lotId);

                    return (
                      <tr key={line.goodsIssueLineId} data-done={checked}>
                        <td className="pick-table__no">
                          {(firstNoOf.get(group.itemId) ?? 1) + index}
                        </td>
                        <td className="scan-post__lot">
                          <FitName
                            text={withLotUnit(lotLabelOf(line.lotNo, shorts), unitOf(line))}
                            lotNo={line.lotNo}
                            min={9}
                            lines={1}
                            plain
                          />
                        </td>
                        <td className="scan-post__place">
                          <FitName text={placeOf(line.sourceLocationId)} min={9} />
                        </td>
                        <td className="pick-table__num">
                          <span>{formatPackQty(line.issueQty)}</span>
                          <small>{uomLabelOf(uoms.data, line.uomId)}</small>
                        </td>
                        <td className="scan-post__check">
                          {checked ? (
                            <Icon name="check_circle" size={22} label={t.checked} />
                          ) : (
                            <span aria-label={t.waiting}>-</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              ))}
            </table>
          </div>
        </section>
      )}
      <div ref={failureRef} className="scan-post__failure">
        {failure?.kind === 'unknown' ? (
          <AlertBanner variant="warning" title={<Words text={t.unknown} />} />
        ) : null}
        {failure?.kind === 'changed' && !settled ? (
          <AlertBanner variant="warning" title={t.changed}>
            {t.changedWhy}
          </AlertBanner>
        ) : null}
        {failure?.kind === 'refused' ? (
          <AlertBanner variant="error" title={t.failedTitle}>
            {(failure.reasons.length === 0 ? [t.failed] : failure.reasons).map((reason) => (
              <span key={reason} className="scan-post__reason">
                {reason}
              </span>
            ))}
          </AlertBanner>
        ) : null}
      </div>
      <BottomActionBar
        primary={{
          label: t.submit,
          busy,
          disabled: busy || lockReason !== undefined || !loaded.isSuccess,
          lockReason,
          onClick: () => {
            setConfirming(true);
          },
        }}
      />
      <ConfirmDialog
        open={confirming}
        title={t.confirmTitle}
        cancelLabel={t.back}
        proceedLabel={t.submit}
        onCancel={() => {
          setConfirming(false);
        }}
        onProceed={() => {
          void send();
        }}
      >
        {[t.effects.stock(lotIds.length), t.effects.final].map((text) => (
          <p key={text} className="picking-out__note">
            {text}
          </p>
        ))}
      </ConfirmDialog>
      {unsavedGuard}
    </>
  );
};
