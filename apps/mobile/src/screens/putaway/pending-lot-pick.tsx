import { Checkbox, Chip, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { Button } from '../../patterns/button';
import { shortLotNos } from '../../patterns/lot-short-no';
import { Words } from '../../patterns/words';
import { addVerdictOf, type PendingLot, type PendingLotGroup } from './direct';
import '../../patterns/item-sheet.css';
import '../../patterns/lot-table.css';

const d = messages.putaway.direct;

/** 수량 — 천 단위 쉼표. */
const qtyText = (lot: PendingLot): string =>
  `${lot.qty.toLocaleString('ko-KR', { maximumFractionDigits: 6 })} ${lot.uomCode}`;

/**
 * 적치할 LOT 고르기 — 적치 대기 표의 한 줄(입하 LOT · 품목)에 적치 대기 LOT 이 여럿일 때 아래에서 올라온다(사용자 지시
 * 2026-11-23). 체크 칸으로 여럿을 골라 한 위치에 함께 적치한다(사용자 지시 2026-12-10) — 고른 LOT 을 담은 채 위치 스캔으로
 * 간다. 정상과 불량은 둘 창고가 달라 함께 고르지 못한다. 번호는 줄 사이에서 가를 수 있는 끝 조각(보통 일련번호)만.
 */
export const PendingLotPick = ({
  group,
  onPick,
  onDismiss,
}: {
  group: PendingLotGroup;
  onPick: (lots: PendingLot[]) => void;
  onDismiss: () => void;
}) => {
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  const shortNos = shortLotNos(group.lots.map((lot) => lot.lotNo));
  /*
   * 줄 사이를 가르는 끝 조각 — MES 형식이면 가를 수 있는 가장 짧은 조각, 아니면 끝 두 칸(「…|SUP01|0001」). 번호 전체는
   * 이름(낭독)에 있다.
   */
  const tailOf = (lotNo: string): string => {
    const short = shortNos.get(lotNo);
    if (short !== undefined && short !== lotNo) return short;
    const parts = lotNo.split('|');
    return parts.length <= 2 ? lotNo : `…|${parts.slice(-2).join('|')}`;
  };

  const chosen = group.lots.filter((lot) => picked.has(lot.lotId));
  /* 함께 고를 수 있는가 — 이미 고른 것과 판정이 같아야 한다. 아무것도 고르지 않았으면 모두 고를 수 있다. */
  const selectable = (lot: PendingLot): boolean =>
    picked.has(lot.lotId) || addVerdictOf(chosen, lot) === 'ok';
  /* 모두 선택 — 고른 것(없으면 첫 LOT)과 판정이 같은 LOT 모두. */
  const basis = chosen[0] ?? group.lots[0];
  const all = group.lots.filter(
    (lot) => basis === undefined || lot.lotStatusCode === basis.lotStatusCode,
  );
  const allPicked = all.length > 0 && all.every((lot) => picked.has(lot.lotId));

  const toggle = (lot: PendingLot) => {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(lot.lotId)) {
        next.delete(lot.lotId);
      } else {
        next.add(lot.lotId);
      }
      return next;
    });
  };

  return (
    <Dialog
      open
      onClose={onDismiss}
      title={d.pick.title}
      size="sm"
      className="item-sheet"
      footer={
        <Button
          size="lg"
          className="putaway-pick__submit"
          disabled={chosen.length === 0}
          onClick={() => {
            onPick(chosen);
          }}
        >
          {d.pick.submit(chosen.length)}
        </Button>
      }
    >
      <section className="putaway-pick">
        <dl className="sheet-facts">
          <dt>{d.pick.itemCode}</dt>
          <dd className="sheet-facts__code">{group.itemCode}</dd>
          <dt>{d.pick.itemName}</dt>
          <dd>
            <Words text={group.itemName} />
          </dd>
        </dl>
        <table className="lot-table putaway-pick__table" aria-label={d.pick.title}>
          <thead>
            <tr>
              <th scope="col" className="putaway-pick__check">
                <Checkbox
                  aria-label={d.pick.checkAll}
                  checked={allPicked}
                  indeterminate={chosen.length > 0 && !allPicked}
                  onChange={() => {
                    setPicked(allPicked ? new Set() : new Set(all.map((lot) => lot.lotId)));
                  }}
                />
              </th>
              <th scope="col">{d.pick.lotColumn}</th>
              <th scope="col">{d.columns.qty}</th>
              <th scope="col">{d.statusLabel}</th>
            </tr>
          </thead>
          <tbody>
            {group.lots.map((lot) => (
              <tr
                key={lot.lotId}
                data-latest={picked.has(lot.lotId)}
                className={selectable(lot) ? undefined : 'putaway-pick__off'}
                onClick={(event) => {
                  /*
                   * 체크 칸(label) 안을 누른 것은 체크 칸이 바꾼다 — 줄에서 또 바꾸면 두 번 바뀌어 그대로다(2026-12-10 실제 화면
                   * 확인). 줄의 나머지 칸을 누르면 여기서 바꾼다(장갑 낀 손에 체크 칸은 작다).
                   */
                  if ((event.target as Element).closest('label') !== null) return;
                  if (selectable(lot)) toggle(lot);
                }}
              >
                <td className="putaway-pick__check">
                  <Checkbox
                    aria-label={d.pick.check(lot.lotNo)}
                    checked={picked.has(lot.lotId)}
                    disabled={!selectable(lot)}
                    onChange={() => {
                      toggle(lot);
                    }}
                  />
                </td>
                <td className="lot-table__no putaway-pick__no">{tailOf(lot.lotNo)}</td>
                <td className="putaway-pick__qty">{qtyText(lot)}</td>
                <td className="putaway-pick__status">
                  {lot.lotStatusCode === 'DEFECTIVE' ? (
                    <Chip status="error">{d.defective}</Chip>
                  ) : (
                    d.normal
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </Dialog>
  );
};
