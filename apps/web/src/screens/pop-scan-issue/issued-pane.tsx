import { createIdempotencyKey } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useRef, useState } from 'react';

import { formatPlantShortDateTime } from '../../patterns/plant-time';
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
import { PuConfirm, puToast } from '../../patterns/pop-uniform';
import { useHoldWarehouse } from '../../patterns/pop-warehouse-hold';
import { toApiError } from '../../patterns/request';
import { useUomCodes } from '../pop-stock-inquiry/queries';
import { isOutcomeUnknown, refusalOf, type GoodsIssue } from './model';
import { useCancelIssue, useIssuedLines, useIssuedList } from './queries';

const t = messages.popScanIssue;
const cancelText = messages.materialPicking.issueCancel;
const stock = messages.popStockInquiry;
const labels = messages.goodsIssueQr.pc;

const REASONS = ['qty', 'item', 'request', 'other'] as const;
type Reason = (typeof REASONS)[number];
const REASON_MAX = 500;

type IssuedLine = NonNullable<ReturnType<typeof useIssuedLines>['data']>[number];

const itemTextOf = ({ leadItem, itemCount }: GoodsIssue): string => {
  if (leadItem === null) return stock.none;

  return itemCount > 1 ? t.itemMore(leadItem.itemName, itemCount - 1) : leadItem.itemName;
};

const columns: PcColumn<GoodsIssue>[] = [
  pcTextColumn('issueNo', labels.issueNo, 150, ({ goodsIssueNo }) => goodsIssueNo),
  pcTextColumn('requestNo', t.requestNo, 170, ({ issueRequestNo }) => issueRequestNo ?? stock.none),
  pcTextColumn(
    'itemCode',
    stock.columns.itemCode,
    120,
    ({ leadItem }) => leadItem?.itemCode ?? stock.none,
  ),
  pcTextColumn('item', t.item, undefined, itemTextOf),
  pcQtyColumn('lots', 'LOT', 60, ({ lotCount }) => lotCount.toLocaleString('ko-KR')),
  pcTextColumn(
    'destination',
    labels.destination,
    80,
    ({ destinationWarehouse }) => destinationWarehouse?.warehouseCode ?? stock.none,
  ),
  pcMidColumn('issuedAt', labels.issuedAt, 110, ({ issuedAt }) =>
    formatPlantShortDateTime(issuedAt),
  ),
];

const matches = (issue: GoodsIssue, query: string): boolean =>
  [
    issue.goodsIssueNo,
    issue.issueRequestNo ?? '',
    issue.leadItem?.itemCode ?? '',
    issue.leadItem?.itemName ?? '',
  ].some((text) => text.toLocaleLowerCase().includes(query));

export const IssuedPane = ({
  warehouseId,
  workerNo,
  query,
  chosenId,
  onChoose,
}: {
  warehouseId: number;
  workerNo: string | null;
  query: string;
  chosenId: number | null;
  onChoose: (goodsIssueId: number | null) => void;
}) => {
  const list = useIssuedList(warehouseId);
  const needle = query.trim().toLocaleLowerCase();
  const rows = (list.data?.rows ?? []).filter((issue) => matches(issue, needle));
  const chosen = rows.find(({ goodsIssueId }) => goodsIssueId === chosenId);

  return (
    <PcSplit axis="x" name="scan-issue-done" className="is-lot-split">
      <PcSection
        title={t.issuedList}
        head={
          <span className="psi-note">
            {list.data?.complete === false
              ? cancelText.cutOff(list.data.rows.length)
              : t.issuedNote}
          </span>
        }
      >
        <PcGrid
          label={t.issuedList}
          storageKey="omf-mes:pop-pc:columns:scan-issue-done"
          columns={columns}
          rows={rows}
          rowKey={({ goodsIssueId }) => String(goodsIssueId)}
          isCurrent={({ goodsIssueId }) => goodsIssueId === chosenId}
          revealKey={chosenId}
          isLoading={list.isPending}
          onRowClick={({ goodsIssueId }) => {
            onChoose(goodsIssueId);
          }}
          empty={
            list.isError ? (
              <PcLoadFailed
                title={cancelText.loadFailed}
                retryLabel={stock.retry}
                onRetry={() => void list.refetch()}
              />
            ) : needle === '' ? (
              cancelText.none
            ) : (
              labels.searchNone
            )
          }
        />
      </PcSection>
      {chosen === undefined ? (
        <PcSection title={cancelText.submit}>
          <div className="psi-panel">
            <p className="psi-message">{t.selectIssue}</p>
          </div>
        </PcSection>
      ) : (
        <CancelDetail
          key={chosen.goodsIssueId}
          issue={chosen}
          workerNo={workerNo}
          onCancelled={() => {
            onChoose(null);
          }}
        />
      )}
    </PcSplit>
  );
};

const CancelDetail = ({
  issue,
  workerNo,
  onCancelled,
}: {
  issue: GoodsIssue;
  workerNo: string | null;
  onCancelled: () => void;
}) => {
  const lines = useIssuedLines(issue.goodsIssueId);
  const uomOf = useUomCodes();
  const cancel = useCancelIssue();
  const [reason, setReason] = useState<Reason | null>(null);
  const [typed, setTyped] = useState('');
  const [isAsking, setAsking] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const attempt = useRef<{ reason: string; key: string } | null>(null);
  const cancelReason =
    reason === null ? '' : reason === 'other' ? typed.trim() : cancelText.reasons[reason];
  const canCancel =
    workerNo !== null && cancelReason !== '' && !cancel.isPending && lines.data !== undefined;
  const effects = [
    cancelText.effects.whole,
    t.backToBefore,
    t.keepLabel,
    ...(issue.bundled === true ? [cancelText.effects.bundleLabel] : []),
  ];

  useHoldWarehouse('running', cancel.isPending);

  const lineColumns: PcColumn<IssuedLine>[] = [
    pcTextColumn('lotNo', labels.lotNo, undefined, ({ lotNo }) => lotNo),
    pcQtyColumn('qty', labels.qty, 80, ({ issueQty }) => formatQty(issueQty)),
    pcMidColumn('uom', stock.columns.uom, 46, ({ uomId }) => uomOf(uomId)),
  ];

  const send = async (): Promise<void> => {
    if (!canCancel) return;
    setAsking(false);
    setFailure(null);
    if (attempt.current?.reason !== cancelReason) {
      attempt.current = { reason: cancelReason, key: createIdempotencyKey() };
    }
    try {
      const { repickable } = await cancel.mutateAsync({
        goodsIssueId: issue.goodsIssueId,
        cancelReason,
        workerNo,
        idempotencyKey: attempt.current.key,
      });

      puToast(
        `${cancelText.done}. ${repickable ? t.backToBefore : cancelText.notRepickable}`,
        'ok',
      );
      onCancelled();
    } catch (error) {
      const apiError = toApiError(error);

      setFailure(
        isOutcomeUnknown(apiError)
          ? cancelText.unknown
          : `${cancelText.failedTitle}. ${refusalOf(apiError) ?? cancelText.failed}`,
      );
    }
  };

  return (
    <PcSection
      title={issue.goodsIssueNo}
      tools={
        <PcButton
          isPrimary
          disabled={!canCancel}
          onClick={() => {
            setAsking(true);
          }}
        >
          {cancelText.submit}
        </PcButton>
      }
    >
      <div className="psi-panel">
        <div className="psi-cancel-lots">
          <PcGrid
            label={labels.lotNo}
            storageKey="omf-mes:pop-pc:columns:scan-issue-done-lots"
            columns={lineColumns}
            rows={lines.data ?? []}
            rowKey={({ goodsIssueLineId }) => String(goodsIssueLineId)}
            rowClass={() => 'is-fixed'}
            isLoading={lines.isPending}
            empty={
              lines.isError ? (
                <PcLoadFailed
                  title={cancelText.linesFailed}
                  retryLabel={stock.retry}
                  onRetry={() => void lines.refetch()}
                />
              ) : null
            }
          />
        </div>
        <label className="psi-cell">
          {cancelText.reasonLegend}
          <select
            className="psi-input"
            value={reason ?? ''}
            disabled={cancel.isPending}
            onChange={(event) => {
              setReason(REASONS.find((each) => each === event.target.value) ?? null);
            }}
          >
            <option value="">{cancelText.needReason}</option>
            {REASONS.map((each) => (
              <option key={each} value={each}>
                {cancelText.reasons[each]}
              </option>
            ))}
          </select>
        </label>
        {reason === 'other' ? (
          <input
            type="text"
            className="psi-input"
            aria-label={cancelText.reasonLabel}
            placeholder={cancelText.reasonPlaceholder}
            maxLength={REASON_MAX}
            value={typed}
            disabled={cancel.isPending}
            onChange={(event) => {
              setTyped(event.target.value);
            }}
          />
        ) : null}
        {failure === null ? null : (
          <p className="psi-message is-bad" role="alert">
            {failure}
          </p>
        )}
        <ul className="psi-cancel-effects">
          {effects.map((each) => (
            <li key={each}>{each}</li>
          ))}
        </ul>
      </div>
      {isAsking ? (
        <PuConfirm
          title={cancelText.confirmTitle}
          confirmLabel={cancelText.submit}
          cancelLabel={cancelText.back}
          onCancel={() => {
            setAsking(false);
          }}
          onConfirm={() => void send()}
        >
          {`${issue.goodsIssueNo} ${itemTextOf(issue)}. ${cancelText.effects.whole} ${t.backToBefore}`}
        </PuConfirm>
      ) : null}
    </PcSection>
  );
};
