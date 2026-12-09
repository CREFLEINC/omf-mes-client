import { AlertBanner, IconButton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { useBackStep } from '../../patterns/back-step';
import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { playErrorTone } from '../../patterns/error-tone';
import { FailureBanner } from '../../patterns/failure-banner';
import { FitName } from '../../patterns/fit-name';
import { useLoadFailure } from '../../patterns/load-failure';
import { readLocal, writeLocal } from '../../patterns/local-store';
import { useOnlineStatus } from '../../patterns/online-status';
import { createIdempotencyKey } from '../../patterns/outbox';
import { signal } from '../../patterns/scan-feedback';
import { useScanQueue } from '../../patterns/scan-queue';
import { ScanZone } from '../../patterns/scan-zone';
import { ResultHead } from '../../patterns/result-head';
import { useScreenTitle } from '../../patterns/screen-title';
import { TaskHeader } from '../../patterns/task-header';
import { useScanField } from '../../patterns/use-scan-field';
import { useWorkerSession } from '../../patterns/worker-session';
import {
  AlreadySheet,
  HeldSheet,
  IncompleteSheet,
  PickedSheet,
  UnpickedSheet,
} from './complete-dialogs';
import { ItemTable, LotSheet } from './item-table';
import {
  completeStateOf,
  completionFailureOf,
  droppedLotsOf,
  fifoWarningOf,
  isBlockedOffline,
  itemRowsOf,
  listScopeOf,
  pickedLotsOf,
  pickRejectionText,
  previewGroupsOf,
  qtyText,
  recommendedLotsOf,
  wholeLotFailureOf,
  type Blocker,
  type LotRow,
  type OrderDetail,
  type Preview,
  type WholeLotItem,
} from './model';
import { OrderList } from './order-list';
import {
  CHOSEN_WAREHOUSE_KEY,
  productionIssueKeys,
  useCompleteOrder,
  useCompletionPreview,
  useDeviceWarehouse,
  usePickLot,
  useUnpickLot,
  useWarehouseFacts,
  useWholeLotOrder,
  useWholeLotOrders,
} from './queries';
import './screen.css';

const t = messages.productionIssue;

interface Banner {
  variant: 'success' | 'warning' | 'error' | 'info';
  title: string;
  lines: string[];
}

type Sheet =
  | { kind: 'confirm'; preview: Preview; changed: boolean; dropped: string[] }
  | { kind: 'incomplete'; blockers: Blocker[] }
  | { kind: 'held'; blockers: Blocker[] }
  | { kind: 'already'; completedByName?: string; completedAt?: string };

interface Done {
  preview: Preview;
  goodsIssueNo: string;
  /** 자재 요약 — 나간 LOT 이 없는 자재의 코드를 잇는다(#469). */
  items: readonly WholeLotItem[];
}

/**
 * `M-01-16` 생산창고 출고 (PDA · 피처 021 · omf-all-around#374 · 시안 3판 확정 2026-12-01).
 *
 * 생산 창고에서 W/O 로 나가는 자재를 LOT 통째로 출고한다. 목록 → 지시서(스캔 먼저) → 출고 완료.
 *
 * ⭐ 라인을 고르지 않고 LOT 을 스캔하면 서버가 「필요한 자재인가 · 더 집을 양이 남았나」만 보고 통째로 집는다(FR-006·007).
 *    수량 · 패키징 입력 · 분할 안내가 없다.
 * ⭐ 「출고 완료」는 늘 누를 수 있다 — 미리보기를 받아 피킹 0건이면 알림(+ 나갈 LOT), 다 집었으면 일반 확인, 막혔으면 막힘
 *    안내를 띄운다(FR-011·014). 확인 창을 띄운 뒤 목록이 바뀌면 바뀐 목록으로 다시 묻는다(FR-013).
 * ⭐ 연결이 있어야 한다 — 쓰기를 대기열에 넣지 않는다(FR-018). 연결이 없으면 스캔 · 완료를 막는다.
 */
export const ProductionIssueScreen = () => {
  useScreenTitle(t.title);

  const queryClient = useQueryClient();
  const { worker } = useWorkerSession();
  const online = useOnlineStatus();
  const failureText = useLoadFailure();

  const device = useDeviceWarehouse();
  const factsOf = useWarehouseFacts();
  const scope = listScopeOf(device, factsOf);
  const [chosen, setChosen] = useState<number | null>(null);
  const orders = useWholeLotOrders(
    scope.kind === 'device' ? scope.warehouseId : null,
    scope.kind === 'device' || scope.kind === 'all',
  );

  const [orderId, setOrderId] = useState<number | null>(null);
  const detail = useWholeLotOrder(orderId);
  const pickLot = usePickLot();
  const unpickLot = useUnpickLot();
  const preview = useCompletionPreview();
  const complete = useCompleteOrder();

  const [banner, setBanner] = useState<Banner | null>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  /* 표에서 누른 LOT — 시트로 전체 번호 · 피킹 취소를 본다. */
  const [openedLot, setOpenedLot] = useState<{ lot: LotRow; picked: boolean } | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  /* 방금 보낸 것이 닿지 않았다 — 다시 닿을 때까지 막는다(대기열에 넣지 않는다). */
  const [lost, setLost] = useState(false);
  const offline = isBlockedOffline(online, lost);
  /* 한 시도에 키 하나 — 응답을 못 받아 다시 누르면 같은 키로 보낸다(두 번 적용되지 않는다). */
  const attempt = useRef<{ target: string; key: string } | null>(null);

  useEffect(() => {
    let alive = true;
    void readLocal(CHOSEN_WAREHOUSE_KEY)
      .then((value) => {
        const id = value === null ? Number.NaN : Number(value);
        if (alive && Number.isSafeInteger(id) && id > 0) setChosen(id);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  /* 연결이 돌아오면 다시 받는다 — 그사이 다른 기기가 집었을 수 있다. */
  useEffect(() => {
    if (online && lost) setLost(false);
  }, [online, lost]);

  const keyFor = (target: string): string => {
    if (attempt.current === null || attempt.current.target !== target) {
      attempt.current = { target, key: createIdempotencyKey() };
    }
    return attempt.current.key;
  };

  const chooseWarehouse = (warehouseId: number | null): void => {
    setChosen(warehouseId);
    void writeLocal(CHOSEN_WAREHOUSE_KEY, warehouseId === null ? '' : String(warehouseId)).catch(
      () => undefined,
    );
  };

  const leave = (): void => {
    setOrderId(null);
    setBanner(null);
    setSheet(null);
    setOpenedLot(null);
    setDone(null);
    attempt.current = null;
    void queryClient.invalidateQueries({ queryKey: ['production-issue', 'orders'] });
  };

  useBackStep(orderId !== null && done === null, leave);

  const applyDetail = (next: OrderDetail): void => {
    queryClient.setQueryData(productionIssueKeys.order(orderId), next);
    void queryClient.invalidateQueries({ queryKey: ['production-issue', 'orders'] });
  };

  const noteFailure = (cause: unknown): boolean => {
    const failure = wholeLotFailureOf(cause);
    if (failure.kind === 'network') {
      /* 키는 그대로 둔다 — 다시 누르면 같은 키로 보내 두 번 적용되지 않는다. */
      setLost(true);
      return true;
    }
    return false;
  };

  const scanLot = async (value: string): Promise<void> => {
    const lotNo = value.trim();
    if (lotNo === '' || orderId === null || worker === null) return;
    if (offline) {
      playErrorTone();
      return;
    }
    const pickingOrderId = orderId;
    let response: Awaited<ReturnType<typeof pickLot.mutateAsync>>;
    try {
      response = await pickLot.mutateAsync({
        pickingOrderId,
        lotNo,
        workerNo: worker.workerNo,
        idempotencyKey: keyFor(`pick:${String(pickingOrderId)}:${lotNo}`),
      });
    } catch (cause) {
      if (noteFailure(cause)) {
        playErrorTone();
        return;
      }
      attempt.current = null;
      playErrorTone();
      setBanner({
        variant: 'error',
        title: pickRejectionText(wholeLotFailureOf(cause)),
        lines: [t.order.notPicked(lotNo)],
      });
      return;
    }
    attempt.current = null;
    const { alreadyPicked, ...next } = response;
    applyDetail(next);
    if (alreadyPicked) {
      signal('warn');
      setBanner({ variant: 'info', title: t.order.alreadyPicked, lines: [lotNo] });
      return;
    }
    const lot = pickedLotsOf(next.lines).find((each) => each.lotNo === lotNo);
    const item = (next.items ?? []).find((each) => each.itemId === lot?.itemId);
    const picked = t.order.pickedTitle(lotNo, qtyText(lot?.qty ?? 0, item?.uomCode));
    const ahead = fifoWarningOf(next.lines, lotNo);
    if (ahead !== null) {
      signal('warn');
      setBanner({
        variant: 'warning',
        title: t.order.fifoWarn,
        lines: [`${picked} · ${t.order.fifoAhead(ahead)}`],
      });
      return;
    }
    signal('confirm');
    const notes = [
      lot?.outside === true ? t.order.pickedOutside : null,
      item?.noLotLeft === true
        ? t.order.pickedNoLot(item.itemName)
        : item?.fullyPicked === true
          ? t.order.pickedFull(item.itemName, qtyText(Math.max(0, item.excessQty)))
          : null,
    ].filter((each): each is string => each !== null);
    setBanner({
      variant: 'success',
      title: picked,
      lines: notes.length === 0 ? [] : [notes.join(' · ')],
    });
  };

  const unpick = (lotId: number, lotNo: string): void => {
    if (orderId === null || worker === null || offline) return;
    const pickingOrderId = orderId;
    unpickLot.mutate(
      {
        pickingOrderId,
        lotId,
        workerNo: worker.workerNo,
        idempotencyKey: keyFor(`unpick:${String(pickingOrderId)}:${String(lotId)}`),
      },
      {
        onSuccess: (next) => {
          attempt.current = null;
          applyDetail(next);
          setOpenedLot(null);
          setBanner({ variant: 'info', title: t.order.unpickedTitle(lotNo), lines: [] });
        },
        onError: (cause) => {
          if (noteFailure(cause)) return;
          attempt.current = null;
          const failure = wholeLotFailureOf(cause);
          setBanner({
            variant: 'error',
            title:
              failure.kind === 'rejected' && failure.code === 'STATE_LOCKED'
                ? t.reject.stateLocked
                : t.order.unpickFailed,
            lines: [],
          });
        },
      },
    );
  };

  const showPreview = (next: Preview, before: Preview | null): void => {
    const held = next.blockers.filter((each) => each.code === 'LOT_HELD');
    if (held.length > 0) {
      setSheet({ kind: 'held', blockers: held });
      return;
    }
    if (next.blockers.length > 0) {
      setSheet({ kind: 'incomplete', blockers: next.blockers });
      return;
    }
    /* 피킹 0건인데 나갈 LOT 이 하나도 없다 — 서버도 409 STATE_LOCKED 로 막는다. 빈 확인 창을 띄우지 않는다. */
    if (next.lots.length === 0) {
      setSheet(null);
      playErrorTone();
      setBanner({ variant: 'error', title: t.complete.noLots, lines: [] });
      return;
    }
    setSheet({
      kind: 'confirm',
      preview: next,
      changed: before !== null,
      dropped: before === null ? [] : droppedLotsOf(before, next),
    });
  };

  const openComplete = (): void => {
    if (orderId === null || offline || preview.isPending) return;
    setBanner(null);
    preview.mutate(orderId, {
      onSuccess: (next) => {
        showPreview(next, null);
      },
      onError: (cause) => {
        if (noteFailure(cause)) return;
        const failure = completionFailureOf(wholeLotFailureOf(cause));
        if (failure.kind === 'already') {
          setSheet(failure);
          return;
        }
        setBanner({
          variant: 'error',
          title:
            failure.kind === 'locked'
              ? (failure.message ?? t.reject.stateLocked)
              : t.complete.previewFailed,
          lines: [],
        });
      },
    });
  };

  const confirmComplete = (shown: Preview): void => {
    if (orderId === null || worker === null || complete.isPending) return;
    if (offline) {
      setSheet(null);
      return;
    }
    const pickingOrderId = orderId;
    complete.mutate(
      {
        pickingOrderId,
        token: shown.token,
        confirmUnpicked: shown.mode === 'UNPICKED',
        workerNo: worker.workerNo,
        idempotencyKey: keyFor(`complete:${String(pickingOrderId)}:${shown.token}`),
      },
      {
        onSuccess: (result) => {
          attempt.current = null;
          signal('confirm');
          setSheet(null);
          setBanner(null);
          setDone({
            preview: shown,
            goodsIssueNo: result.goodsIssueNo,
            items: detail.data?.items ?? [],
          });
          queryClient.setQueryData(productionIssueKeys.order(pickingOrderId), result.pickingOrder);
          void queryClient.invalidateQueries({ queryKey: ['production-issue', 'orders'] });
        },
        onError: (cause) => {
          if (noteFailure(cause)) {
            setSheet(null);
            return;
          }
          attempt.current = null;
          playErrorTone();
          const failure = completionFailureOf(wholeLotFailureOf(cause));
          switch (failure.kind) {
            case 'changed':
              showPreview(failure.preview, shown);
              return;
            case 'incomplete':
            case 'held':
            case 'already':
              setSheet(failure);
              return;
            case 'confirmRequired':
              setSheet(null);
              setBanner({ variant: 'error', title: t.complete.confirmRequired, lines: [] });
              return;
            default:
              setSheet(null);
              setBanner({
                variant: 'error',
                title:
                  failure.kind === 'locked'
                    ? (failure.message ?? t.reject.stateLocked)
                    : failure.kind === 'other' && failure.message !== undefined
                      ? failure.message
                      : t.complete.failed,
                lines: [],
              });
          }
        },
      },
    );
  };

  /*
   * 앞 LOT 을 피킹하는 동안 들어온 스캔은 버리지 않고 차례로 피킹한다 - 이어서 스캔하면 뒤의 것이 소리 없이
   * 빠졌다.
   */
  const lotField = useScanField({ onScan: useScanQueue(scanLot) });

  if (orderId === null) {
    return (
      <div className="pissue">
        <OrderList
          scope={scope}
          orders={orders}
          nameOf={(id) => factsOf(id)?.name}
          chosenWarehouseId={chosen}
          onChooseWarehouse={chooseWarehouse}
          onOpen={(id) => {
            setBanner(null);
            setOrderId(id);
          }}
        />
      </div>
    );
  }

  if (done !== null) {
    return <DoneView done={done} onNext={leave} />;
  }

  const data = detail.data;
  const items = data?.items ?? [];
  const lines = data?.lines ?? [];
  const uomOf = (itemId: number) => items.find((each) => each.itemId === itemId)?.uomCode ?? '';
  const state = completeStateOf(lines, items);
  const picked = pickedLotsOf(lines);
  const recommended = recommendedLotsOf(lines, items);
  const warehouseName =
    data === undefined ? undefined : factsOf(data.pickingOrder.warehouseId)?.name;

  return (
    <div className="pissue">
      {detail.isPending ? <p role="status">{t.order.loading}</p> : null}
      {detail.isError ? (
        <FailureBanner variant="error" title={failureText(detail.error, t.order.loadFailed)} />
      ) : null}
      {data === undefined ? null : (
        <>
          {/*
           * 작업 카드 — 지시서 · 창고 · W/O 와 다 피킹한 자재 수. LOT 통째 규칙은 띠 · 제목 · 설명 세 곳에 같은 말로 있던 것을
           * 「자세히」 한 곳으로 모았다(PDA 최근 화면 정돈 2026-12-10). 붉은 「LOT 통째」 칩은 걷었다 — 이 화면의 지시서는 모두 그렇다.
           */}
          <TaskHeader
            fields={[]}
            progress={{
              done: items.filter((each) => each.fullyPicked).length,
              total: items.length,
            }}
            details={
              <div className="pissue__rule">
                <p>{t.order.rule.title}</p>
                <p>{t.order.rule.scan}</p>
                <p>{t.order.rule.other}</p>
              </div>
            }
          >
            <p className="pissue__head-sub">
              {[data.pickingOrder.pickingOrderNo, warehouseName ?? null]
                .filter((each): each is string => each !== null && each !== '')
                .join(' · ')}
            </p>
            {/* W/O 는 글자를 줄여서라도 한 줄에 다 — 끝자리(차수)가 잘리면 다른 W/O 와 헷갈린다. */}
            <FitName
              className="pissue__head-wo"
              text={data.pickingOrder.workOrderNo ?? data.pickingOrder.pickingOrderNo}
              min={12}
              lines={1}
              whole
              plain
            />
          </TaskHeader>

          {offline ? (
            <AlertBanner variant="error" title={t.order.offlineTitle}>
              {t.order.offlineBody}
            </AlertBanner>
          ) : null}

          <ScanZone
            field={lotField}
            label={t.order.scan}
            prompt={t.order.scanSub}
            standby={picked.length > 0}
            tools={
              <IconButton
                className="pissue__zone-button"
                icon={lotField.manual ? 'keyboard_return' : 'keyboard'}
                size="lg"
                aria-label={t.order.manual}
                disabled={offline}
                onClick={lotField.manual ? lotField.submitManual : lotField.openManual}
              />
            }
          />
          {pickLot.isPending ? <p role="status">{t.order.picking}</p> : null}
          {banner === null ? null : (
            <AlertBanner variant={banner.variant} title={banner.title}>
              {banner.lines.length === 0
                ? null
                : banner.lines.map((each) => (
                    <span key={each} className="pissue__block">
                      {each}
                    </span>
                  ))}
            </AlertBanner>
          )}

          {state === 'allPicked' ? (
            /* 집을 LOT 없는 자재가 있으면 「다 집었습니다」가 아니다(#469) — 출고 완료는 그대로 누를 수 있다. */
            items.some((each) => each.noLotLeft) ? (
              <AlertBanner variant="warning" title={t.order.allPickedNoLot}>
                {t.order.allPickedBody}
              </AlertBanner>
            ) : (
              <AlertBanner variant="success" title={t.order.allPicked}>
                {t.order.allPickedBody}
              </AlertBanner>
            )
          ) : null}
          <ItemTable
            className="pissue__table-end"
            rows={itemRowsOf(items)}
            picked={picked}
            recommended={recommended}
            onOpenLot={(lot) => {
              setOpenedLot({ lot, picked: picked.some((each) => each.lotId === lot.lotId) });
            }}
          />
          {preview.isPending ? <p role="status">{t.complete.previewLoading}</p> : null}
        </>
      )}

      <BottomActionBar
        primary={{
          label: t.order.complete,
          disabled: data === undefined || offline,
          busy: preview.isPending,
          onClick: openComplete,
        }}
      />

      {openedLot === null ? null : (
        <LotSheet
          lot={openedLot.lot}
          item={(() => {
            const item = items.find((each) => each.itemId === openedLot.lot.itemId);
            return item === undefined ? '' : `${item.itemCode} ${item.itemName}`;
          })()}
          uomCode={uomOf(openedLot.lot.itemId)}
          picked={openedLot.picked}
          unpickDisabled={offline || unpickLot.isPending}
          onUnpick={() => {
            unpick(openedLot.lot.lotId, openedLot.lot.lotNo);
          }}
          onClose={() => {
            setOpenedLot(null);
          }}
        />
      )}
      {sheet?.kind === 'confirm' && sheet.preview.mode === 'UNPICKED' ? (
        <UnpickedSheet
          preview={sheet.preview}
          items={items}
          changed={sheet.changed}
          dropped={sheet.dropped}
          busy={complete.isPending}
          onCancel={() => {
            setSheet(null);
          }}
          onConfirm={() => {
            confirmComplete(sheet.preview);
          }}
        />
      ) : null}
      {sheet?.kind === 'confirm' && sheet.preview.mode === 'PICKED' ? (
        <PickedSheet
          preview={sheet.preview}
          items={items}
          changed={sheet.changed}
          dropped={sheet.dropped}
          busy={complete.isPending}
          onCancel={() => {
            setSheet(null);
          }}
          onConfirm={() => {
            confirmComplete(sheet.preview);
          }}
        />
      ) : null}
      {sheet?.kind === 'incomplete' ? (
        <IncompleteSheet
          blockers={sheet.blockers}
          itemOf={(itemId) => {
            const item = items.find((each) => each.itemId === itemId);
            return item === undefined
              ? undefined
              : { label: `${item.itemCode} ${item.itemName}`, uomCode: item.uomCode };
          }}
          nextLotOf={(itemId) =>
            recommendedLotsOf(lines, items).find((each) => each.itemId === itemId)
          }
          onClose={() => {
            setSheet(null);
          }}
        />
      ) : null}
      {sheet?.kind === 'held' ? (
        <HeldSheet
          blockers={sheet.blockers}
          onClose={() => {
            setSheet(null);
          }}
        />
      ) : null}
      {sheet?.kind === 'already' ? (
        <AlreadySheet
          {...(sheet.completedByName === undefined
            ? {}
            : { completedByName: sheet.completedByName })}
          {...(sheet.completedAt === undefined ? {} : { completedAt: sheet.completedAt })}
          onToList={leave}
        />
      ) : null}
    </div>
  );
};

/** 결과 — 결과 머리(출고 번호 · LOT 수 · 방식)와 자재별 요청 · 출고 · 초과 표. 분할 LOT 이 없어 라벨 안내가 없다. */
const DoneView = ({ done, onNext }: { done: Done; onNext: () => void }) => {
  const groups = previewGroupsOf(done.preview, done.items);
  const mode = done.preview.mode === 'UNPICKED' ? t.result.modeUnpicked : t.result.modePicked;

  return (
    <div className="pissue">
      {/* 끝난 일은 결과 머리 — 다른 등록 화면과 같은 모양(PDA 최근 화면 정돈 2026-12-10). */}
      <ResultHead
        tone="success"
        title={t.result.title}
        description={t.result.summary(done.goodsIssueNo, done.preview.lots.length, mode)}
      />
      <section className="pissue-table__box" aria-label={t.result.title}>
        <table className="pissue-table pissue-table--result">
          <thead>
            <tr>
              <th scope="col">{t.result.item}</th>
              <th scope="col" className="pissue-table__num">
                {t.result.requested}
              </th>
              <th scope="col" className="pissue-table__num">
                {t.result.issued}
              </th>
              <th scope="col" className="pissue-table__num">
                {t.result.excess}
              </th>
            </tr>
          </thead>
          <tbody>
            {groups.map((group) => (
              <tr key={group.itemId}>
                <td className="pissue-table__name">
                  <span className="pissue-table__code">{group.itemCode}</span>
                </td>
                <td className="pissue-table__num">{qtyText(group.requested)}</td>
                <td className="pissue-table__num">{qtyText(group.issued)}</td>
                <td className="pissue-table__num">{qtyText(group.excess)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <BottomActionBar primary={{ label: t.result.next, onClick: onNext }} />
    </div>
  );
};
