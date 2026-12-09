import { Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { Button } from '../../patterns/button';
import { FitName } from '../../patterns/fit-name';
import { shortLotNos } from '../../patterns/lot-short-no';
import { qtyText, type ItemRow, type LotRow } from './model';

const t = messages.productionIssue.order;

export interface ItemTableProps {
  className?: string;
  rows: ItemRow[];
  /** 이 지시서가 집은 LOT(추천 외 포함). */
  picked: LotRow[];
  /** 아직 집지 않은 추천 LOT. */
  recommended: LotRow[];
  /** LOT 줄을 누르면 시트를 연다. */
  onOpenLot: (lot: LotRow) => void;
}

/**
 * 자재 · LOT 표(PDA 최근 화면 정돈 2026-12-10) — 자재 한 줄(요청 · 피킹 · 남음) 아래에 그 자재의 피킹한 LOT(✓ · 초록 바탕)과
 * 아직 집지 않은 추천 LOT(순번)을 붙인다.
 *
 * 전에는 자재 요약 · 피킹한 LOT · 추천 LOT 세 구획이 따로 서서, 스캔하기 전부터 화면이 두 화면 넘게(1,509px) 길었다.
 * 출고 예정 · 초과는 [출고 완료] 확인 창이 보인다. LOT 은 목록 안에서 가를 수 있는 가장 짧은 번호로 한 줄, 전체 번호 ·
 * 피킹 취소는 줄을 누르면 올라오는 시트에 있다.
 */
export const ItemTable = ({
  className,
  rows,
  picked,
  recommended,
  onOpenLot,
}: ItemTableProps) => {
  const short = shortLotNos([...picked, ...recommended].map((lot) => lot.lotNo));
  const s = t.summary;

  return (
    <div className={className === undefined ? 'pissue-table__box' : `pissue-table__box ${className}`}>
      <table className="pissue-table" aria-label={s.heading}>
        <colgroup>
          <col className="pissue-table__col-mark" />
          <col />
          <col className="pissue-table__col-qty" />
          <col className="pissue-table__col-qty" />
          <col className="pissue-table__col-qty" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">
              <span className="pissue-table__hidden">No</span>
            </th>
            <th scope="col">{s.item}</th>
            <th scope="col" className="pissue-table__num">
              {s.requested}
            </th>
            <th scope="col" className="pissue-table__num">
              {s.picked}
            </th>
            <th scope="col" className="pissue-table__num">
              {s.remaining}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <ItemRows
              key={row.itemId}
              no={index + 1}
              row={row}
              picked={picked.filter((lot) => lot.itemId === row.itemId)}
              recommended={recommended.filter((lot) => lot.itemId === row.itemId)}
              shortOf={(lotNo) => short.get(lotNo) ?? lotNo}
              onOpenLot={onOpenLot}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
};

const ItemRows = ({
  no,
  row,
  picked,
  recommended,
  shortOf,
  onOpenLot,
}: {
  no: number;
  row: ItemRow;
  picked: LotRow[];
  recommended: LotRow[];
  shortOf: (lotNo: string) => string;
  onOpenLot: (lot: LotRow) => void;
}) => {
  const s = t.summary;
  /* 집을 LOT 없음(#469)은 덜 집은 채로 끝난 것이라 「피킹 완료」와 가른다. */
  const status = row.noLotLeft ? s.noLotLeft : row.fullyPicked ? s.fullyPicked : null;

  return (
    <>
      <tr
        className="pissue-table__item"
        aria-label={row.itemCode}
        data-state={row.noLotLeft ? 'noLot' : row.fullyPicked ? 'full' : undefined}
      >
        <td className="pissue-table__mark">
          {status === null ? (
            no
          ) : (
            <span role="img" aria-label={status} title={status}>
              <Icon name={row.noLotLeft ? 'error' : 'check_circle'} size={18} />
            </span>
          )}
        </td>
        <td className="pissue-table__name">
          <FitName className="pissue-table__code" text={row.itemCode} min={10} lines={1} plain />
        </td>
        <td className="pissue-table__num">{qtyText(row.requested)}</td>
        <td className="pissue-table__num">{qtyText(row.picked)}</td>
        <td className="pissue-table__num">{qtyText(row.remaining)}</td>
      </tr>
      {picked.map((lot) => (
        <LotLine key={lot.lotId} lot={lot} label={shortOf(lot.lotNo)} picked onOpen={onOpenLot} />
      ))}
      {recommended.map((lot) => (
        <LotLine key={lot.lotId} lot={lot} label={shortOf(lot.lotNo)} onOpen={onOpenLot} />
      ))}
    </>
  );
};

const LotLine = ({
  lot,
  label,
  picked = false,
  onOpen,
}: {
  lot: LotRow;
  label: string;
  picked?: boolean;
  onOpen: (lot: LotRow) => void;
}) => (
  /* 줄 어디를 눌러도 시트가 열린다 — 키보드 · 낭독기는 LOT 칸의 단추로. */
  <tr
    className="pissue-table__lot"
    data-picked={picked ? 'true' : undefined}
    onClick={() => {
      onOpen(lot);
    }}
  >
    <td className="pissue-table__mark">
      {picked ? (
        <span role="img" aria-label={t.picked.mark}>
          <Icon name="check" size={18} />
        </span>
      ) : lot.rank === null ? null : (
        <span className="pissue-table__rank" aria-label={t.recommended.rankLabel(lot.rank)}>
          {lot.rank}
        </span>
      )}
    </td>
    <td className="pissue-table__name">
      <button
        type="button"
        className="pissue-table__open"
        aria-label={t.lotSheet.open(lot.lotNo)}
        onClick={(event) => {
          event.stopPropagation();
          onOpen(lot);
        }}
      >
        <span className="pissue-table__lotno">{label}</span>
      </button>
    </td>
    <td className="pissue-table__place" colSpan={2}>
      {lot.outside ? `${lot.locations} · ${t.picked.outside}` : lot.locations}
    </td>
    <td className="pissue-table__num">{qtyText(lot.qty)}</td>
  </tr>
);

/** LOT 줄을 누르면 올라오는 시트 — 전체 번호 · 위치 · 수량, 피킹한 LOT 이면 [피킹 취소]. */
export const LotSheet = ({
  lot,
  item,
  uomCode,
  picked,
  unpickDisabled,
  onUnpick,
  onClose,
}: {
  lot: LotRow;
  item: string;
  uomCode: string;
  picked: boolean;
  unpickDisabled: boolean;
  onUnpick: () => void;
  onClose: () => void;
}) => {
  const s = t.lotSheet;
  const state = picked
    ? lot.outside
      ? `${t.picked.mark} · ${t.picked.outside}`
      : t.picked.mark
    : lot.rank === null
      ? null
      : t.recommended.rankLabel(lot.rank);

  return (
    <Dialog open onClose={onClose} title={s.title} size="sm" className="item-sheet">
      <div className="pissue-sheet__body">
        <dl className="sheet-facts">
          <dt>{s.lotNo}</dt>
          <dd className="pissue-sheet__lotno">{lot.lotNo}</dd>
          <dt>{s.item}</dt>
          <dd>{item}</dd>
          <dt>{s.location}</dt>
          <dd>{lot.locations}</dd>
          <dt>{s.qty}</dt>
          <dd>{qtyText(lot.qty, uomCode)}</dd>
          {state === null ? null : (
            <>
              <dt>{s.state}</dt>
              <dd>{state}</dd>
            </>
          )}
        </dl>
        <div className="pissue-sheet__actions">
          <Button variant="outlined" size="xl" onClick={onClose}>
            {s.close}
          </Button>
          {picked ? (
            <Button
              variant="filled"
              size="xl"
              aria-label={t.picked.unpickLabel(lot.lotNo)}
              disabled={unpickDisabled}
              onClick={onUnpick}
            >
              {t.picked.unpick}
            </Button>
          ) : null}
        </div>
      </div>
    </Dialog>
  );
};
