import { AlertBanner, Icon, IconButton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useRef, useState } from 'react';

import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { FitName } from '../../patterns/fit-name';
import { createIdempotencyKey } from '../../patterns/outbox';
import { plantShortDateTime } from '../../patterns/plant-time';
import { toApiError } from '../../patterns/request';
import { ResultHead } from '../../patterns/result-head';
import { signal } from '../../patterns/scan-feedback';
import { useScanQueue } from '../../patterns/scan-queue';
import { ScanZone } from '../../patterns/scan-zone';
import { useScreenTitle } from '../../patterns/screen-title';
import { TaskHeader } from '../../patterns/task-header';
import { useScanField } from '../../patterns/use-scan-field';
import { useWorkerSession } from '../../patterns/worker-session';
import { confirmFailureOf, lotOf, roleOf, type SplitRole } from './confirm';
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
        {split === null ? null : (
          <TaskHeader
            fields={[
              { label: t.head.item, value: split.item.itemCode, strong: true },
              { label: t.head.itemName, value: split.item.itemName, caption: true },
              {
                label: t.head.split,
                value: `${plantShortDateTime(split.splitAt)} · ${split.location.locationCode}`,
              },
            ]}
            progress={{ done: confirmed ? 2 : scanned === null ? 0 : 1, total: 2 }}
          />
        )}
        <ScanZone
          field={scanField}
          label={t.scan.label}
          prompt={t.scan.hint}
          standby={isSettled}
          tools={
            <IconButton
              icon={scanField.manual ? 'keyboard_return' : 'keyboard'}
              size="lg"
              aria-label={scanField.manual ? t.scan.manualSubmit : t.scan.manualLabel}
              onClick={scanField.manual ? scanField.submitManual : scanField.openManual}
            />
          }
        />
        <div role="status" className="split-confirm__status">
          {find.isPending ? <p>{t.scan.looking(find.variables)}</p> : null}
          {confirm.isPending ? <p>{t.scan.confirming}</p> : null}
        </div>
        {notice === null ? null : <NoticeView notice={notice} />}
        {split === null ? null : (
          <PairTable split={split} scanned={scanned} confirmed={confirmed} />
        )}
      </div>
      {bar}
    </div>
  );
};

const qtyText = (qty: number, uomCode: string): string => `${String(qty)} ${uomCode}`;

const NoticeView = ({ notice }: { notice: Notice }) => {
  const n = t.notice;
  const p = t.pair;

  switch (notice.kind) {
    case 'half':
      return (
        <section className="last-scan">
          <p className="last-scan__bar">
            <Icon name="check" size={20} />
            <span>{`${notice.scanned === 'child' ? p.child : p.parent} ${p.scanned}`}</span>
          </p>
          <div className="last-scan__body">
            <p className="split-confirm__next">
              {notice.scanned === 'child' ? n.needParentTitle : n.needChildTitle}
            </p>
          </div>
        </section>
      );
    case 'done':
      return <ResultHead tone="success" title={n.doneTitle} description={n.done} />;
    case 'already':
      return (
        <ResultHead
          tone="success"
          title={n.alreadyTitle}
          description={
            notice.split?.confirmedAt == null
              ? n.alreadyNoDetail
              : n.already(
                  plantShortDateTime(notice.split.confirmedAt),
                  notice.split.confirmedWorkerNo,
                )
          }
        />
      );
    case 'wrong':
      return (
        <AlertBanner variant="error" title={n.wrongTitle}>
          <span data-full-lot={notice.lotNo}>{n.wrong(notice.lotNo)}</span>
        </AlertBanner>
      );
    case 'none':
      return (
        <AlertBanner variant="error" title={n.noneTitle}>
          <span data-full-lot={notice.lotNo}>{n.none(notice.lotNo)}</span>
        </AlertBanner>
      );
    case 'offline':
      return (
        <AlertBanner variant="warning" title={n.offlineTitle}>
          {n.offline}
        </AlertBanner>
      );
    case 'failed':
      return (
        <AlertBanner variant="error" title={n.failedTitle}>
          {n.failed}
        </AlertBanner>
      );
  }
};

const PairTable = ({
  split,
  scanned,
  confirmed,
}: {
  split: ProductLotSplit;
  scanned: SplitRole | null;
  confirmed: boolean;
}) => {
  const p = t.pair;
  const uom = split.item.uomCode;
  const slots: { role: SplitRole; label: string }[] = [
    { role: 'parent', label: p.parent },
    { role: 'child', label: p.child },
  ];

  return (
    <div className="split-confirm__box">
      <table className="split-confirm__table" aria-label={p.label}>
        <colgroup>
          <col className="split-confirm__col-mark" />
          <col className="split-confirm__col-role" />
          <col />
          <col className="split-confirm__col-qty" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">
              <span className="split-confirm__hidden">{p.columns.state}</span>
            </th>
            <th scope="col">{p.columns.role}</th>
            <th scope="col">{p.columns.lot}</th>
            <th scope="col" className="split-confirm__num">
              {p.columns.qty}
            </th>
          </tr>
        </thead>
        <tbody>
          {slots.map(({ role, label }) => {
            const lot = lotOf(split, role);
            const isDone = confirmed || scanned === role;

            return (
              <tr
                key={role}
                data-done={isDone ? 'true' : 'false'}
                aria-label={`${label} ${isDone ? p.scanned : p.waiting}`}
              >
                <td className="split-confirm__mark">
                  <span role="img" aria-label={isDone ? p.scanned : p.waiting}>
                    <Icon name={isDone ? 'check' : 'inventory_2'} size={18} />
                  </span>
                </td>
                <td>{label}</td>
                <td className="split-confirm__no">
                  <FitName lotNo={lot.lotNo} text={lot.lotNo} min={9} lines={1} whole plain />
                </td>
                <td className="split-confirm__num">{qtyText(lot.qty, uom)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
