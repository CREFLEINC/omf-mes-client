import { AlertBanner } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { Button } from '../../patterns/button';
import { DockedNumberPad } from '../../patterns/docked-number-pad';
import { EmptyList } from '../../patterns/empty-list';
import { useEquipments } from '../../patterns/equipments';
import { playErrorTone } from '../../patterns/error-tone';
import { FailureBanner } from '../../patterns/failure-banner';
import { FitName } from '../../patterns/fit-name';
import { useBackStep } from '../../patterns/back-step';
import { useLoadFailure } from '../../patterns/load-failure';
import { LotUnit, useLotUnits } from '../../patterns/lot-unit';
import { findLot } from '../../patterns/lots';
import { masterName } from '../../patterns/master-name';
import { uomLabelOf, useUomCodes } from '../../patterns/masters';
import { useOnlineStatus } from '../../patterns/online-status';
import { createIdempotencyKey } from '../../patterns/outbox/key';
import { formatPackQty } from '../../patterns/package-qty';
import { QtyPanel } from '../../patterns/qty-panel';
import { ApiRequestError, toApiError } from '../../patterns/request';
import { signal } from '../../patterns/scan-feedback';
import { useScanQueue } from '../../patterns/scan-queue';
import { ScanZone } from '../../patterns/scan-zone';
import { useScreenTitle } from '../../patterns/screen-title';
import { TaskHeader } from '../../patterns/task-header';
import { useScanField } from '../../patterns/use-scan-field';
import { useWorkerSession } from '../../patterns/worker-session';
import { CancelDialog } from './cancel-dialog';
import {
  isMoldCode,
  isShotCountExceeded,
  moldOfCode,
  needsMoldScan,
  NO_FILTER,
  ordersAtEquipment,
  parseQty,
  refusalOf,
  scannedQtyOf,
  sessionOf,
  splitOrders,
  toNeedRows,
  usedOnLot,
  type InputRecord,
  type Mold,
  type NeedRow,
  type OrderFilter,
  type WorkOrder,
} from './model';
import { MoldTable, type MoldLine } from './mold-table';
import { NeedTable } from './need-table';
import { equipmentNameOf, OrderList, type ListNotice } from './order-list';
import {
  materialInputKeys,
  useCancelInput,
  useConfirmMold,
  useFreshBoard,
  useInputBoard,
  useInputCheck,
  useMoldSearch,
  useItemSpec,
  useOpenOrders,
  useOpenSessions,
  useOrderDetail,
  usePlannedMold,
  useRecordInput,
  type CancelReason,
} from './queries';
import './screen.css';

const t = messages.materialInput;

const QTY_FIELD_ID = 'material-input-qty';

interface Banner {
  variant: 'success' | 'info' | 'error';
  title: string;
  lines: string[];
}

interface Target {
  lotId: number;
  lotNo: string;
  itemId: number;
  itemCode: string;
  uomId: number;
  uomCode: string;
}

interface Last {
  target: Target;
  materialConsumptionId: number;
  qty: number;
}

interface Draft {
  target: Target;
  qty: string;
  replaces: Last | null;
}

const isNetworkFailure = (cause: unknown): boolean =>
  cause instanceof ApiRequestError && cause.apiError.kind === 'network';

export const MaterialInputScreen = () => {
  useScreenTitle(t.title);

  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const { worker } = useWorkerSession();
  const online = useOnlineStatus();
  const failureText = useLoadFailure();

  const orders = useOpenOrders(true);
  const equipments = useEquipments();
  const uoms = useUomCodes(true);

  const [order, setOrder] = useState<WorkOrder | null>(null);
  const [filter, setFilter] = useState<OrderFilter>(NO_FILTER);
  const [notice, setNotice] = useState<ListNotice | null>(null);

  const workOrderId = order?.workOrderId ?? null;
  const sessions = useOpenSessions(workOrderId);
  const board = useInputBoard(workOrderId);
  const freshBoard = useFreshBoard();
  const checkInput = useInputCheck();
  const recordInput = useRecordInput();
  const cancelInput = useCancelInput();
  const itemSpec = useItemSpec(order?.itemId ?? null);

  const plannedMoldId = order?.plannedMoldId ?? null;
  const detail = useOrderDetail(plannedMoldId === null ? null : workOrderId);
  const plannedMold = usePlannedMold(plannedMoldId);
  const searchMolds = useMoldSearch();
  const confirmMoldOnServer = useConfirmMold();

  const [banner, setBanner] = useState<Banner | null>(null);
  const [last, setLast] = useState<Last | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [padOpen, setPadOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const [cancelRow, setCancelRow] = useState<NeedRow | null>(null);
  const [chosen, setChosen] = useState<ReadonlySet<number>>(new Set());
  const [lost, setLost] = useState(false);
  const attempt = useRef<{ target: string; key: string } | null>(null);

  const unitOf = useLotUnits(draft === null ? [] : [draft.target]);
  const offline = !online || lost;
  const session = order === null ? null : sessionOf(sessions.data ?? []);
  const notStarted = session?.notStarted === true && sessions.isSuccess;
  const busy =
    checking || recordInput.isPending || cancelInput.isPending || confirmMoldOnServer.isPending;

  useEffect(() => {
    if (online && lost) setLost(false);
  }, [online, lost]);

  const keyFor = (target: string): string => {
    if (attempt.current === null || attempt.current.target !== target)
      attempt.current = { target, key: createIdempotencyKey() };
    return attempt.current.key;
  };

  const amountOf = (qty: number, uomCode: string): string => t.amount(formatPackQty(qty), uomCode);

  const reject = (title: string, lines: string[] = []): void => {
    playErrorTone();
    setBanner({ variant: 'error', title, lines });
  };

  const failed = (cause: unknown, fallback: string, lines: string[] = []): void => {
    if (isNetworkFailure(cause)) {
      setLost(true);
      playErrorTone();
      return;
    }
    attempt.current = null;
    reject(refusalOf(toApiError(cause)) ?? fallback, lines);
  };

  const open = (next: WorkOrder): void => {
    setNotice(null);
    setBanner(null);
    setLast(null);
    setDraft(null);
    setOrder(next);
  };

  const leave = (): void => {
    setOrder(null);
    setBanner(null);
    setLast(null);
    setDraft(null);
    setPadOpen(false);
    setCancelRow(null);
    attempt.current = null;
    void queryClient.invalidateQueries({ queryKey: materialInputKeys.orders() });
  };

  useBackStep(order !== null, leave);

  const scanEquipment = (code: string): void => {
    const equipment = (equipments.data ?? []).find((each) => each.equipmentCode === code);
    if (equipment === undefined) {
      playErrorTone();
      setFilter(NO_FILTER);
      setNotice({ variant: 'error', title: t.list.equipmentNotFound(code) });
      return;
    }
    const name = masterName({ nameVi: equipment.nameVi }, equipment.equipmentName);
    const { started } = splitOrders(ordersAtEquipment(orders.data ?? [], equipment.equipmentId));
    const only = started.length === 1 ? started[0] : undefined;
    if (only !== undefined) {
      signal('confirm');
      setFilter(NO_FILTER);
      open(only);
      return;
    }
    signal('warn');
    setFilter({
      equipmentId: started.length === 0 ? null : equipment.equipmentId,
      itemId: null,
    });
    setNotice({
      variant: 'info',
      title:
        started.length === 0
          ? t.list.equipmentIdle(name)
          : t.list.equipmentMany(name, started.length),
    });
  };

  const record = async (target: Target, qty: number, notes: string[]): Promise<boolean> => {
    if (order === null || worker === null) return false;
    let made: Awaited<ReturnType<typeof recordInput.mutateAsync>>;
    try {
      made = await recordInput.mutateAsync({
        workOrderId: order.workOrderId,
        workSessionId: session?.workSessionId ?? null,
        itemId: target.itemId,
        lotId: target.lotId,
        qty,
        uomId: target.uomId,
        workerNo: worker.workerNo,
        idempotencyKey: keyFor(
          `in:${String(order.workOrderId)}:${String(target.lotId)}:${String(qty)}`,
        ),
      });
    } catch (cause) {
      failed(cause, t.result.failed, [target.lotNo]);
      return false;
    }
    attempt.current = null;
    signal('confirm');
    setLast({ target, materialConsumptionId: made.materialConsumptionId, qty });
    setBanner({
      variant: 'success',
      title: t.result.done(amountOf(qty, target.uomCode)),
      lines: [t.result.lot(target.itemCode, target.lotNo), ...notes],
    });
    return true;
  };

  const confirmMold = async (mold: Mold, workOrderId: number, workerNo: string): Promise<void> => {
    const workSessionId = session?.workSessionId ?? null;
    if (workSessionId === null) {
      reject(t.mold.failed, [mold.moldCode]);
      return;
    }
    try {
      await confirmMoldOnServer.mutateAsync({
        workOrderId,
        workSessionId,
        moldId: mold.moldId,
        workerNo,
        idempotencyKey: keyFor(`mold:${String(workSessionId)}:${String(mold.moldId)}`),
      });
    } catch (cause) {
      failed(cause, t.mold.failed, [mold.moldCode]);
      return;
    }
    attempt.current = null;
    signal('confirm');
    setBanner({
      variant: 'success',
      title: t.mold.confirmed(mold.moldCode),
      lines: isShotCountExceeded(mold) ? [t.mold.shotCountExceeded] : [],
    });
  };

  const otherMoldOf = async (code: string): Promise<Mold | null> => {
    try {
      return moldOfCode(await searchMolds(code), code);
    } catch (cause) {
      if (isNetworkFailure(cause)) throw cause;
      return null;
    }
  };

  const scanLot = async (code: string): Promise<void> => {
    if (order === null) return;
    if (worker === null) {
      reject(t.order.needWorker);
      return;
    }
    if (offline || notStarted) {
      playErrorTone();
      return;
    }
    setDraft(null);
    setPadOpen(false);
    setLast(null);
    const mold = plannedMold.data;
    if (mold !== undefined && isMoldCode(mold, code)) {
      await confirmMold(mold, order.workOrderId, worker.workerNo);
      return;
    }
    setChecking(true);
    try {
      const lot = await findLot(client, code, true);
      if (lot === null) {
        if (mold === undefined) {
          reject(t.result.notFound(code));
          return;
        }
        const other = await otherMoldOf(code);
        if (other === null) reject(t.mold.notFound(code));
        else reject(t.mold.other, [t.mold.planned(mold.moldCode), t.mold.scanned(other.moldCode)]);
        return;
      }
      const check = await checkInput(order.workOrderId, lot.lotId);
      if (!check.accepted) {
        const reason = check.message?.trim() ?? '';
        reject(reason === '' ? t.result.rejected : reason, [lot.lotNo]);
        return;
      }
      const current = await freshBoard(order.workOrderId);
      const issued = current.issuedLots.find((each) => each.lotId === lot.lotId);
      const target: Target = {
        lotId: lot.lotId,
        lotNo: lot.lotNo,
        itemId: lot.itemId,
        itemCode:
          issued?.itemCode ??
          current.requirements.find((each) => each.itemId === lot.itemId)?.itemCode ??
          '',
        uomId: lot.uomId,
        uomCode: check.uomCode ?? issued?.uomCode ?? uomLabelOf(uoms.data, lot.uomId),
      };
      const qty = scannedQtyOf(lot, check.remainingQty, usedOnLot(current.consumptions, lot.lotId));
      if (qty.kind === 'used') {
        signal('warn');
        setBanner({ variant: 'info', title: t.result.already, lines: [lot.lotNo] });
        return;
      }
      if (qty.kind === 'unknown') {
        signal('warn');
        setBanner(null);
        setDraft({ target, qty: '', replaces: null });
        setPadOpen(true);
        return;
      }
      const earlier = check.earlierStock;
      await record(
        target,
        qty.qty,
        earlier === undefined
          ? []
          : [
              t.result.earlier(
                earlier.receivedDate,
                amountOf(earlier.remainingQty, earlier.uomCode),
              ),
            ],
      );
    } catch (cause) {
      failed(cause, t.result.failed, [code]);
    } finally {
      setChecking(false);
    }
  };

  const cancelOne = (materialConsumptionId: number, reasonCode: CancelReason) => {
    if (order === null || worker === null) return Promise.reject(new Error('worker'));
    return cancelInput.mutateAsync({
      workOrderId: order.workOrderId,
      materialConsumptionId,
      reasonCode,
      workerNo: worker.workerNo,
      idempotencyKey: keyFor(`cancel:${String(materialConsumptionId)}`),
    });
  };

  const undoLast = async (): Promise<void> => {
    if (last === null || offline) return;
    try {
      await cancelOne(last.materialConsumptionId, 'WRONG_LOT');
    } catch (cause) {
      failed(cause, t.result.cancelFailed, [last.target.lotNo]);
      return;
    }
    attempt.current = null;
    setLast(null);
    setBanner({
      variant: 'info',
      title: t.result.cancelled(last.target.itemCode),
      lines: [last.target.lotNo],
    });
  };

  const saveDraft = async (): Promise<void> => {
    if (draft === null || offline) return;
    const qty = parseQty(draft.qty);
    if (qty === null) return;
    const { target, replaces } = draft;
    if (replaces !== null) {
      if (qty === replaces.qty) {
        setDraft(null);
        setPadOpen(false);
        return;
      }
      try {
        await cancelOne(replaces.materialConsumptionId, 'WRONG_QTY');
      } catch (cause) {
        failed(cause, t.result.cancelFailed, [target.lotNo]);
        return;
      }
      attempt.current = null;
      setLast(null);
    }
    setDraft(null);
    setPadOpen(false);
    const saved = await record(target, qty, []);
    if (!saved && replaces !== null) {
      setBanner((before) => ({
        variant: 'error',
        title: t.result.changeFailed,
        lines: before === null ? [target.lotNo] : [before.title, ...before.lines],
      }));
    }
  };

  const cancelRecords = async (records: InputRecord[]): Promise<void> => {
    const row = cancelRow;
    if (row === null || offline) return;
    for (const one of records) {
      try {
        await cancelOne(one.materialConsumptionId, 'WRONG_LOT');
      } catch (cause) {
        setCancelRow(null);
        failed(cause, t.result.cancelFailed, [one.lotNo]);
        return;
      }
      attempt.current = null;
    }
    if (records.some((one) => one.materialConsumptionId === last?.materialConsumptionId))
      setLast(null);
    setCancelRow(null);
    setBanner({
      variant: 'info',
      title: t.result.cancelled(row.itemCode),
      lines: records.map((one) => one.lotNo),
    });
  };

  const scanField = useScanField({
    onScan: useScanQueue((value: string) => {
      const code = value.trim();
      if (code === '') return undefined;
      if (order === null) {
        scanEquipment(code);
        return undefined;
      }
      return scanLot(code);
    }),
  });

  if (order === null) {
    return (
      <div className="minput">
        <OrderList
          orders={orders}
          equipmentField={scanField}
          filter={filter}
          onFilter={(next) => {
            setFilter(next);
            setNotice(null);
          }}
          notice={notice}
          onShowAll={() => {
            setFilter(NO_FILTER);
            setNotice(null);
          }}
          onOpen={open}
        />
      </div>
    );
  }

  const rows = board.data === undefined ? [] : toNeedRows(board.data);
  const moldDone =
    session?.moldConfirmed === true || (detail.isSuccess && !needsMoldScan(detail.data));
  const moldLine: MoldLine | null =
    plannedMold.data === undefined || detail.isPending
      ? null
      : { code: plannedMold.data.moldCode, name: plannedMold.data.moldName, done: moldDone };
  const draftQty = draft === null ? null : parseQty(draft.qty);

  return (
    <div
      className={[
        'minput',
        draft === null ? '' : 'with-bottom-action-bar',
        draft !== null && padOpen ? 'docked-pad-open' : '',
      ]
        .filter((name) => name !== '')
        .join(' ')}
    >
      <TaskHeader
        fields={[]}
        progress={{ done: rows.filter((row) => row.state === 'done').length, total: rows.length }}
      >
        <p className="minput__head-sub">{equipmentNameOf(order)}</p>
        <FitName
          className="minput__head-wo"
          text={order.workOrderNo}
          min={12}
          lines={1}
          whole
          plain
        />
        <p className="minput__head-item">
          <b>{order.itemCode ?? ''}</b> {order.itemName ?? ''}
        </p>
        {itemSpec.data === undefined || itemSpec.data === '' ? null : (
          <p className="minput__head-sub">{itemSpec.data}</p>
        )}
      </TaskHeader>

      {notStarted ? (
        <AlertBanner variant="warning" title={t.order.notStartedTitle}>
          {t.order.notStartedBody}
        </AlertBanner>
      ) : null}
      {offline ? (
        <AlertBanner variant="error" title={t.order.offlineTitle}>
          {t.order.offlineBody}
        </AlertBanner>
      ) : null}

      <ScanZone
        field={scanField}
        label={moldLine === null || moldLine.done ? t.order.scan : t.order.scanWithMold}
        prompt={t.order.scanSub}
      />
      {checking ? <p role="status">{t.order.checking}</p> : null}

      {banner === null || draft !== null ? null : (
        <AlertBanner variant={banner.variant} title={banner.title}>
          {[...new Set(banner.lines)].map((line) => (
            <p key={line} className="minput__note">
              {line}
            </p>
          ))}
          {last === null || banner.variant !== 'success' ? null : (
            <div className="minput__last">
              <Button
                variant="outlined"
                size="lg"
                disabled={busy || offline}
                onClick={() => {
                  setDraft({ target: last.target, qty: String(last.qty), replaces: last });
                  setPadOpen(true);
                }}
              >
                {t.result.edit}
              </Button>
              <Button
                variant="outlined"
                size="lg"
                disabled={busy || offline}
                onClick={() => {
                  void undoLast();
                }}
              >
                {t.result.undo}
              </Button>
            </div>
          )}
        </AlertBanner>
      )}

      {draft === null ? null : (
        <QtyPanel
          id={QTY_FIELD_ID}
          label={t.qty.label}
          value={draft.qty}
          unit={draft.target.uomCode}
          status={
            <>
              <span className="minput__draft-lot">{draft.target.lotNo}</span>
              <LotUnit after unit={unitOf(draft.target)} />
            </>
          }
          onChange={(value) => {
            setDraft({ ...draft, qty: value });
          }}
          onFocus={() => {
            setPadOpen(true);
          }}
          {...(draft.qty !== '' && draftQty === null ? { error: t.qty.invalid } : {})}
          {...(draft.qty === '' ? { note: t.result.qtyUnknown } : {})}
        />
      )}

      {moldLine === null ? null : <MoldTable mold={moldLine} />}

      {board.isPending ? <p role="status">{t.order.loading}</p> : null}
      {board.isError ? (
        <FailureBanner variant="error" title={failureText(board.error, t.order.loadFailed)} />
      ) : null}
      {board.isSuccess && rows.length === 0 ? <EmptyList compact text={t.table.none} /> : null}
      {rows.length === 0 ? null : (
        <NeedTable
          rows={rows}
          cancelLocked={busy || offline}
          onCancel={(row) => {
            setChosen(
              new Set(
                row.cancellable.length === 1
                  ? row.cancellable.map((one) => one.materialConsumptionId)
                  : [],
              ),
            );
            setCancelRow(row);
          }}
        />
      )}

      {draft === null ? null : (
        <BottomActionBar
          secondary={{
            label: t.qty.back,
            onClick: () => {
              setDraft(null);
              setPadOpen(false);
            },
          }}
          primary={{
            label: t.qty.save,
            disabled: draftQty === null || busy || offline,
            busy: recordInput.isPending || cancelInput.isPending,
            onClick: () => {
              void saveDraft();
            },
          }}
        />
      )}

      {draft === null || !padOpen ? null : (
        <DockedNumberPad
          head={t.qty.padHead(draft.target.itemCode)}
          fieldId={QTY_FIELD_ID}
          value={draft.qty}
          onChange={(value) => {
            setDraft({ ...draft, qty: value });
          }}
          onClose={() => {
            setPadOpen(false);
          }}
          allowDecimal
          replaceOnFirstKey
        />
      )}

      <CancelDialog
        row={cancelRow}
        chosen={chosen}
        busy={cancelInput.isPending}
        onToggle={(id) => {
          setChosen((before) => {
            const next = new Set(before);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
          });
        }}
        onClose={() => {
          setCancelRow(null);
        }}
        onProceed={(records) => {
          void cancelRecords(records);
        }}
      />
    </div>
  );
};
