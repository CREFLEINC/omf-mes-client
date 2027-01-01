import type { PickingIssueScan, PickingIssueScanBody } from '@omf-mes/api-client';
import { useEffect, useRef } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { useServerReachable } from '../../patterns/online-status';
import { bagKeyOf, type Bag } from './bags';
import { cartKeyOf, type IssueCart } from './cart';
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
  const { client } = useApiClient();
  const reachable = useServerReachable();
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
      void client
        .PUT('/logistics/picking-orders/{pickingOrderId}/my-issue-scans', {
          params: { path: { pickingOrderId }, header: { 'X-Worker-No': workerNo } },
          body: JSON.parse(content) as PickingIssueScanBody,
        })
        .catch(() => undefined);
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
  }, [active, client, content, isEmpty, pickingOrderId, workerNo]);

  useEffect(
    () => () => {
      unsent.current?.();
    },
    [pickingOrderId, workerNo],
  );
};
