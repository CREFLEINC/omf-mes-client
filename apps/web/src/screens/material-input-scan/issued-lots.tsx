import { messages } from '@omf-mes/i18n';
import type { JSX } from 'react';

import { formatPlantDateTime } from '../../patterns/plant-time';
import { PuChip, PuEmpty, PuNote } from '../../patterns/pop-uniform';
import type { IssuedLotRow } from './queries';

const t = messages.materialInputScan.issuedLots;
const qtyFormat = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 6 });

/**
 * 「이 작업지시로 출고됐지만 아직 투입 안 한 LOT」(FR-022 · 계약 §4) = 투입 상태가 스캔이 아니고 남은 양 > 0.
 * 관리자 투입 확인·채움으로 최종 마감 조건을 채운 LOT 도 현장 목록에는 남는다(시안 「정한 것」 ②). 나중에 나간 LOT 이 위.
 */
export const pendingIssuedLots = (rows: readonly IssuedLotRow[]): IssuedLotRow[] =>
  rows
    .filter((row) => row.inputState !== 'SCANNED' && row.remainingQty > 0)
    .sort((left, right) => {
      const l =
        left.lastIssuedAt === undefined ? Number.POSITIVE_INFINITY : Date.parse(left.lastIssuedAt);
      const r =
        right.lastIssuedAt === undefined
          ? Number.POSITIVE_INFINITY
          : Date.parse(right.lastIssuedAt);
      return r - l;
    });

/** 관리자가 처리한 LOT(투입 확인 · 채움) — 「관리자 확인」 칩. */
export const isAdminHandled = (row: IssuedLotRow): boolean =>
  row.inputState === 'CONFIRMED' || row.inputState === 'FILLED';

export interface IssuedLotsBlockProps {
  rows: readonly IssuedLotRow[] | undefined;
  isError: boolean;
  /** 품목 코드를 서버 줄이 싣지 않았을 때 쓰는 이름. */
  describeItem: (itemId: number) => string;
  /** 재고 단위 — 서버 줄이 싣지 않았을 때 쓰는 단위(없으면 수만). */
  describeUom?: (row: IssuedLotRow) => string;
}

/** P-02-03 왼쪽 아래 목록(시안 ④). 스캔 사용 공정에서 W/O 를 골랐을 때만 화면이 그린다. */
export const IssuedLotsBlock = ({
  rows,
  isError,
  describeItem,
  describeUom,
}: IssuedLotsBlockProps): JSX.Element | null => {
  if (rows === undefined) return isError ? <PuNote tone="warn">{t.loadFailed}</PuNote> : null;
  /*
   * 출고된 LOT 이 하나도 없으면 그리지 않는다 — 「모든 자재 투입이 완료되었습니다」는 출고된 것을 다 넣었을 때의 말이다.
   * 위 목록의 「불출된 자재가 없습니다」와 함께 나오면 끝난 것인지 기다릴 것인지 알 수 없다.
   */
  if (rows.length === 0) return null;
  const pending = pendingIssuedLots(rows);
  return (
    <section className="mi-issued" aria-label={t.title}>
      {/* 제목 · 회색 건수(시안 2026-12-08). */}
      <div className="mi-issued-head">
        <b>{t.title}</b>
        <span className="n">{t.count(pending.length)}</span>
      </div>
      {pending.length === 0 ? (
        <PuEmpty icon="check" title={t.emptyTitle} />
      ) : (
        <>
          <ul className="mi-issued-list">
            {pending.map((row) => {
              const uom = row.uomCode ?? describeUom?.(row) ?? '';
              const qty = qtyFormat.format(row.remainingQty);
              const at = formatPlantDateTime(row.lastIssuedAt)?.slice(5) ?? null;
              return (
                <li key={row.lotId} className="mi-issued-row">
                  <span className="mi-issued-main">
                    <b>{row.lotNo}</b>
                    <small>
                      {t.item(row.itemCode ?? describeItem(row.itemId), row.itemName ?? '')}
                      {at === null ? '' : ` ${t.issuedAt(at)}`}
                    </small>
                  </span>
                  <span className="mi-issued-side">
                    {isAdminHandled(row) && <PuChip tone="info">{t.adminConfirmed}</PuChip>}
                    <span className="mi-issued-qty">
                      {t.remaining(uom === '' ? qty : `${qty} ${uom}`)}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="mi-issued-note">{t.note}</p>
        </>
      )}
    </section>
  );
};
