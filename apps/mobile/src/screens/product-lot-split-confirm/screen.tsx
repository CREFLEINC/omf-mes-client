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

/** 결과 — 한 번에 하나. */
type Notice =
  | { kind: 'half'; scanned: SplitRole }
  | { kind: 'done' }
  | { kind: 'wrong'; lotNo: string }
  | { kind: 'already'; split: ProductLotSplit | null }
  | { kind: 'none'; lotNo: string }
  | { kind: 'offline'; retry: () => void }
  | { kind: 'failed' };

/**
 * `M-04-05` LOT 분리 확인 (PDA · 피처 013 · omf-all-around#303 · 시안 M0405 승인 2026-11-20).
 *
 * 라벨 하나를 스캔하면 그 분리의 원래 · 새 LOT 두 칸이 서고, 남은 한 장을 스캔하면 `:confirm` 한 번으로 확인된다.
 * 순서는 상관없다. 한 장만 스캔한 중간 상태는 서버에 남기지 않는다 — 나가면 처음부터 한다.
 *
 * ⭐ 첫 스캔이 이미 확인된 분리면 바로 「이미 확인된 분리입니다」(시각 · 작업자).
 * ⭐ 같은 라벨을 두 번 스캔하면 무시한다. 짝이 아닌 라벨은 알리고 진행은 그대로 둔다.
 * ⛔ 온라인 전용 — 끊기면 [다시 시도]가 같은 멱등 키로 다시 보낸다.
 */
export const ProductLotSplitConfirmScreen = () => {
  useScreenTitle(t.title);

  const { worker } = useWorkerSession();
  const find = useFindSplit();
  const confirm = useConfirmSplit();

  const [split, setSplit] = useState<ProductLotSplit | null>(null);
  const [scanned, setScanned] = useState<SplitRole | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  /* 보내는 동안 잠근다 — 스캐너가 같은 값을 잇달아 보내도 한 건만 나간다. */
  const inFlight = useRef(false);
  /* 확인 한 건에 키 하나. 응답을 받으면 버리고, 연결이 끊겼을 때만 같은 키로 다시 보낸다. */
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
    /*
     * 같은 라벨을 또 읽었다 — 보내지 않는다. 직전 「이 분리의 라벨이 아닙니다」 띠는 지우고 남은 라벨 안내로
     * 돌린다(검증 둘러보기 11 — 지난 거절이 방금 스캔의 결과로 읽혔다).
     */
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

  /*
   * 첫 라벨을 찾는 동안 읽은 둘째 라벨은 버리지 않고 이어서 처리한다 - 두 라벨을 잇달아 스캔하면 둘째가
   * 소리 없이 빠졌다.
   */
  const scanField = useScanField({ onScan: useScanQueue(accept) });
  const busy = find.isPending || confirm.isPending;

  /*
   * 바닥 단추는 많아야 하나 — [나가기]는 앱바의 ← · 홈과 겹쳐 걷었다(PDA 최근 화면 정돈 2026-12-10). 진행 중이면
   * [처음부터], 끝나면 [다른 분리 확인], 연결이 끊기면 [다시 시도].
   */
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
        {/* 무엇을 확인하는가 — 품목 · 분리 시각 · 위치와 라벨 몇 장째. 다른 PDA 화면의 작업 카드와 같다. */}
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

/**
 * 결과 — 한 장 읽으면 방금 찍은 결과 칸(남은 라벨), 끝나면 결과 머리, 오류만 빨간 띠(PDA 최근 화면 정돈 2026-12-10).
 * 수량 · 어느 칸이 남았는지는 아래 두 LOT 표가 말한다.
 */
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
          {n.wrong(notice.lotNo)}
        </AlertBanner>
      );
    case 'none':
      return (
        <AlertBanner variant="error" title={n.noneTitle}>
          {n.none(notice.lotNo)}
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

/**
 * 두 LOT 표 — 원래 · 새 LOT 한 줄씩(✓ · 구분 · LOT · 수량). 읽은 줄은 ✓ 와 초록 바탕, 남은 줄은 상자 아이콘.
 * 확인됐으면 둘 다 ✓. LOT 번호는 줄여서라도 한 줄에 다 보인다 — 라벨과 한 자씩 대조한다.
 */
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
                  <FitName text={lot.lotNo} min={9} lines={1} whole plain />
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
