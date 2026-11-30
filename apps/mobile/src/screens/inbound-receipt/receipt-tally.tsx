import { Tabs } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useRef } from 'react';

import { Button } from '../../patterns/button';
import { DateTimeLines } from '../../patterns/date-time-lines';
import { rowNumberStyle } from '../../patterns/row-number';

import { qtyNumber } from './lot-format';
import type { TallyGroup, TallyTab } from './receipt';
import { FitName } from '../../patterns/fit-name';

const t = messages.inboundReceipt.tally;
const c = messages.inboundReceipt.close;

export interface ReceiptTallyProps {
  /** 공장 날짜(YYYY-MM-DD) — 새 스캔이 들어가는 입하의 날짜. 제목에 YY.MM.DD 로 적는다. */
  date: string;
  /** 입하 중인 품목 — 「입하 중」 탭. */
  open: readonly TallyGroup[];
  /** 마감한 품목 — 「입하 마감」 탭. */
  done: readonly TallyGroup[];
  tab: TallyTab;
  onTab: (tab: TallyTab) => void;
  /** 방금 찍은 라벨이 들어간 입하 LOT — 그 줄을 초록으로. */
  currentId: number | null;
  /** 이미 찍은 라벨을 또 찍었을 때 그 라벨이 있는 입하 LOT — 그 줄을 회색으로. */
  duplicateId: number | null;
  /** 찍을 때마다 바뀌는 값 — 바뀌면 강조한 줄로 스크롤한다. */
  focusKey: string | null;
  onOpen: (inboundLotId: number) => void;
  /** [전체 마감]이 막힌 까닭 — 없으면 null. */
  closeLock: string | null;
  closing: boolean;
  onCloseAll: () => void;
}

/** 표 제목의 날짜 — `2026-11-23` → `26.11.23`(사용자 지시 2026-11-23). */
export const tallyDateText = (date: string): string => date.slice(2).replaceAll('-', '.');

const rowsOf = (groups: readonly TallyGroup[]): number =>
  groups.reduce((sum, group) => sum + group.rows.length, 0);
const lotsOf = (groups: readonly TallyGroup[]): number =>
  groups.reduce(
    (sum, group) => sum + group.rows.reduce((inner, row) => inner + row.detail.lotCount, 0),
    0,
  );

/**
 * 입하 표(사용자 지시 2026-11-20 「지금까지 얼마나 스캔했는지」) — 표 위 탭이 마감 전 품목(「입하 중」)과 마감한 품목
 * (「입하 마감」)을 가른다(사용자 결정 2026-11-30, 시안 A). 전에는 한 표에 섞여 있고 마감한 줄은 「마감됨」 칩으로만 갈렸다.
 *
 * 탭 아래 한 줄은 날짜 · 그 탭의 스캔 건수이고, 입하 중 탭은 오른쪽에 [전체 마감]을 둔다 — 드문 일이라 크게 두지 않는다.
 * 표는 공급사 머리 줄 아래 품목 줄이고, 공급사가 하나여도 머리 줄을 둔다(사용자 지시 2026-11-23). 표 머리 줄은 낭독기에만.
 * 행 번호(No)는 탭마다 1부터, 시각 칸은 입하 중이면 처음 찍은 때 · 입하 마감이면 마감한 때다. 품목 칸은 품목코드 위 ·
 * 품목명 아래로, 길면 글자를 줄여 한 줄에 둔다. 줄을 누르면 그 품목의 자재 관리 LOT 목록으로 간다 — 입하 중이면 하나씩
 * 빼기 · 공급사 LOT · 이 품목만 마감, 입하 마감이면 보기만. 마감 취소는 「입하 마감」 화면에서 한다.
 */
export const ReceiptTally = ({
  date,
  open,
  done,
  tab,
  onTab,
  currentId,
  duplicateId,
  focusKey,
  onOpen,
  closeLock,
  closing,
  onCloseAll,
}: ReceiptTallyProps) => {
  const lockId = useId();
  const tableRef = useRef<HTMLTableElement>(null);

  /* 찍은 줄이 화면 밖이면 그 줄로 옮긴다 — 중복이면 그 줄을 바로 눈앞에(사용자 지시 2026-11-20). */
  useEffect(() => {
    if (focusKey === null) return;
    tableRef.current
      ?.querySelector("tr[data-current='true'], tr[data-duplicate='true']")
      ?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [focusKey, tab]);

  const panelOf = (kind: TallyTab) => {
    const groups = kind === 'open' ? open : done;
    const items = rowsOf(groups);
    const lots = lotsOf(groups);
    const canClose = kind === 'open' && items > 0;

    return (
      <div className="receive-tally__panel">
        <div className="receive-tally__head">
          <h2 className="receive-tally__title">
            {tallyDateText(date)} <span className="receive-tally__total">{t.total(lots)}</span>
          </h2>
          {canClose ? (
            <Button
              variant="outlined"
              size="sm"
              className="receive-tally__close"
              aria-label={c.all(items, lots)}
              aria-describedby={closeLock === null ? undefined : lockId}
              disabled={closeLock !== null || closing}
              loading={closing}
              onClick={onCloseAll}
            >
              {c.allShort}
            </Button>
          ) : null}
        </div>
        {!canClose || closeLock === null ? null : (
          <p id={lockId} className="receive-tally__lock">
            {closeLock}
          </p>
        )}
        {items === 0 ? (
          <p className="receive-tally__empty">
            {kind === 'done' ? t.emptyDone : done.length === 0 ? t.empty : t.emptyOpen}
          </p>
        ) : (
          <div className="receive-tally__scroll">
            <table ref={tableRef} className="receive-tally__table" style={rowNumberStyle(items)}>
              <colgroup>
                <col className="receive-tally__col-no" />
                <col className="receive-tally__col-when" />
                <col />
                <col className="receive-tally__col-count" />
                <col className="receive-tally__col-qty" />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col" className="receive-tally__no">
                    {t.columns.no}
                  </th>
                  <th scope="col">{kind === 'open' ? t.columns.scannedAt : t.columns.closedAt}</th>
                  <th scope="col">{t.columns.item}</th>
                  <th scope="col" className="receive-tally__num">
                    {t.columns.count}
                  </th>
                  <th scope="col" className="receive-tally__num">
                    {t.columns.qty}
                  </th>
                </tr>
              </thead>
              {groups.map((group) => (
                <tbody key={group.supplierId}>
                  <tr className="receive-tally__group">
                    <th scope="colgroup" colSpan={5}>
                      {group.supplierName}
                    </th>
                  </tr>
                  {group.rows.map(({ no, detail }) => (
                    <tr
                      key={detail.inboundLotId}
                      data-current={detail.inboundLotId === currentId}
                      data-duplicate={detail.inboundLotId === duplicateId}
                    >
                      <td className="receive-tally__no">{no}</td>
                      {/* 행 번호 바로 뒤 시각(사용자 지시 2026-11-23) — 입하 중은 처음 찍은 때, 입하 마감은 마감한 때. */}
                      <td className="receive-tally__when">
                        <DateTimeLines
                          iso={kind === 'open' ? detail.firstRegisteredAt : detail.receivedClosedAt}
                        />
                      </td>
                      <td className="receive-tally__item">
                        <button
                          type="button"
                          className="receive-tally__open"
                          aria-label={t.open(detail.itemCode, detail.itemName)}
                          onClick={() => {
                            onOpen(detail.inboundLotId);
                          }}
                        >
                          <span className="receive-tally__code">{detail.itemCode}</span>
                          <FitName
                            className="receive-tally__name"
                            text={detail.itemName}
                            min={7}
                            lines={1}
                            whole
                          />
                        </button>
                      </td>
                      <td className="receive-tally__num receive-tally__count">{detail.lotCount}</td>
                      <td className="receive-tally__num">
                        {qtyNumber(detail.receivedQty)}
                        <small>{detail.uomCode}</small>
                      </td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
        )}
      </div>
    );
  };

  return (
    <section className="receive-tally" aria-label={t.title(tallyDateText(date))}>
      <Tabs
        aria-label={t.tabs.label}
        value={tab}
        onChange={(value) => {
          onTab(value === 'done' ? 'done' : 'open');
        }}
        items={[
          { value: 'open', label: t.tabs.open, content: tab === 'open' ? panelOf('open') : null },
          { value: 'done', label: t.tabs.done, content: tab === 'done' ? panelOf('done') : null },
        ]}
      />
    </section>
  );
};
