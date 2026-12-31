import { createIdempotencyKey } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useRef, useState } from 'react';

import { plantToday } from '../../patterns/plant-time';
import { formatBaseQty } from '../../patterns/package-qty';
import { useHoldWarehouse } from '../../patterns/pop-warehouse-hold';
import { toApiError } from '../../patterns/request';
import { useUomCodes } from '../pop-stock-inquiry/queries';
import {
  checkedPacksOf,
  findScanned,
  isOutcomeUnknown,
  packNameOf,
  packsOf,
  refusalOf,
  scannedOf,
  toIssueBody,
  type Pack,
  type ScanSets,
} from './model';
import { usePostIssue, useProductionIssueType, useScanOrders, type IssueAttempt } from './queries';

const t = messages.popScanIssue;
const bags = messages.materialPicking.bags;

const NO_SCANS: ScanSets = new Map();

export interface ScanNotice {
  tone: 'info' | 'ok' | 'warn' | 'bad';
  text: string;
}

const READY: ScanNotice = { tone: 'info', text: t.ready };

export const useScanIssue = (warehouseId: number, workerNo: string | null) => {
  const orders = useScanOrders(warehouseId);
  const issueType = useProductionIssueType();
  const post = usePostIssue();
  const uomOf = useUomCodes();
  const [scans, setScans] = useState(NO_SCANS);
  const latestScans = useRef(scans);
  const [chosenId, setChosenId] = useState<number | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [notice, setNotice] = useState<ScanNotice | null>(null);
  const [unsettled, setUnsettled] = useState<IssueAttempt | null>(null);
  const [isAsking, setAsking] = useState(false);
  const scanRound = useRef(0);

  const current = orders.open.find((each) => each.pickingOrder.pickingOrderId === chosenId);
  const packs = current === undefined ? [] : packsOf(current);
  const scanned = scannedOf(scans, chosenId ?? 0);
  const checked = checkedPacksOf(packs, scanned);
  const left = packs.filter((pack) => !scanned.has(pack.key));
  const isBusy = post.isPending;

  useHoldWarehouse('running', isBusy || unsettled !== null);

  const rows = orders.open.map((detail) => {
    const own = packsOf(detail);
    const orderId = detail.pickingOrder.pickingOrderId;

    return {
      order: detail.pickingOrder,
      total: own.length,
      done: checkedPacksOf(own, scannedOf(scans, orderId)).length,
    };
  });

  useHoldWarehouse(
    'unsaved',
    rows.some(({ done }) => done > 0),
  );

  const changeScans = (next: ScanSets): void => {
    latestScans.current = next;
    setScans(next);
  };

  const changeScanned = (orderId: number, change: (keys: Set<string>) => void): void => {
    const keys = new Set(scannedOf(latestScans.current, orderId));

    change(keys);
    changeScans(new Map(latestScans.current).set(orderId, keys));
  };

  const idleNotice: ScanNotice =
    issueType.isError || issueType.data === null ? { tone: 'bad', text: t.noIssueType } : READY;

  const packTextOf = (pack: Pack): string =>
    [
      pack.line.itemName ?? pack.line.itemCode ?? '',
      packNameOf(pack) ?? t.whole,
      formatBaseQty(pack.qty, uomOf(pack.line.uomId)),
    ].join(' ');

  const scan = async (text: string): Promise<void> => {
    const code = text.trim();

    if (code === '' || isBusy || isAsking) return;
    if (unsettled !== null) {
      setNotice({ tone: 'bad', text: t.unknown });
      return;
    }

    scanRound.current += 1;
    const round = scanRound.current;
    let found = findScanned(code, orders.all, latestScans.current, chosenId);

    if (found.kind !== 'ok' && found.kind !== 'again' && found.kind !== 'several') {
      try {
        found = findScanned(code, await orders.readLatest(), latestScans.current, chosenId);
      } catch {
        if (scanRound.current === round) setNotice({ tone: 'bad', text: t.lookupFailed });
        return;
      }
    }

    if (found.kind === 'ok' || found.kind === 'again') {
      const { kind, orderId, packs: hit } = found;
      const what = hit.map(packTextOf).join(', ');

      if (kind === 'ok') {
        changeScanned(orderId, (keys) => {
          hit.forEach(({ key }) => keys.add(key));
        });
      }
      setChosenId(orderId);
      setCursor(hit[0]?.key ?? null);
      setNotice(
        kind === 'ok'
          ? { tone: 'ok', text: t.scanned(what) }
          : { tone: 'warn', text: t.again(what) },
      );
      return;
    }

    setNotice({
      tone: 'bad',
      text:
        found.kind === 'unpicked' || found.kind === 'several' ? t[found.kind] : bags[found.kind],
    });
  };

  const send = async (attempt: IssueAttempt): Promise<void> => {
    setAsking(false);
    try {
      const { goodsIssue } = await post.mutateAsync(attempt);

      setUnsettled(null);
      changeScanned(attempt.orderId, (keys) => {
        keys.clear();
      });
      setNotice({
        tone: 'ok',
        text: t.issued(attempt.body.lines.length, goodsIssue.goodsIssueNo),
      });
    } catch (error) {
      const apiError = toApiError(error);

      if (isOutcomeUnknown(apiError)) {
        setUnsettled(attempt);
        setNotice({ tone: 'bad', text: t.unknown });
        return;
      }
      setUnsettled(null);
      setNotice({ tone: 'bad', text: t.failed(refusalOf(apiError) ?? t.failedReason) });
      orders.refetch();
    }
  };

  const canIssue =
    workerNo !== null &&
    !isBusy &&
    (unsettled !== null || (current !== undefined && checked.length > 0 && issueType.data != null));

  const confirm = (): void => {
    if (!canIssue) return;
    if (unsettled !== null) {
      void send(unsettled);
      return;
    }
    if (current === undefined || issueType.data == null) return;
    void send({
      orderId: current.pickingOrder.pickingOrderId,
      idempotencyKey: createIdempotencyKey(),
      workerNo,
      body: toIssueBody(current, checked, issueType.data, plantToday(), new Date()),
    });
  };

  return {
    orders,
    rows,
    chosenId: current === undefined ? null : chosenId,
    choose: (orderId: number): void => {
      setChosenId(orderId);
      setCursor(null);
    },
    cursor,
    packs,
    scanned,
    checked,
    left,
    uncheck: (key: string): void => {
      if (chosenId === null || isBusy || unsettled !== null) return;
      changeScanned(chosenId, (keys) => {
        keys.delete(key);
      });
      setNotice(null);
    },
    uomOf,
    notice: notice ?? idleNotice,
    closeNotice:
      notice === null || isBusy || unsettled !== null
        ? null
        : (): void => {
            setNotice(null);
          },
    scan,
    isBusy,
    isUnsettled: unsettled !== null,
    canIssue,
    isAsking,
    keepScanning: (): void => {
      setAsking(false);
    },
    request: (): void => {
      if (!canIssue) return;
      if (unsettled === null && left.length > 0) setAsking(true);
      else confirm();
    },
    confirm,
  };
};
