import { AlertBanner, Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState, type ReactNode } from 'react';

import { Button } from '../../patterns/button';
import { displayNameOf, LOT_HOLD_REASON, useCodeValues } from '../../patterns/code-values';
import { plantShortDateTime } from '../../patterns/plant-time';
import {
  previewGroupsOf,
  qtyText,
  type Blocker,
  type LotRow,
  type Preview,
  type WholeLotItem,
} from './model';
import '../../patterns/item-sheet.css';

const t = messages.productionIssue.complete;

/** 아래에서 올라오는 시트 — 이 화면의 출고 완료 대화는 모두 이 틀이다(시안 ③). */
const Sheet = ({
  title,
  onClose,
  footer,
  children,
}: {
  title: string;
  onClose: () => void;
  footer: ReactNode;
  children: ReactNode;
}) => (
  <Dialog
    open
    onClose={onClose}
    title={title}
    size="sm"
    className="item-sheet pissue-sheet"
    showCloseButton={false}
    footer={footer}
  >
    <div className="pissue-sheet__body">{children}</div>
  </Dialog>
);

const TwoButtons = ({
  proceed,
  busy,
  onCancel,
  onProceed,
}: {
  proceed: string;
  busy: boolean;
  onCancel: () => void;
  onProceed: () => void;
}) => (
  <div className="pissue-sheet__actions">
    <Button variant="outlined" size="2xl" disabled={busy} onClick={onCancel}>
      {t.cancel}
    </Button>
    <Button variant="filled" size="2xl" loading={busy} onClick={onProceed}>
      {proceed}
    </Button>
  </div>
);

const OneButton = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <div className="pissue-sheet__actions">
    <Button variant="filled" size="2xl" onClick={onClick}>
      {label}
    </Button>
  </div>
);

/**
 * 피킹 0건 출고(FR-014) — 알림 한 번 + 나갈 추천 LOT 을 자재별로 펼쳐 보인다(자재마다 접기 · 모두 접기/펼치기).
 * 「확인 완료」를 눌러야 출고한다. 목록이 바뀌어 다시 띄운 때는 머리와 빠진 LOT 한 줄이 더 선다(FR-013).
 */
export const UnpickedSheet = ({
  preview,
  items,
  changed,
  dropped,
  busy,
  onCancel,
  onConfirm,
}: {
  preview: Preview;
  items: readonly WholeLotItem[];
  changed: boolean;
  dropped: string[];
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) => {
  const groups = previewGroupsOf(preview, items);
  const [closed, setClosed] = useState<ReadonlySet<number>>(new Set());
  const anyOpen = groups.some((group) => !closed.has(group.itemId));

  return (
    <Sheet
      title={changed ? t.changedTitle : t.title}
      onClose={onCancel}
      footer={
        <TwoButtons proceed={t.confirm} busy={busy} onCancel={onCancel} onProceed={onConfirm} />
      }
    >
      {changed ? <AlertBanner variant="warning" title={t.changedBody} /> : null}
      <AlertBanner variant="warning" title={t.warn} />
      <p className="pissue__muted">{t.lotsOut}</p>
      <div className="pissue-sheet__row">
        <span className="pissue__muted">{t.counts(groups.length, preview.lots.length)}</span>
        <Button
          variant="outlined"
          size="lg"
          onClick={() => {
            setClosed(anyOpen ? new Set(groups.map((group) => group.itemId)) : new Set());
          }}
        >
          {anyOpen ? t.foldAll : t.unfoldAll}
        </Button>
      </div>
      {groups.map((group) => {
        const open = !closed.has(group.itemId);
        return (
          <div key={group.itemId} className="pissue-sheet__group">
            <button
              type="button"
              className="pissue-sheet__group-head"
              aria-expanded={open}
              onClick={() => {
                setClosed((before) => {
                  const next = new Set(before);
                  if (open) next.add(group.itemId);
                  else next.delete(group.itemId);
                  return next;
                });
              }}
            >
              <Icon name={open ? 'expand_less' : 'expand_more'} size={20} />
              <span className="pissue-sheet__group-name">
                <b>{`${group.itemCode} ${group.itemName}`}</b>
                <span className="pissue__muted">
                  {t.itemSum(
                    qtyText(group.requested),
                    qtyText(group.issued),
                    qtyText(group.excess),
                  )}
                  {group.shortage > 0 ? `, ${t.shortage(qtyText(group.shortage))}` : ''}
                </span>
              </span>
            </button>
            {open ? (
              <ul className="pissue-sheet__lots" aria-label={group.itemCode}>
                {group.lots.map((lot) => (
                  <li
                    key={`${String(lot.lotId)}-${String(lot.locationId)}`}
                    className="pissue__lot"
                  >
                    <span className="pissue__lot-main">
                      <span className="pissue__lotno">{lot.lotNo}</span>
                      <span className="pissue__muted">{lot.locationCode}</span>
                    </span>
                    <span className="pissue__qty">{qtyText(lot.qty, lot.uomCode)}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        );
      })}
      {dropped.map((lotNo) => (
        <p key={lotNo} className="pissue__muted">
          {t.dropped(lotNo)}
        </p>
      ))}
    </Sheet>
  );
};

/** 다 집은 지시서 — 알림 없이 일반 확인(LOT 수 · 요청 → 출고 · 초과). 집은 LOT 만 나간다. */
export const PickedSheet = ({
  preview,
  items,
  changed,
  dropped,
  busy,
  onCancel,
  onConfirm,
}: {
  preview: Preview;
  items: readonly WholeLotItem[];
  changed: boolean;
  dropped: string[];
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) => {
  const groups = previewGroupsOf(preview, items);
  const excess = groups.some((group) => group.excess > 0);

  return (
    <Sheet
      title={changed ? t.changedTitle : t.title}
      onClose={onCancel}
      footer={
        <TwoButtons proceed={t.issue} busy={busy} onCancel={onCancel} onProceed={onConfirm} />
      }
    >
      {changed ? <AlertBanner variant="warning" title={t.changedBody} /> : null}
      <p className="pissue__note">{t.pickedLots(preview.lots.length)}</p>
      {groups.map((group) => (
        <p key={group.itemId} className="pissue__note">
          {t.pickedItem(
            group.itemName === '' ? group.itemCode : group.itemName,
            qtyText(group.requested),
            qtyText(group.issued),
            qtyText(group.excess),
          )}
          {/* 집을 LOT 없이 모자란 채로 나가는 자재(#469) — 부족을 함께 보인다. */}
          {group.shortage > 0 ? `, ${t.shortage(qtyText(group.shortage))}` : ''}
        </p>
      ))}
      {excess ? <AlertBanner variant="info" title={t.leftover} /> : null}
      {dropped.map((lotNo) => (
        <p key={lotNo} className="pissue__muted">
          {t.dropped(lotNo)}
        </p>
      ))}
    </Sheet>
  );
};

/** 덜 집음(409 PICKING_INCOMPLETE) — 덜 집은 자재 · 집을 양 · 다음 추천 LOT, 피킹 없이 내보내는 길 한 줄. */
export const IncompleteSheet = ({
  blockers,
  itemOf,
  nextLotOf,
  onClose,
}: {
  blockers: Blocker[];
  itemOf: (itemId: number) => { label: string; uomCode: string } | undefined;
  nextLotOf: (itemId: number) => LotRow | undefined;
  onClose: () => void;
}) => {
  const rows = blockers.filter(
    (each) => each.code === 'PICKING_INCOMPLETE' && each.itemId !== undefined,
  );

  return (
    <Sheet
      title={t.blockedTitle}
      onClose={onClose}
      footer={<OneButton label={t.keepPicking} onClick={onClose} />}
    >
      <AlertBanner variant="error" title={t.incomplete} />
      {rows.length === 0 ? null : (
        <table className="pissue__table">
          <thead>
            <tr>
              <th scope="col">{t.item}</th>
              <th scope="col">{t.remaining}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((each) => {
              const item = itemOf(each.itemId ?? 0);
              return (
                <tr key={each.itemId}>
                  <td>{item?.label ?? String(each.itemId)}</td>
                  <td className="pissue__short">
                    {qtyText(each.remainingQty ?? 0, item?.uomCode)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {rows.map((each) => {
        const next = nextLotOf(each.itemId ?? 0);
        const item = itemOf(each.itemId ?? 0);
        return next === undefined ? null : (
          <p key={`next-${String(each.itemId)}`} className="pissue__muted">
            {t.nextLot(next.lotNo, next.locations, qtyText(next.qty, item?.uomCode))}
          </p>
        );
      })}
      <p className="pissue__muted">{t.unpickAllHint}</p>
    </Sheet>
  );
};

/** 집은 LOT 보류(409 LOT_HELD) — 아무것도 나가지 않았다. LOT 과 사유. */
export const HeldSheet = ({ blockers, onClose }: { blockers: Blocker[]; onClose: () => void }) => {
  /* 보류 사유는 공통 코드(LOT_HOLD_REASON) 이름으로 — 못 읽거나 없는 코드면 코드 그대로(실제 앱 확인 T-5). */
  const reasons = useCodeValues(LOT_HOLD_REASON);
  const reasonOf = (code: string | undefined): string =>
    code === undefined ? t.heldReasonDefault : displayNameOf(reasons.data ?? [], code);

  return (
    <Sheet
      title={t.blockedTitle}
      onClose={onClose}
      footer={<OneButton label={t.close} onClick={onClose} />}
    >
      <AlertBanner variant="error" title={t.held}>
        {blockers
          .filter((each) => each.code === 'LOT_HELD')
          .map((each) => (
            <span key={each.lotNo ?? ''} className="pissue__block">
              {t.heldLot(each.lotNo ?? '', reasonOf(each.reasonCode))}
            </span>
          ))}
      </AlertBanner>
    </Sheet>
  );
};

/** 이미 완료(409 ALREADY_COMPLETED) — 두 번 나가지 않았다. 완료한 사람 · 시각. */
export const AlreadySheet = ({
  completedByName,
  completedAt,
  onToList,
}: {
  completedByName?: string;
  completedAt?: string;
  onToList: () => void;
}) => (
  <Sheet
    title={t.title}
    onClose={onToList}
    footer={<OneButton label={t.toList} onClick={onToList} />}
  >
    <AlertBanner variant="info" title={t.already}>
      {completedByName === undefined && completedAt === undefined
        ? null
        : t.alreadyBy(
            completedByName ?? '',
            completedAt === undefined ? '' : plantShortDateTime(completedAt),
          )}
    </AlertBanner>
  </Sheet>
);
