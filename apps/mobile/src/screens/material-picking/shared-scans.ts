import type { PickingIssueScan, PickingIssueScanBody } from '@omf-mes/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { useServerReachable } from '../../patterns/online-status';
import { bagKeyOf, type Bag } from './bags';
import { cartKeyOf, type IssueCart } from './cart';
import { pickingKeys } from './queries';
import type { KeysByOrder } from './scanned-bags';
import { thisTerminalId } from './shared-zones';

export const SCANS_SEND_DELAY_MS = 1_000;
export const SCANS_RESEND_MS = 180_000;

const keysOf = (scans: readonly PickingIssueScan[]): ReadonlySet<string> =>
  new Set(
    scans.flatMap(({ lots, pickingCartIds }) => [
      ...lots.map(({ pickingLineId, lotId }) => bagKeyOf(pickingLineId, lotId)),
      ...pickingCartIds.map(cartKeyOf),
    ]),
  );

export const scansOfOthers = (scans: readonly PickingIssueScan[]): ReadonlySet<string> => {
  const mine = thisTerminalId();

  return keysOf(scans.filter((each) => each.terminalId !== mine));
};

export const scansToRestore = (
  scans: readonly PickingIssueScan[],
  workerNo: string | null,
): ReadonlySet<string> => {
  const mine = thisTerminalId();

  return keysOf(scans.filter((each) => each.terminalId === mine && each.workerNo === workerNo));
};

export const scanBodyOf = (
  bags: readonly Bag[],
  carts: readonly IssueCart[],
): PickingIssueScanBody => ({
  lots: bags.map(({ line, lot }) => ({ pickingLineId: line.pickingLineId, lotId: lot.lotId })),
  pickingCartIds: carts.map((cart) => cart.id),
});

export const scanBodyOfKeys = (keys: ReadonlySet<string>): PickingIssueScanBody => {
  const body: PickingIssueScanBody = { lots: [], pickingCartIds: [] };

  for (const key of keys) {
    const [owner, id] = key.split(':');
    if (owner === 'cart') body.pickingCartIds.push(Number(id));
    else body.lots.push({ pickingLineId: Number(owner), lotId: Number(id) });
  }

  return body;
};

const useSendScans = () => {
  const { client } = useApiClient();

  return useCallback(
    (pickingOrderId: number, workerNo: string, body: PickingIssueScanBody): Promise<unknown> =>
      client
        .PUT('/logistics/picking-orders/{pickingOrderId}/my-issue-scans', {
          params: { path: { pickingOrderId }, header: { 'X-Worker-No': workerNo } },
          body,
        })
        .catch(() => undefined),
    [client],
  );
};

export const useKeepScansShared = (openOrderId: number | null, workerNo: string | null): void => {
  const queryClient = useQueryClient();
  const sendScans = useSendScans();
  const reachable = useServerReachable();
  const openOrder = useRef(openOrderId);
  openOrder.current = openOrderId;

  useEffect(() => {
    if (!reachable || workerNo === null) return;

    const resend = async () => {
      const kept = queryClient.getQueryData<KeysByOrder>(pickingKeys.scannedBags(workerNo));
      const closed = [...(kept ?? [])].filter(
        ([orderId, keys]) => orderId !== openOrder.current && keys.size > 0,
      );
      if (closed.length === 0 || document.visibilityState === 'hidden') return;

      await Promise.all(
        closed.map(([orderId, keys]) => sendScans(orderId, workerNo, scanBodyOfKeys(keys))),
      );
      await queryClient.invalidateQueries({ queryKey: pickingKeys.waitingOrders() });
    };

    void resend();
    const timer = window.setInterval(() => void resend(), SCANS_RESEND_MS);

    return () => {
      window.clearInterval(timer);
    };
  }, [queryClient, reachable, sendScans, workerNo]);
};

interface ShareScansOptions {
  pickingOrderId: number | null;
  workerNo: string | null;
  body: PickingIssueScanBody;
  ready: boolean;
  scans: readonly PickingIssueScan[];
}

export const useShareScans = ({
  pickingOrderId,
  workerNo,
  body,
  ready,
  scans,
}: ShareScansOptions): void => {
  const queryClient = useQueryClient();
  const sendScans = useSendScans();
  const reachable = useServerReachable();
  const openOrder = useRef(pickingOrderId);
  openOrder.current = pickingOrderId;
  const unsent = useRef<(() => void) | null>(null);
  const mine = thisTerminalId();
  const isEmpty = body.lots.length === 0 && body.pickingCartIds.length === 0;
  const leftOnServer = scans.some((each) => each.terminalId === mine);
  const content = JSON.stringify(body);
  const active = ready && reachable && (!isEmpty || leftOnServer);

  useEffect(() => {
    if (!active || pickingOrderId === null || workerNo === null) return;

    const send = () => {
      unsent.current = null;
      void sendScans(pickingOrderId, workerNo, JSON.parse(content) as PickingIssueScanBody).then(
        () => {
          if (openOrder.current === pickingOrderId) return;
          void queryClient.invalidateQueries({ queryKey: pickingKeys.waitingOrders() });
        },
      );
    };
    const resend = () => {
      if (document.visibilityState !== 'hidden') send();
    };

    unsent.current = send;
    const delay = window.setTimeout(send, SCANS_SEND_DELAY_MS);
    const timer = isEmpty ? undefined : window.setInterval(resend, SCANS_RESEND_MS);

    return () => {
      window.clearTimeout(delay);
      window.clearInterval(timer);
    };
  }, [active, content, isEmpty, pickingOrderId, queryClient, sendScans, workerNo]);

  useEffect(
    () => () => {
      unsent.current?.();
    },
    [pickingOrderId, workerNo],
  );
};
