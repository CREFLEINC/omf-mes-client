import { Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState, type ReactNode } from 'react';

import { Button } from '../../patterns/button';
import { displayNameOf, LOT_HOLD_REASON, useCodeValues } from '../../patterns/code-values';
import { DialogNote } from '../../patterns/dialog-note';
import { plantShortDateTime } from '../../patterns/plant-time';
import {
  previewGroupsOf,
  qtyText,
  type Blocker,
  type ItemLocation,
  type Preview,
  type WholeLotItem,
} from './model';
import '../../patterns/item-sheet.css';
import type { LocationNameOf } from '../../patterns/locations';
import '../../patterns/list-box.css';

const t = messages.productionIssue.complete;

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

export const UnpickedSheet = ({
  preview,
  items,
  placeNameOf,
  changed,
  dropped,
  busy,
  onCancel,
  onConfirm,
}: {
  preview: Preview;
  items: readonly WholeLotItem[];
  placeNameOf: LocationNameOf;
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
      {changed ? <DialogNote tone="warning" title={t.changedBody} /> : null}
      <DialogNote tone="warning" title={t.warn} />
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
                    qtyText(group.requested, group.uomCode),
                    qtyText(group.issued, group.uomCode),
                    qtyText(group.excess, group.uomCode),
                  )}
                  {group.shortage > 0
                    ? `, ${t.shortage(qtyText(group.shortage, group.uomCode))}`
                    : ''}
                </span>
              </span>
            </button>
            {open ? (
              <ul className="list-box pissue-sheet__lots" aria-label={group.itemCode}>
                {group.lots.map((lot) => (
                  <li
                    key={`${String(lot.lotId)}-${String(lot.locationId)}`}
                    className="pissue__lot"
                  >
                    <span className="pissue__lot-main">
                      <span data-full-lot={lot.lotNo} className="pissue__lotno">
                        {lot.lotNo}
                      </span>
                      <span className="pissue__muted">{placeNameOf(lot)}</span>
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
        <p key={lotNo} data-full-lot={lotNo} className="pissue__muted">
          {t.dropped(lotNo)}
        </p>
      ))}
    </Sheet>
  );
};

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

  return (
    <Sheet
      title={changed ? t.changedTitle : t.title}
      onClose={onCancel}
      footer={
        <TwoButtons proceed={t.issue} busy={busy} onCancel={onCancel} onProceed={onConfirm} />
      }
    >
      {changed ? <DialogNote tone="warning" title={t.changedBody} /> : null}
      <p className="pissue__note">{t.pickedLots(preview.lots.length)}</p>
      {groups.map((group) => (
        <p key={group.itemId} className="pissue__note">
          {t.pickedItem(
            group.itemName === '' ? group.itemCode : group.itemName,
            qtyText(group.requested, group.uomCode),
            qtyText(group.issued, group.uomCode),
            qtyText(group.excess, group.uomCode),
          )}
          {group.shortage > 0 ? `, ${t.shortage(qtyText(group.shortage, group.uomCode))}` : ''}
        </p>
      ))}
      {dropped.map((lotNo) => (
        <p key={lotNo} data-full-lot={lotNo} className="pissue__muted">
          {t.dropped(lotNo)}
        </p>
      ))}
    </Sheet>
  );
};

export const IncompleteSheet = ({
  blockers,
  itemOf,
  nextLocationOf,
  placeNameOf,
  onClose,
}: {
  blockers: Blocker[];
  itemOf: (itemId: number) => { label: string; uomCode: string } | undefined;
  nextLocationOf: (itemId: number) => ItemLocation | undefined;
  placeNameOf: LocationNameOf;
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
      <DialogNote tone="error" title={t.incomplete} />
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
        const next = nextLocationOf(each.itemId ?? 0);
        const item = itemOf(each.itemId ?? 0);
        return next === undefined ? null : (
          <p key={`next-${String(each.itemId)}`} className="pissue__muted">
            {t.nextLocation(placeNameOf(next), qtyText(next.qty, item?.uomCode))}
          </p>
        );
      })}
      <p className="pissue__muted">{t.unpickAllHint}</p>
    </Sheet>
  );
};

export const HeldSheet = ({ blockers, onClose }: { blockers: Blocker[]; onClose: () => void }) => {
  const reasons = useCodeValues(LOT_HOLD_REASON);
  const reasonOf = (code: string | undefined): string =>
    code === undefined ? t.heldReasonDefault : displayNameOf(reasons.data ?? [], code);

  return (
    <Sheet
      title={t.blockedTitle}
      onClose={onClose}
      footer={<OneButton label={t.close} onClick={onClose} />}
    >
      <DialogNote tone="error" title={t.held}>
        {blockers
          .filter((each) => each.code === 'LOT_HELD')
          .map((each) => (
            <span key={each.lotNo ?? ''} data-full-lot={each.lotNo} className="pissue__block">
              {t.heldLot(each.lotNo ?? '', reasonOf(each.reasonCode))}
            </span>
          ))}
      </DialogNote>
    </Sheet>
  );
};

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
    <DialogNote tone="info" title={t.already}>
      {completedByName === undefined && completedAt === undefined
        ? null
        : t.alreadyBy(
            completedByName ?? '',
            completedAt === undefined ? '' : plantShortDateTime(completedAt),
          )}
    </DialogNote>
  </Sheet>
);
