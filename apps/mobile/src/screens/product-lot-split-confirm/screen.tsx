import { AlertBanner, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useRef, useState } from 'react';

import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { useLocationNameOf } from '../../patterns/locations';
import { createIdempotencyKey } from '../../patterns/outbox';
import { plantShortDateTime } from '../../patterns/plant-time';
import { toApiError } from '../../patterns/request';
import { ResultHead } from '../../patterns/result-head';
import { signal } from '../../patterns/scan-feedback';
import { useScanQueue } from '../../patterns/scan-queue';
import { ScanZone } from '../../patterns/scan-zone';
import { useScreenTitle } from '../../patterns/screen-title';
import { QtyTotal, WorkCard, type WorkStatus } from '../../patterns/work-card';
import { useScanField } from '../../patterns/use-scan-field';
import { useWorkerSession } from '../../patterns/worker-session';
import { confirmFailureOf, roleOf, type SplitRole } from './confirm';
import { PairRows } from './pair-rows';
import { useConfirmSplit, useFindSplit, type ProductLotSplit } from './queries';
import '../../patterns/scan-result.css';
import './screen.css';

const t = messages.productLotSplitConfirm;

type Notice =
  | { kind: 'half'; scanned: SplitRole }
  | { kind: 'done' }
  | { kind: 'wrong'; lotNo: string }
  | { kind: 'already'; split: ProductLotSplit | null }
  | { kind: 'none'; lotNo: string }
  | { kind: 'offline'; retry: () => void }
  | { kind: 'failed' };

export const ProductLotSplitConfirmScreen = () => {
  useScreenTitle(t.title);

  const { worker } = useWorkerSession();
  const find = useFindSplit();
  const confirm = useConfirmSplit();

  const [split, setSplit] = useState<ProductLotSplit | null>(null);
  const [scanned, setScanned] = useState<SplitRole | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const placeNameOf = useLocationNameOf(split === null ? [] : [split.location.locationId]);
  const inFlight = useRef(false);
  const confirmKey = useRef<{ splitId: number; key: string } | null>(null);

  const isSettled = notice?.kind === 'done' || notice?.kind === 'already';
  const inPair = split !== null && scanned !== null && !isSettled;

  const reset = (): void => {
    setSplit(null);
    setScanned(null);
    setNotice(null);
    confirmKey.current = null;
  };

  const keyFor = (target: ProductLotSplit): string => {
    if (confirmKey.current?.splitId !== target.productLotSplitId) {
      confirmKey.current = { splitId: target.productLotSplitId, key: createIdempotencyKey() };
    }
    return confirmKey.current.key;
  };

  const sendConfirm = async (target: ProductLotSplit, lotNo: string): Promise<void> => {
    if (worker === null || inFlight.current) return;

    inFlight.current = true;
    try {
      const result = await confirm.mutateAsync({
        split: target,
        lotIds: [target.parentLot.lotId, target.childLot.lotId],
        workerNo: worker.workerNo,
        idempotencyKey: keyFor(target),
      });
      confirmKey.current = null;
      setSplit(result);
      setNotice({ kind: 'done' });
      signal('confirm');
    } catch (error) {
      const failure = confirmFailureOf(toApiError(error));

      if (failure === 'offline') {
        setNotice({ kind: 'offline', retry: () => void sendConfirm(target, lotNo) });
        signal('reject');
        return;
      }
      confirmKey.current = null;
      if (failure === 'already') {
        setNotice({ kind: 'already', split: null });
        signal('warn');
      } else if (failure === 'wrong') {
        setNotice({ kind: 'wrong', lotNo });
        signal('reject');
      } else {
        setNotice({ kind: 'failed' });
        signal('reject');
      }
    } finally {
      inFlight.current = false;
    }
  };

  const lookup = async (lotNo: string): Promise<void> => {
    if (inFlight.current) return;

    inFlight.current = true;
    reset();
    try {
      const found = await find.mutateAsync(lotNo);
      const role = found === null ? null : roleOf(found, lotNo);

      if (found === null || role === null) {
        setNotice({ kind: 'none', lotNo });
        signal('reject');
      } else if (found.status === 'CONFIRMED') {
        setSplit(found);
        setNotice({ kind: 'already', split: found });
        signal('warn');
      } else {
        setSplit(found);
        setScanned(role);
        setNotice({ kind: 'half', scanned: role });
        signal('confirm');
      }
    } catch (error) {
      if (toApiError(error).kind === 'network') {
        setNotice({ kind: 'offline', retry: () => void lookup(lotNo) });
      } else {
        setNotice({ kind: 'failed' });
      }
      signal('reject');
    } finally {
      inFlight.current = false;
    }
  };

  const accept = async (value: string): Promise<void> => {
    const lotNo = value.trim();
    if (lotNo === '' || worker === null) return;

    if (!inPair) {
      await lookup(lotNo);
      return;
    }

    const role = roleOf(split, lotNo);
    if (role === scanned) {
      if (scanned !== null) setNotice({ kind: 'half', scanned });
      return;
    }
    if (role === null) {
      setNotice({ kind: 'wrong', lotNo });
      signal('reject');
      return;
    }
    await sendConfirm(split, lotNo);
  };

  const scanField = useScanField({ onScan: useScanQueue(accept) });
  const busy = find.isPending || confirm.isPending;

  const bar =
    notice?.kind === 'offline' ? (
      <BottomActionBar primary={{ label: t.actions.retry, onClick: notice.retry, busy }} />
    ) : isSettled ? (
      <BottomActionBar primary={{ label: t.actions.next, onClick: reset }} />
    ) : inPair ? (
      <BottomActionBar secondary={{ label: t.actions.reset, onClick: reset, disabled: busy }} />
    ) : null;
  const confirmed = isSettled || split?.status === 'CONFIRMED';

  return (
    <div className="split-confirm">
      <div className="split-confirm__body">
        <ScanZone
          field={scanField}
          label={t.scan.label}
          prompt={t.scan.hint}
          checking={
            find.isPending
              ? t.scan.looking(find.variables)
              : confirm.isPending
                ? t.scan.confirming
                : null
          }
        />
        {split === null && notice === null ? null : (
          <WorkCard
            label={t.pair.label}
            status={notice === null ? null : statusOf(notice)}
            item={
              split === null
                ? null
                : {
                    code: split.item.itemCode,
                    name: split.item.itemName,
                    place: `${plantShortDateTime(split.splitAt)} · ${placeNameOf(split.location)}`,
                  }
            }
          >
            {split === null ? null : (
              <>
                <QtyTotal
                  progress={{
                    done: String(confirmed ? 2 : scanned === null ? 0 : 1),
                    total: '2',
                    unitName: t.pair.unit,
                  }}
                  idle={false}
                />
                <PairRows split={split} scanned={scanned} confirmed={confirmed} />
              </>
            )}
          </WorkCard>
        )}
      </div>
      {bar}
    </div>
  );
};

const statusOf = (notice: Notice): WorkStatus => {
  const n = t.notice;
  const p = t.pair;

  switch (notice.kind) {
    case 'half':
      return {
        tone: 'success',
        title: `${notice.scanned === 'child' ? p.child : p.parent} ${p.scanned}`,
        details: [notice.scanned === 'child' ? n.needParentTitle : n.needChildTitle],
      };
    case 'done':
      return { tone: 'success', title: n.doneTitle, details: [n.done] };
    case 'already':
      return {
        tone: 'warning',
        title: n.alreadyTitle,
        details: [
          notice.split?.confirmedAt == null
            ? n.alreadyNoDetail
            : n.already(
                plantShortDateTime(notice.split.confirmedAt),
                notice.split.confirmedWorkerNo,
              ),
        ],
      };
    case 'wrong':
      return { tone: 'error', title: n.wrongTitle, details: [n.wrong(notice.lotNo)] };
    case 'none':
      return { tone: 'error', title: n.noneTitle, details: [n.none(notice.lotNo)] };
    case 'offline':
      return { tone: 'warning', title: n.offlineTitle, details: [n.offline] };
    case 'failed':
      return { tone: 'error', title: n.failedTitle, details: [n.failed] };
  }
};
