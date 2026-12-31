import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { formatQty } from '../../patterns/package-qty';
import {
  PcButton,
  PcGrid,
  PcLoadFailed,
  PcSection,
  PcSplit,
  pcMidColumn,
  pcQtyColumn,
  pcTextColumn,
  type PcColumn,
} from '../../patterns/pop-pc';
import { PuButton, PuDialog, PuIcon, puCx } from '../../patterns/pop-uniform';
import { lineTextOf, issueRequestRowOf } from '../pop-home/issue-requests';
import { plantToday } from '../../patterns/plant-time';
import { packNameOf, type Pack } from './model';
import type { useScanIssue } from './use-scan-issue';

const t = messages.popScanIssue;
const bags = messages.materialPicking.bags;
const stock = messages.popStockInquiry;
const labels = messages.goodsIssueQr.pc;

type Work = ReturnType<typeof useScanIssue>;
type OrderRow = Work['rows'][number];

const orderColumns: PcColumn<OrderRow>[] = [
  pcTextColumn('pickingNo', t.pickingNo, 140, ({ order }) => order.pickingOrderNo),
  pcTextColumn(
    'destination',
    labels.destination,
    76,
    ({ order }) => order.toWarehouse?.warehouseCode ?? stock.none,
  ),
  pcTextColumn(
    'line',
    labels.line,
    undefined,
    ({ order }) => lineTextOf(issueRequestRowOf(order, plantToday())) || stock.none,
  ),
  pcMidColumn('checked', t.checked, 64, ({ done, total }) => <b>{bags.progress(done, total)}</b>),
];

export const BeforePane = ({
  work,
  onOpenIssued,
}: {
  work: Work;
  onOpenIssued: (goodsIssueId: number) => void;
}) => {
  const [isUncheckedOnly, setUncheckedOnly] = useState(false);
  const { packs, scanned, checked, left, notice } = work;
  const { goodsIssueId } = notice;

  const packColumns: PcColumn<Pack>[] = [
    pcMidColumn('checked', t.checked, 52, (pack) =>
      scanned.has(pack.key) ? (
        <span className="psi-check-mark" role="img" aria-label={t.checked}>
          ✓
        </span>
      ) : null,
    ),
    pcTextColumn('itemCode', stock.columns.itemCode, 120, ({ line }) => line.itemCode ?? ''),
    pcTextColumn('itemName', stock.columns.itemName, undefined, ({ line }) => line.itemName ?? ''),
    pcTextColumn(
      'itemSpec',
      messages.common.itemSpec,
      110,
      ({ line }) => line.itemSpec || stock.none,
    ),
    pcMidColumn('pack', t.packs, 60, (pack) => packNameOf(pack) ?? t.whole),
    pcQtyColumn('qty', labels.qty, 72, ({ qty }) => formatQty(qty)),
    pcMidColumn('uom', stock.columns.uom, 46, ({ line }) => work.uomOf(line.uomId)),
    pcTextColumn('lotNo', labels.lotNo, 330, ({ lot }) => lot.lotNo),
    pcMidColumn('uncheck', null, 52, (pack) =>
      scanned.has(pack.key) ? (
        <button
          type="button"
          className="psi-icon-btn"
          aria-label={t.uncheck(pack.lot.lotNo)}
          title={t.uncheckShort}
          disabled={work.isBusy || work.isUnsettled}
          onClick={() => {
            work.uncheck(pack.key);
          }}
        >
          <PuIcon name="x" />
        </button>
      ) : null,
    ),
  ];

  return (
    <div className="psi-pair">
      <p
        className={puCx('psi-scan-result', notice.tone !== 'info' && `is-${notice.tone}`)}
        role={notice.tone === 'bad' ? 'alert' : 'status'}
      >
        <span>{work.isBusy ? t.sending : notice.text}</span>
        {goodsIssueId === undefined || work.isBusy ? null : (
          <PcButton
            onClick={() => {
              onOpenIssued(goodsIssueId);
            }}
          >
            {t.cancelThis}
          </PcButton>
        )}
      </p>
      <PcSplit axis="x" name="scan-issue" className="is-scan-issue">
        <PcSection
          title={t.orders}
          head={
            work.orders.cutOffCount === null ? null : (
              <span className="psi-note">{t.cutOff(work.orders.cutOffCount)}</span>
            )
          }
        >
          <PcGrid
            label={t.orders}
            storageKey="omf-mes:pop-pc:columns:scan-issue-orders"
            columns={orderColumns}
            rows={work.rows}
            rowKey={({ order }) => String(order.pickingOrderId)}
            isCurrent={({ order }) => order.pickingOrderId === work.chosenId}
            revealKey={work.chosenId}
            isLoading={work.orders.isLoading}
            onRowClick={({ order }) => {
              work.choose(order.pickingOrderId);
            }}
            empty={
              work.orders.isFailed ? (
                <PcLoadFailed
                  title={t.ordersFailed}
                  retryLabel={stock.retry}
                  onRetry={work.orders.refetch}
                />
              ) : (
                t.ordersEmpty
              )
            }
          />
        </PcSection>
        <PcSection
          title={t.packs}
          head={
            packs.length === 0 ? null : (
              <>
                <b className="psi-scan-count">{bags.progress(checked.length, packs.length)}</b>
                <span className="psi-scan-bar" aria-hidden="true">
                  <span style={{ width: `${String((checked.length / packs.length) * 100)}%` }} />
                </span>
              </>
            )
          }
          tools={
            <>
              <label className="psi-cell">
                <input
                  type="checkbox"
                  className="psi-check"
                  checked={isUncheckedOnly}
                  onChange={(event) => {
                    setUncheckedOnly(event.target.checked);
                  }}
                />
                {t.uncheckedOnly}
              </label>
              <PcButton isPrimary shortcut="F9" disabled={!work.canIssue} onClick={work.request}>
                {work.isUnsettled
                  ? t.retry
                  : checked.length === 0
                    ? bags.issueNone
                    : bags.issue(checked.length)}
              </PcButton>
            </>
          }
        >
          <PcGrid
            label={t.packs}
            storageKey="omf-mes:pop-pc:columns:scan-issue-packs"
            columns={packColumns}
            rows={isUncheckedOnly ? left : packs}
            rowKey={({ key }) => key}
            isCurrent={({ key }) => key === work.cursor}
            isCursor
            revealKey={work.cursor}
            rowClass={({ key }) => puCx('is-fixed', scanned.has(key) && 'is-checked')}
            isLoading={false}
            empty={packs.length === 0 ? t.packsEmpty : t.allChecked}
          />
        </PcSection>
      </PcSplit>
      {work.isAsking ? (
        <PuDialog
          title={t.partialTitle(left.length)}
          onClose={work.keepScanning}
          footer={
            <>
              <PuButton onClick={work.confirm}>{t.issueOnly(checked.length)}</PuButton>
              <PuButton variant="primary" onClick={work.keepScanning}>
                {t.keepScanning}
              </PuButton>
            </>
          }
        >
          <p className="pu-dialog-text">
            {t.partialBody(checked.length)} {t.partialLeft}
          </p>
          <ul className="psi-scan-left">
            {left.map((pack) => (
              <li key={pack.key}>
                {[
                  pack.line.itemCode,
                  pack.line.itemName,
                  packNameOf(pack) ?? t.whole,
                  `${formatQty(pack.qty)} ${work.uomOf(pack.line.uomId)}`,
                ].join(' ')}
              </li>
            ))}
          </ul>
        </PuDialog>
      ) : null}
    </div>
  );
};
