import { createIdempotencyKey } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useRef, useState } from 'react';

import { plantToday } from '../../patterns/plant-time';
import { formatBaseQty } from '../../patterns/package-qty';
import { useHoldWarehouse } from '../../patterns/pop-warehouse-hold';
import { toApiError } from '../../patterns/request';
import { useUomCodes } from '../pop-stock-inquiry/queries';
import {
  cartIdOfLabel,
  checkedUnitsOf,
  countOf,
  findScanned,
  isOutcomeUnknown,
  packNameOf,
  refusalOf,
  scannedOf,
  toCartIssueBody,
  toIssueBody,
  unitsOf,
  type ScanSets,
  type Unit,
} from './model';
import {
  usePostIssue,
  useProductionIssueType,
  useReadCart,
  useScanOrders,
  type IssueAttempt,
  type IssueStep,
} from './queries';

const t = messages.popScanIssue;
const bags = messages.materialPicking.bags;

export const countTextOf = (units: readonly Unit[]): string => {
  const { carts, packs } = countOf(units);

  return t.count(carts, packs);
};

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
  const readCart = useReadCart();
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
  const units = current === undefined ? [] : unitsOf(current);
  const scanned = scannedOf(scans, chosenId ?? 0);
  const checked = checkedUnitsOf(units, scanned);
  const left = units.filter((unit) => !scanned.has(unit.key));
  const needsIssueType = countOf(checked).packs > 0;
  const isBusy = post.isPending;

  useHoldWarehouse('running', isBusy || unsettled !== null);

  const rows = orders.open.map((detail) => {
    const own = unitsOf(detail);
    const orderId = detail.pickingOrder.pickingOrderId;

    return {
      order: detail.pickingOrder,
      total: own.length,
      done: checkedUnitsOf(own, scannedOf(scans, orderId)).length,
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

  const unitTextOf = ({ cart, line, packs, qty }: Unit): string => {
    const [pack] = packs;

    return [
      ...(cart === null ? [] : [t.cart(cart.cartNo)]),
      line.itemName ?? line.itemCode ?? '',
      ...(cart === null && pack !== undefined ? [packNameOf(pack) ?? t.whole] : []),
      formatBaseQty(qty, uomOf(line.uomId)),
    ].join(' ');
  };

  const explainCart = async (cartId: number): Promise<string> => {
    const { statusCode } = await readCart(cartId);

    return statusCode === 'ISSUED'
      ? t.cartIssued
      : statusCode === 'VOIDED'
        ? t.cartVoided
        : t.cartOther;
  };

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
      const { kind, orderId, units: hit } = found;
      const what = hit.map(unitTextOf).join(', ');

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

    const cartId = cartIdOfLabel(code);

    if (cartId !== null) {
      const reason = await explainCart(cartId).catch(() => t.cartLookupFailed);

      if (scanRound.current === round) setNotice({ tone: 'bad', text: reason });
      return;
    }

    setNotice({
      tone: 'bad',
      text:
        found.kind === 'unpicked' || found.kind === 'several' || found.kind === 'inCart'
          ? t[found.kind]
          : bags[found.kind],
    });
  };

  const send = async (attempt: IssueAttempt): Promise<void> => {
    setAsking(false);
    const { issuedUnits, issueNos, rest, error } = await post.mutateAsync(attempt);
    const issued =
      issuedUnits.length === 0 ? '' : t.issued(countTextOf(issuedUnits), issueNos.join(', '));

    changeScanned(attempt.orderId, (keys) => {
      issuedUnits.forEach(({ key }) => keys.delete(key));
    });
    if (error === null) {
      setUnsettled(null);
      setNotice({ tone: 'ok', text: issued });
      return;
    }

    const apiError = toApiError(error);
    const isUnknown = isOutcomeUnknown(apiError);
    const failure = isUnknown ? t.unknown : t.failed(refusalOf(apiError) ?? t.failedReason);
    const what = issued === '' ? '' : `${countTextOf(rest.flatMap(({ units: own }) => own))}: `;

    setUnsettled(isUnknown ? { ...attempt, steps: rest } : null);
    setNotice({ tone: 'bad', text: `${issued} ${what}${failure}`.trim() });
  };

  const canIssue =
    workerNo !== null &&
    !isBusy &&
    (unsettled !== null ||
      (current !== undefined && checked.length > 0 && (!needsIssueType || issueType.data != null)));

  const confirm = (): void => {
    if (!canIssue) return;
    if (unsettled !== null) {
      void send(unsettled);
      return;
    }
    if (current === undefined) return;

    const now = new Date();
    const carts = checked.filter(({ cart }) => cart !== null);
    const loose = checked.filter(({ cart }) => cart === null);
    const steps: IssueStep[] = [];

    if (carts.length > 0) {
      steps.push({
        kind: 'cart',
        idempotencyKey: createIdempotencyKey(),
        units: carts,
        body: toCartIssueBody(
          carts.flatMap(({ cart }) => (cart === null ? [] : [cart])),
          plantToday(),
          now,
        ),
      });
    }
    if (loose.length > 0) {
      if (issueType.data == null) return;
      steps.push({
        kind: 'pack',
        idempotencyKey: createIdempotencyKey(),
        units: loose,
        body: toIssueBody(
          current,
          loose.flatMap(({ packs }) => packs),
          issueType.data,
          plantToday(),
          now,
        ),
      });
    }
    void send({ orderId: current.pickingOrder.pickingOrderId, workerNo, steps });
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
    units,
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
