import { requestNoOf } from '@omf-mes/api-client';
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
import { packNameOf, type Unit } from './model';
import { countTextOf, type useScanIssue } from './use-scan-issue';

const t = messages.popScanIssue;
const bags = messages.materialPicking.bags;
const stock = messages.popStockInquiry;
const labels = messages.goodsIssueQr.pc;

type Work = ReturnType<typeof useScanIssue>;
type OrderRow = Work['rows'][number];

const orderColumns: PcColumn<OrderRow>[] = [
  pcTextColumn('requestNo', t.requestNo, 150, ({ order }) => requestNoOf(order)),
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

const nameOf = ({ cart, packs: [pack] }: Unit): string =>
  cart !== null
    ? t.cart(cart.cartNo)
    : pack === undefined
      ? stock.none
      : (packNameOf(pack) ?? t.whole);

const lotTextOf = ({ cart, packs }: Unit): string =>
  cart === null
    ? packs.map(({ lot }) => lot.lotNo).join(', ')
    : messages.popLabelPrint.lotCount(new Set(packs.map(({ lot }) => lot.lotId)).size);

const uncheckNameOf = (unit: Unit): string =>
  t.uncheck(unit.cart === null ? lotTextOf(unit) : nameOf(unit));

export const BeforePane = ({ work }: { work: Work }) => {
  const [isUncheckedOnly, setUncheckedOnly] = useState(false);
  const { units, scanned, checked, left, notice } = work;

  const unitColumns: PcColumn<Unit>[] = [
    pcMidColumn('checked', t.checked, 52, (unit) =>
      scanned.has(unit.key) ? (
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
    pcMidColumn('pack', t.kind, 70, nameOf),
    pcQtyColumn('qty', labels.qty, 72, ({ qty }) => formatQty(qty)),
    pcMidColumn('uom', stock.columns.uom, 46, ({ line }) => work.uomOf(line.uomId)),
    pcTextColumn('lotNo', labels.lotNo, 330, lotTextOf),
    pcMidColumn('uncheck', null, 52, (unit) =>
      scanned.has(unit.key) ? (
        <button
          type="button"
          className="psi-icon-btn"
          aria-label={uncheckNameOf(unit)}
          title={t.uncheckShort}
          disabled={work.isBusy || work.isUnsettled}
          onClick={() => {
            work.uncheck(unit.key);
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
        {work.closeNotice === null ? null : (
          <button
            type="button"
            className="psi-icon-btn"
            aria-label={messages.common.close}
            title={messages.common.close}
            onClick={work.closeNotice}
          >
            <PuIcon name="x" />
          </button>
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
            units.length === 0 ? null : (
              <>
                <b className="psi-scan-count">{bags.progress(checked.length, units.length)}</b>
                <span className="psi-scan-bar" aria-hidden="true">
                  <span style={{ width: `${String((checked.length / units.length) * 100)}%` }} />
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
                    : t.issue(countTextOf(checked))}
              </PcButton>
            </>
          }
        >
          <PcGrid
            label={t.packs}
            storageKey="omf-mes:pop-pc:columns:scan-issue-packs"
            columns={unitColumns}
            rows={isUncheckedOnly ? left : units}
            rowKey={({ key }) => key}
            isCurrent={({ key }) => key === work.cursor}
            isCursor
            revealKey={work.cursor}
            rowClass={({ key }) => puCx('is-fixed', scanned.has(key) && 'is-checked')}
            isLoading={false}
            empty={units.length === 0 ? t.packsEmpty : t.allChecked}
          />
        </PcSection>
      </PcSplit>
      {work.isAsking ? (
        <PuDialog
          title={t.partialTitle(countTextOf(left))}
          onClose={work.keepScanning}
          footer={
            <>
              <PuButton onClick={work.confirm}>{t.issueOnly(countTextOf(checked))}</PuButton>
              <PuButton variant="primary" onClick={work.keepScanning}>
                {t.keepScanning}
              </PuButton>
            </>
          }
        >
          <p className="pu-dialog-text">
            {t.partialBody(countTextOf(checked))} {t.partialLeft}
          </p>
          <ul className="psi-scan-left">
            {left.map((unit) => (
              <li key={unit.key}>
                {[
                  unit.line.itemCode,
                  unit.line.itemName,
                  nameOf(unit),
                  `${formatQty(unit.qty)} ${work.uomOf(unit.line.uomId)}`,
                ].join(' ')}
              </li>
            ))}
          </ul>
        </PuDialog>
      ) : null}
    </div>
  );
};
