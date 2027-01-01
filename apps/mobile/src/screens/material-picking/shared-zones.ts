import type { PickingZoneSelection } from '@omf-mes/api-client';
import { useEffect } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { currentDeviceToken } from '../../patterns/device-token';
import { useServerReachable } from '../../patterns/online-status';
import { readTerminalIdFromToken } from '../../patterns/token-claims';

export const ZONES_RESEND_MS = 180_000;

export const thisTerminalId = (): number | null => {
  const token = currentDeviceToken();

  return token === null ? null : readTerminalIdFromToken(token);
};

export const zonesOfOthers = (selections: readonly PickingZoneSelection[]): ReadonlySet<string> => {
  const mine = thisTerminalId();

  return new Set(
    selections.filter((each) => each.terminalId !== mine).flatMap((each) => each.zones),
  );
};

interface ShareZonesOptions {
  pickingOrderId: number | null;
  workerNo: string | null;
  zones: ReadonlySet<string>;
  ready: boolean;
  selections: readonly PickingZoneSelection[];
}

export const useShareZones = ({
  pickingOrderId,
  workerNo,
  zones,
  ready,
  selections,
}: ShareZonesOptions): void => {
  const { client } = useApiClient();
  const reachable = useServerReachable();
  const mine = thisTerminalId();
  const leftOnServer = selections.some((each) => each.terminalId === mine && each.zones.length > 0);
  const names = JSON.stringify([...zones]);
  const active = ready && reachable && (zones.size > 0 || leftOnServer);

  useEffect(() => {
    if (!active || pickingOrderId === null || workerNo === null) return;

    const controller = new AbortController();
    const chosen = JSON.parse(names) as string[];
    const send = () => {
      if (document.visibilityState === 'hidden') return;
      void client
        .PUT('/logistics/picking-orders/{pickingOrderId}/my-zones', {
          params: { path: { pickingOrderId }, header: { 'X-Worker-No': workerNo } },
          body: { zones: chosen },
          signal: controller.signal,
        })
        .catch(() => undefined);
    };

    send();
    if (chosen.length === 0) return;

    const timer = window.setInterval(send, ZONES_RESEND_MS);
    document.addEventListener('visibilitychange', send);

    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', send);
    };
  }, [active, client, names, pickingOrderId, workerNo]);
};
