import { AlertBanner } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { useBackStep } from '../../../patterns/back-step';
import { BottomActionBar } from '../../../patterns/bottom-action-bar';
import { Button } from '../../../patterns/button';
import { ConfirmDialog } from '../../../patterns/confirm-dialog';
import { DockedNumberPad } from '../../../patterns/docked-number-pad';
import { FailureBanner } from '../../../patterns/failure-banner';
import { useLoadFailure } from '../../../patterns/load-failure';
import { useOnlineStatus } from '../../../patterns/online-status';
import { QtyPanel } from '../../../patterns/qty-panel';
import { toApiError } from '../../../patterns/request';
import { signal } from '../../../patterns/scan-feedback';
import { TaskHeader } from '../../../patterns/task-header';
import { useWorkerSession } from '../../../patterns/worker-session';
import type { OpenedItem } from '../code-lookup';
import { qtyText } from '../lot-table';
import { OngoingRequests, requestedAtText } from './ongoing-requests';
import {
  useCancelRequest,
  useFreeStock,
  useOpenRequests,
  useRequestMaterial,
  useSharedRequestLines,
} from './queries';
import {
  freeStocksOf,
  hasManyItems,
  readQty,
  requestFailureOf,
  resultOf,
  sourceWarehousesOf,
  type IssueRequest,
  type RequestFailure,
  type RequestResult,
  type Warehouse,
} from './request';
import '../screen.css';
import './panel.css';
import '../../../patterns/list-box.css';
import '../../../patterns/pda-table.css';

const t = messages.stockInquiry.request;
const c = messages.stockInquiry.requestCancel;

const QTY_FIELD_ID = 'material-request-qty';
const QTY_DIGITS = 9;
const PIECE_UOM = 'EA';

type Notice =
  | { kind: 'requested'; result: RequestResult }
  | { kind: 'cancelled' }
  | { kind: 'failed'; of: 'request' | 'cancel'; failure: RequestFailure };

const NoticeBanner = ({
  notice,
  warehouses,
  withUom,
}: {
  notice: Notice;
  warehouses: readonly Warehouse[];
  withUom: (qty: number) => string;
}) => {
  if (notice.kind === 'cancelled') return <AlertBanner variant="success" title={c.done} />;

  if (notice.kind === 'requested') {
    const { sourceWarehouseId, sentQty, askedQty } = notice.result;
    const code = warehouses.find((each) => each.warehouseId === sourceWarehouseId)?.warehouseCode;

    return (
      <AlertBanner variant="success" title={t.done(code ?? t.doneAt, withUom(sentQty))}>
        {sentQty === askedQty
          ? null
          : sentQty < askedQty
            ? t.shortened(withUom(askedQty))
            : t.rounded(withUom(askedQty))}
      </AlertBanner>
    );
  }

  const text = notice.of === 'request' ? t : c;

  switch (notice.failure.kind) {
    case 'unknown':
      return <AlertBanner variant="warning" title={text.unknown} />;
    case 'changed':
      return <AlertBanner variant="error" title={text.changed} />;
    case 'refused':
      return (
        <AlertBanner variant="error" title={text.failedTitle}>
          {notice.failure.message ?? text.failed}
        </AlertBanner>
      );
  }
};

interface MaterialRequestPanelProps {
  item: OpenedItem;
  onHandQty: number | null;
  uomCode: string;
  warehouseId: number;
  warehouses: readonly Warehouse[];
  onClose: () => void;
}

export const MaterialRequestPanel = ({
  item,
  onHandQty,
  uomCode,
  warehouseId,
  warehouses,
  onClose,
}: MaterialRequestPanelProps) => {
  const failureText = useLoadFailure();
  const { worker } = useWorkerSession();
  const online = useOnlineStatus();
  const sources = sourceWarehousesOf(warehouses, warehouseId);
  const [onlySource, anotherSource] = sources;
  const noStock = t.free.none(
    anotherSource === undefined ? (onlySource?.warehouseCode ?? null) : null,
  );
  const free = useFreeStock(
    item.itemId,
    sources.map((each) => each.warehouseId),
  );
  const requests = useOpenRequests(warehouseId, item.itemId);
  const sharedLines = useSharedRequestLines(requests.data ?? []);
  const request = useRequestMaterial(warehouseId, item.itemId);

  const [typed, setTyped] = useState('');
  const [padOpen, setPadOpen] = useState(false);
  const [target, setTarget] = useState<IssueRequest | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const cancel = useCancelRequest(target);

  const busy = request.isPending || cancel.isPending;
  const stocks = freeStocksOf(free.data ?? [], sources);
  const freeKnown = sources.length === 0 || free.isSuccess;
  const most = stocks[0]?.freeQty ?? 0;
  const { qty, problem } = readQty(typed, uomCode);
  const withUom = (value: number): string => `${qtyText(value)} ${uomCode}`.trim();

  const qtyOf = (each: IssueRequest): number | null => {
    if (!hasManyItems(each)) return each.qtySummary?.requestedQty ?? null;
    const lines = sharedLines
      .get(each.materialIssueRequestId)
      ?.filter((line) => line.itemId === item.itemId);

    return lines === undefined ? null : lines.reduce((sum, line) => sum + line.requestedQty, 0);
  };

  useBackStep(true, () => {
    if (padOpen) setPadOpen(false);
    else if (!busy) onClose();
  });

  const lockReason = !online
    ? t.needConnection
    : worker === null
      ? messages.materialPicking.noWorker
      : !freeKnown
        ? t.needFree
        : stocks.length === 0
          ? noStock
          : qty === null
            ? t.needQty
            : undefined;

  const send = async () => {
    if (worker === null || qty === null || busy) return;

    setPadOpen(false);
    setNotice(null);

    try {
      const created = await request.mutateAsync({ qty, workerNo: worker.workerNo });
      const result = resultOf(created, qty);

      if (result === null) {
        setNotice({
          kind: 'failed',
          of: 'request',
          failure: { kind: 'refused', message: noStock },
        });
        signal('reject');
        return;
      }

      setTyped('');
      setNotice({ kind: 'requested', result });
      signal('confirm');
    } catch (cause) {
      setNotice({ kind: 'failed', of: 'request', failure: requestFailureOf(toApiError(cause)) });
      signal('reject');
    }
  };

  const sendCancel = async () => {
    if (worker === null || target === null || busy) return;

    setConfirming(false);
    setNotice(null);

    try {
      await cancel.mutateAsync({ request: target, workerNo: worker.workerNo });
      setNotice({ kind: 'cancelled' });
      signal('confirm');
    } catch (cause) {
      setNotice({ kind: 'failed', of: 'cancel', failure: requestFailureOf(toApiError(cause)) });
      signal('reject');
    }
  };

  const targetQty = target === null ? null : qtyOf(target);
  const targetFacts =
    target === null
      ? []
      : [
          { label: c.facts.qty, value: targetQty === null ? '—' : withUom(targetQty) },
          { label: c.facts.by, value: target.requestedWorkerName ?? c.byWeb },
          { label: c.facts.at, value: requestedAtText(target) },
        ];

  return (
    <div className={padOpen ? 'stock-inquiry docked-pad-open' : 'stock-inquiry'}>
      <TaskHeader
        fields={[
          {
            label: messages.stockInquiry.head.item,
            value: item.itemCode ?? '',
            strong: true,
          },
          {
            label: messages.stockInquiry.head.itemName,
            value: item.itemName ?? '',
            caption: true,
          },
          ...(onHandQty === null
            ? []
            : [{ label: messages.stockInquiry.head.onHand, value: withUom(onHandQty) }]),
        ]}
      />

      <section className="stock-inquiry__section" aria-label={t.free.legend}>
        <h2 className="stock-inquiry__title">{t.free.legend}</h2>
        {!freeKnown && free.isPending ? (
          <p role="status" className="stock-inquiry__none">
            {t.free.loading}
          </p>
        ) : null}
        {free.isError ? (
          <FailureBanner
            variant="error"
            title={failureText(free.error, t.free.loadFailed)}
            action={
              <Button
                variant="text"
                onClick={() => {
                  void free.refetch();
                }}
              >
                {messages.stockInquiry.retry}
              </Button>
            }
          />
        ) : null}
        {freeKnown && stocks.length === 0 ? <p className="stock-inquiry__none">{noStock}</p> : null}
        {stocks.length === 0 ? null : (
          <ul className="list-box list-box--rows">
            {stocks.map((stock) => (
              <li key={stock.warehouseId} className="material-request__free">
                <strong>{stock.warehouseCode}</strong>
                <span>{withUom(stock.freeQty)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <QtyPanel
        id={QTY_FIELD_ID}
        label={t.qty}
        value={typed}
        unit={uomCode}
        padLabel={t.pad}
        onChange={(value) => {
          setTyped(value);
          setNotice(null);
        }}
        onFocus={() => {
          setPadOpen(true);
        }}
        error={problem === null ? undefined : t[problem]}
        note={
          freeKnown && stocks.length > 0 && qty !== null && qty > most
            ? t.upTo(withUom(most))
            : undefined
        }
      />

      <OngoingRequests
        requests={requests}
        qtyOf={qtyOf}
        uomCode={uomCode}
        disabled={busy || !online || worker === null}
        onCancel={(each) => {
          setPadOpen(false);
          setTarget(each);
          setConfirming(true);
        }}
      />

      <BottomActionBar
        prompt={
          notice === null ? undefined : (
            <NoticeBanner notice={notice} warehouses={warehouses} withUom={withUom} />
          )
        }
        primary={{
          label: t.open,
          busy: request.isPending,
          disabled: busy || lockReason !== undefined,
          lockReason: notice === null ? lockReason : undefined,
          onClick: () => {
            void send();
          },
        }}
      />
      {padOpen ? (
        <DockedNumberPad
          head={t.qty}
          fieldId={QTY_FIELD_ID}
          value={typed}
          onChange={(value) => {
            setTyped(value);
            setNotice(null);
          }}
          onClose={() => {
            setPadOpen(false);
          }}
          allowDecimal={uomCode !== PIECE_UOM}
          maxLength={QTY_DIGITS}
        />
      ) : null}
      <ConfirmDialog
        open={confirming}
        title={c.title}
        cancelLabel={c.back}
        proceedLabel={c.submit}
        onCancel={() => {
          setConfirming(false);
        }}
        onProceed={() => {
          void sendCancel();
        }}
      >
        <dl className="material-request__facts">
          {targetFacts.map((fact) => (
            <div key={fact.label}>
              <dt>{fact.label}</dt>
              <dd>{fact.value}</dd>
            </div>
          ))}
        </dl>
        {target !== null && hasManyItems(target) ? (
          <p className="material-request__many">{c.manyItems(target.lineCount ?? 0)}</p>
        ) : null}
      </ConfirmDialog>
    </div>
  );
};
