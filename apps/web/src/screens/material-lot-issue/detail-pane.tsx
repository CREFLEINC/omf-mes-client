import {
  AlertBanner,
  Button,
  Checkbox,
  Chip,
  Dialog,
  Icon,
  SkeletonText,
  Tabs,
} from '@crefle/web-ui';
import type { MaterialLotTab, MaterialLotVoidResult } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';

import { ListEmpty } from '../../patterns/list-empty';
import { SaveErrorBanner } from '../../patterns/master';
import {
  useItemStorageIsBase,
  useItemStorageUnit,
  type UomOption,
} from '../../patterns/material-lot-batch';
import {
  TAB_ORDER,
  creatableRemainingOf,
  materialLotKeys,
  useMaterialLots,
} from '../../patterns/material-lot-precreate';
import { formatBaseQty, formatPackage } from '../../patterns/package-qty';
import { PageNav } from '../../patterns/page-nav';
import { ApiRequestError } from '../../patterns/request';
import { PairDefaultsText, storageText } from './defaults-text';
import { useVoidLots } from './mutations';
import { PoLines } from './po-lines';
import { ReviseDialog } from './revise-dialog';
import { formatAt, type Group, type Lot, type Pair } from './types';

const t = messages.materialLotIssue;
const td = t.detail;
const tp = t.precreate;
const tl = t.list;

/** 상세 표 한 쪽 줄 수(시안 W0114 「쪽 크기: 상세 표 높이에 맞춘 줄 수」 — 관리웹은 고정 10줄). */
export const DETAIL_PAGE_SIZE = 10;

const STATUS_CHIP = { WAITING: 'warning', VOIDED: 'error', ACTIVE: 'success' } as const;

export interface DetailPaneProps {
  plantId: number;
  group: Group;
  /** 왼쪽 줄(품목 기본값 · 칩) — 아직 받지 못했으면 null. */
  pair: Pair | null;
  uoms: readonly UomOption[] | undefined;
  onIssue: () => void;
  onVoided: (result: MaterialLotVoidResult) => void;
  /** [수정] 저장 · 거절을 알린다(토스트는 화면이). */
  onRevised: (message: string, tone: 'success' | 'warning') => void;
}

/** 이 탭에서 폐기할 수 있는가 — 미출력 · 출력됨(입하 전)은 대기라 폐기한다. 입하된 · 폐기 LOT 은 아니다. */
const voidableTab = (tab: MaterialLotTab): boolean => tab === 'UNPRINTED' || tab === 'PRINTED';

/**
 * 고른 공급사·품목 — **입고 관리 짜임의 오른쪽 구획**(피처 014 · 시안 W0114 W2 · W3).
 * 머리(공급사 · 품목 + 사실 칸) → 미입고 P/O(그대로) → 탭 넷(미출력은 P/O 몫을 만들면서 받는다) · 폐기 · 발행 · [수정].
 * ⛔ 라벨 단추 · 일괄 출력은 없다 — 라벨은 POP 에서만 찍는다.
 */
export const DetailPane = ({
  plantId,
  group,
  pair,
  uoms,
  onIssue,
  onVoided,
  onRevised,
}: DetailPaneProps) => {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<MaterialLotTab>('UNPRINTED');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [revising, setRevising] = useState<Lot | null>(null);
  const storage = useItemStorageUnit(group.itemId);
  const storageIsBase = useItemStorageIsBase(group.itemId);
  const lots = useMaterialLots(
    { plantId, supplierId: group.supplierId, itemId: group.itemId },
    tab,
    page,
    DETAIL_PAGE_SIZE,
  );
  const rows = lots.data?.items ?? [];
  const generation = tab === 'UNPRINTED' ? (lots.data?.generation ?? null) : null;
  /* 고른 것 중 이 쪽에 아직 대기로 선 것만 — 다시 불러온 뒤 폐기된 LOT 이 남지 않게. */
  const picked = rows.filter(
    (lot) => selected.has(lot.lotId) && lot.lifecycleStatusCode === 'WAITING',
  );
  const printedCount = picked.filter((lot) => lot.lastLabelIssue !== null).length;
  const uomId = uoms?.find((row) => row.uomCode === group.uomCode)?.uomId ?? null;

  const voidLots = useVoidLots((result) => {
    setConfirming(false);
    setSelected(new Set());
    onVoided(result);
  });

  const toggle = (lotId: number): void => {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(lotId)) next.delete(lotId);
      else next.add(lotId);
      return next;
    });
  };

  const chooseTab = (next: string): void => {
    setTab(next as MaterialLotTab);
    setPage(1);
    setSelected(new Set());
  };

  const storageLabel = storageText(storage.data, uoms, group.uomCode);
  const poText = (lot: Lot): string =>
    lot.purchaseOrderLine === null
      ? '—'
      : tp.poLine(lot.purchaseOrderLine.purchaseOrderNo, lot.purchaseOrderLine.lineNo);
  const modeChip = (lot: Lot) => (
    <Chip size="sm" status={lot.creationModeCode === 'AUTO' ? 'info' : 'idle'}>
      {tp.mode[lot.creationModeCode]}
    </Chip>
  );
  const labelCell = (lot: Lot): string =>
    lot.lastLabelIssue === null ? td.unprinted : td.printed(lot.lastLabelIssue.issueSeq);
  const statusChip = (lot: Lot) => (
    <Chip size="sm" status={STATUS_CHIP[lot.lifecycleStatusCode]}>
      {td.status[lot.lifecycleStatusCode]}
    </Chip>
  );

  const unprintedTotal =
    tab === 'UNPRINTED' && lots.data !== undefined
      ? lots.data.total
      : pair === null
        ? null
        : pair.unprintedCount + pair.creatableCount;

  const notice = (): ReactNode => {
    if (lots.isError) {
      const isConflict = lots.error instanceof ApiRequestError && lots.error.httpStatus === 409;
      return (
        <AlertBanner
          variant="error"
          action={
            <Button
              size="sm"
              variant="outlined"
              onClick={() => void queryClient.invalidateQueries({ queryKey: materialLotKeys.all })}
            >
              {tp.retry}
            </Button>
          }
        >
          {isConflict ? tp.notes.conflict : tp.loadFailed}
        </AlertBanner>
      );
    }
    if (generation === null) return null;
    /* 기본값 · 환산이 없으면 서버가 P/O 줄마다 남은 양 전체를 LOT 하나로 만든다(#1204) — [수정]의 [나누기]로 나누게 한다. */
    if (
      (generation.status === 'NO_DEFAULT' || generation.status === 'NO_CONVERSION') &&
      rows.length > 0
    ) {
      return (
        <AlertBanner variant="warning">
          <strong>{tp.notes.wholeLot[generation.status]}</strong> {tp.notes.divideHint}
        </AlertBanner>
      );
    }
    if (generation.status === 'NO_OPEN_PO' && rows.length === 0) {
      return <AlertBanner variant="warning">{tp.notes.NO_OPEN_PO}</AlertBanner>;
    }
    return null;
  };

  const table = (): ReactNode => {
    if (lots.isPending) {
      return (
        <>
          <AlertBanner variant="info">
            {tab === 'UNPRINTED' ? tp.loading : tp.loadingOther}
          </AlertBanner>
          <SkeletonText lines={3} />
        </>
      );
    }
    if (rows.length === 0) {
      return generation !== null && generation.status !== 'OK' ? null : (
        <ListEmpty title={tp.empty[tab]} />
      );
    }
    const hasCheck = voidableTab(tab);

    return (
      <div className="mlot-issue-table-scroll">
        <table className="mlot-issue-table" aria-label={tp.tabs[tab]}>
          <thead>
            <tr>
              {hasCheck && <th scope="col" aria-label={td.columns.lotNo} />}
              {tab === 'UNPRINTED' && <th scope="col">{tp.columns2.seq}</th>}
              <th scope="col">{td.columns.lotNo}</th>
              <th scope="col" className="is-number">
                {td.columns.qty}
              </th>
              <th scope="col">{td.columns.package}</th>
              <th scope="col">{tp.columns2.po}</th>
              {tab === 'RECEIVED' ? (
                <>
                  <th scope="col">{td.columns.supplierLot}</th>
                  <th scope="col">{td.columns.status}</th>
                  <th scope="col">{tp.columns2.receivedAt}</th>
                  <th scope="col">{tp.columns2.label}</th>
                </>
              ) : (
                <th scope="col">{tp.columns2.mode}</th>
              )}
              {tab === 'PRINTED' && (
                <>
                  <th scope="col">{tp.columns2.label}</th>
                  <th scope="col">{tp.columns2.lastPrinted}</th>
                </>
              )}
              {tab === 'VOIDED' && (
                <>
                  <th scope="col">{td.columns.status}</th>
                  <th scope="col">{tp.columns2.voidedAt}</th>
                  <th scope="col">{tp.columns2.label}</th>
                </>
              )}
              {tab === 'UNPRINTED' && <th scope="col" aria-label={tp.columns2.action} />}
            </tr>
          </thead>
          <tbody>
            {rows.map((lot) => (
              <tr
                key={lot.lotId}
                className={lot.lifecycleStatusCode === 'VOIDED' ? 'is-void' : undefined}
                aria-selected={selected.has(lot.lotId) ? true : undefined}
              >
                {hasCheck && (
                  <td>
                    {lot.lifecycleStatusCode === 'WAITING' && (
                      <Checkbox
                        aria-label={td.pick(lot.lotNo)}
                        checked={selected.has(lot.lotId)}
                        onChange={() => toggle(lot.lotId)}
                      />
                    )}
                  </td>
                )}
                {tab === 'UNPRINTED' && <td data-align="end">{lot.seq}</td>}
                <td className="mlot-issue-lot-no">{lot.lotNo}</td>
                <td className="is-number" data-align="end">
                  {formatBaseQty(lot.lotQty, lot.uomCode)}
                </td>
                <td data-align="end">{formatPackage(lot.package) ?? '—'}</td>
                <td>{poText(lot)}</td>
                {tab === 'RECEIVED' ? (
                  <>
                    <td>{lot.supplierLotNo ?? '—'}</td>
                    <td data-align="center">{statusChip(lot)}</td>
                    <td data-align="center">{formatAt(lot.receivedAt) ?? '—'}</td>
                    <td data-align="center">{labelCell(lot)}</td>
                  </>
                ) : (
                  <td data-align="center">{modeChip(lot)}</td>
                )}
                {tab === 'PRINTED' && (
                  <>
                    <td data-align="center">{labelCell(lot)}</td>
                    <td data-align="center">{formatAt(lot.lastLabelIssue?.issuedAt) ?? '—'}</td>
                  </>
                )}
                {tab === 'VOIDED' && (
                  <>
                    <td data-align="center">{statusChip(lot)}</td>
                    <td data-align="center">{formatAt(lot.voidedAt) ?? '—'}</td>
                    <td data-align="center">{labelCell(lot)}</td>
                  </>
                )}
                {tab === 'UNPRINTED' && (
                  <td data-align="center">
                    {lot.lifecycleStatusCode === 'WAITING' && lot.lastLabelIssue === null && (
                      <Button
                        size="sm"
                        variant="outlined"
                        aria-label={tp.revise.actionName(lot.lotNo)}
                        onClick={() => setRevising(lot)}
                      >
                        {tp.revise.action}
                      </Button>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  const remaining = creatableRemainingOf(generation);
  const total = lots.data?.total ?? 0;

  return (
    <div className="mlot-issue-detail">
      {/* 머리 — 이름표 | 값 격자 표(입하/입고 작업 기록 상세와 같은 모양, 사용자 지시 2026-12-06). */}
      <div className="bom-parent-box inbound-head" role="group" aria-label={td.label}>
        <dl className="bom-parent-grid">
          <div>
            <dt>{tl.columns.supplierCode}</dt>
            <dd>{group.supplierCode}</dd>
          </div>
          <div>
            <dt>{tl.columns.supplierName}</dt>
            <dd>{group.supplierName}</dd>
          </div>
          <div>
            <dt>{tl.columns.itemCode}</dt>
            <dd className="bom-tree-code">{group.itemCode}</dd>
          </div>
          <div>
            <dt>{td.baseUom}</dt>
            <dd>{group.uomCode}</dd>
          </div>
          <div data-wide className="inbound-head-full">
            <dt>{tl.columns.item}</dt>
            <dd>{group.itemName}</dd>
          </div>
          <div className="inbound-head-full">
            <dt title={td.storageUom}>{td.storageUomShort}</dt>
            <dd>
              {storageLabel ?? (storageIsBase.data === true ? group.uomCode : td.storageNone)}
            </dd>
          </div>
          <div data-wide className="inbound-head-full">
            <dt>{td.defaults}</dt>
            <dd>{pair === null ? '—' : <PairDefaultsText pair={pair} withPackageQty />}</dd>
          </div>
        </dl>
      </div>

      <PoLines plantId={plantId} group={group} uomId={uomId} />

      {/* 자재 관리 LOT 구획 — 제목 · 미출력 수, 오른쪽에 [폐기] · [발행](작업 기록 상세의 구획 제목 줄과 같은 짜임). */}
      <div className="mlot-issue-section-head">
        <h3>{td.lotsTitle}</h3>
        <span className="mlot-issue-actions">
          <Button
            variant="outlined"
            disabled={!voidableTab(tab) || picked.length === 0}
            onClick={() => {
              voidLots.reset();
              setConfirming(true);
            }}
          >
            {td.void(picked.length)}
          </Button>
          <Button onClick={onIssue}>{td.issue}</Button>
        </span>
      </div>

      <Tabs
        aria-label={tp.tabsLabel}
        size="sm"
        value={tab}
        onChange={chooseTab}
        items={TAB_ORDER.map((each) => ({
          value: each,
          label: tp.tabs[each],
          badge:
            each === 'UNPRINTED' && unprintedTotal !== null ? (
              <span className="mlot-issue-count">{String(unprintedTotal)}</span>
            ) : undefined,
          content:
            each === tab ? (
              <div className="mlot-issue-tab">
                {notice()}
                {table()}
                {total > 0 && (
                  <div className="mlot-issue-foot">
                    {tab === 'UNPRINTED' && remaining > 0 ? (
                      <span className="field-note">{tp.notCreatedYet(remaining)}</span>
                    ) : null}
                    {/* 총 건수는 쪽 넘김(C-8)이 말한다 — 미출력은 그 안에 아직 만들지 않은 몫이 든다. */}
                    <PageNav
                      meta={{ page, size: DETAIL_PAGE_SIZE, total }}
                      onChangePage={setPage}
                    />
                  </div>
                )}
              </div>
            ) : null,
        }))}
      />

      <Dialog
        className="dialog-icon-delete"
        open={confirming}
        onClose={() => setConfirming(false)}
        title={t.void.title}
        size="sm"
        showCloseButton={false}
        footer={
          <>
            <Button variant="outlined" onClick={() => setConfirming(false)}>
              {t.void.cancel}
            </Button>
            <Button
              loading={voidLots.isSaving}
              onClick={() => voidLots.write(picked.map((lot) => lot.lotId))}
            >
              {t.void.confirm(picked.length)}
            </Button>
          </>
        }
      >
        {voidLots.error !== null && <SaveErrorBanner error={voidLots.error} />}
        {/* 단말 사용 중지 창과 같은 짜임 — 대상 상자(LOT 번호 목록) · 질문 · 경고 줄(#360). */}
        <div className="users-roles-worker-dialog">
          <div className="users-roles-worker-block">
            <span className="users-roles-worker-block-caption">{t.void.caption}</span>
            <strong>{t.void.target(picked.length)}</strong>
            <ul className="mlot-issue-void-list">
              {picked.map((lot) => (
                <li key={lot.lotId}>{lot.lotNo}</li>
              ))}
            </ul>
          </div>
          <p>{t.void.question}</p>
          <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="warning">
            <Icon name="warning" size={16} aria-hidden />
            <span>
              {t.void.body}
              {/* 라벨을 이미 출력한 LOT 은 떼어 버리라고 함께 말한다 — 남으면 PDA 가 거부하는 까닭을 현장이 모른다. */}
              {printedCount > 0 && <strong> {t.void.printed(printedCount)}</strong>}
            </span>
          </p>
        </div>
      </Dialog>

      {revising !== null && (
        <ReviseDialog
          group={group}
          lot={revising}
          uoms={uoms}
          onClose={() => setRevising(null)}
          onSaved={(lotNo) => {
            setRevising(null);
            onRevised(tp.revise.saved(lotNo), 'success');
          }}
          onDivided={(count) => {
            setRevising(null);
            onRevised(tp.revise.divide.saved(count), 'success');
          }}
          onRejected={(message) => {
            setRevising(null);
            onRevised(message, 'warning');
          }}
        />
      )}
    </div>
  );
};
