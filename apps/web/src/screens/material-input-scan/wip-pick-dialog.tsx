import { DatePicker } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { ListOrderSeg, type ListOrder } from '../../patterns/pop-list-order';
import { PuButton, PuDialog, PuEmpty, PuNote } from '../../patterns/pop-uniform';
import { noWorkOrder } from '../../patterns/wip-candidate-work-order';
import { useWipCandidates, type WipCandidate, type WipCandidateSort } from './queries';

const t = messages.materialInputScan.wipPick;

const QTY_FORMAT = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 6 });

/** POP 공용 정렬 단추(최신순 · 오래된순)를 후보 질의의 생산일 방향으로 옮긴다 — 최신순이 기본(desc). */
const SORT_OF: Record<ListOrder, WipCandidateSort> = { newest: 'desc', oldest: 'asc' };

export interface WipPickDialogProps {
  workOrderId: number;
  /** 머리 한 줄의 품목(코드). 모르면 빈 글. */
  itemLabel: string;
  /** 앞 공정 「10 가공」 — W/O 의 `wipSourceOperation` 으로 화면이 만든 글. */
  operationLabel: string;
  /** 고른 줄의 LOT 번호. 창은 부르는 쪽이 닫는다(스캔과 같은 조회를 지나 담긴다). */
  onPick: (candidate: WipCandidate) => void;
  onClose: () => void;
}

/**
 * 「반제품 목록에서 고르기」 창(피처 018 FR-009a~c · 시안 ① 화면 가운데 큰 창 · ② 생산일 날짜 칸 하나).
 *
 * ⭐ 고르면 창이 닫히고 그 LOT 번호로 **스캔과 같은 조회**를 한다(부르는 쪽) — 상태 · 중복 · 남은 수량 처음 값이 라벨을
 *    읽은 것과 같고, 다른 것은 기록 길 「목록」(`inputPathCode=LIST`) 하나다.
 * ⭐ 정렬은 POP 공용 [최신순 | 오래된순](사용자 지시 2026-11-19 「모든 목록 같은 모양 · 같은 말」) — 시안의 「생산일 최근 순 /
 *    오래된 순」과 같은 뜻이다. 창 안에서만 기억한다(다시 열면 최신순).
 * ⭐ 생산일은 날짜 칸 하나, 처음 비움(= 전체), 지우기로 다시 비운다. 고른 날에 없으면 빈 상태.
 * ⛔ 거르기(같은 품목 · 앞 공정 · 정상 · 남은 > 0)와 셈은 서버가 한다 — 화면은 받은 줄을 그대로 보인다.
 */
export const WipPickDialog = ({
  workOrderId,
  itemLabel,
  operationLabel,
  onPick,
  onClose,
}: WipPickDialogProps) => {
  const [order, setOrder] = useState<ListOrder>('newest');
  const [producedOn, setProducedOn] = useState<string | null>(null);
  const listId = useId();
  /* 한 번 고르면 다른 [선택]을 막는다 — 부르는 쪽이 창을 닫기 전에 두 번 눌러 두 번 담기지 않게. */
  const [isPicked, setIsPicked] = useState(false);
  const candidates = useWipCandidates(workOrderId, SORT_OF[order], producedOn, true);
  const items = candidates.data?.items ?? [];

  return (
    <PuDialog title={t.title} wide closeInHead onClose={onClose}>
      <div className="mi-wip-pick">
        <p className="mi-wip-pick-scope">{t.scope(itemLabel, operationLabel)}</p>
        {/* 정렬 → 생산일 → 건수(오른쪽) 한 줄(사용자 지시 2026-12-02). 정렬은 POP 공용 단추 그대로. */}
        <div className="mi-wip-pick-ctl">
          <ListOrderSeg value={order} onChange={setOrder} />
          <span className="mi-wip-pick-day">
            <span>{t.producedOn}</span>
            <DatePicker
              clearable
              /* 옆 [최신순 | 오래된순](40px)과 같은 높이(사용자 지시 2026-12-02). */
              size="md"
              aria-label={t.producedOn}
              placeholder={t.producedOnAll}
              value={producedOn}
              onChange={(value) => {
                setProducedOn(value);
              }}
            />
          </span>
          {candidates.data !== undefined && (
            <span className="mi-wip-pick-count" aria-live="polite">
              {t.count(items.length)}
            </span>
          )}
        </div>

        {candidates.isPending ? (
          <p role="status" className="pu-dialog-text">
            {t.loading}
          </p>
        ) : candidates.isError ? (
          <PuNote
            tone="bad"
            action={
              <PuButton size="sm" onClick={() => void candidates.refetch()}>
                {messages.common.retry}
              </PuButton>
            }
          >
            {t.loadFailed}
          </PuNote>
        ) : items.length === 0 ? (
          <PuEmpty
            title={t.emptyTitle}
            hint={producedOn === null ? undefined : t.emptyDayHint(producedOn)}
          />
        ) : (
          <>
            <div className="mi-wip-pick-head" aria-hidden="true">
              <span>{t.columns.lotNo}</span>
              <span>{t.columns.producedOn}</span>
              <span>{t.columns.workOrder}</span>
              <span className="n">{t.columns.remaining}</span>
            </div>
            <ul className="mi-wip-pick-rows" id={listId} aria-label={t.title}>
              {items.map((item) => {
                const remaining = `${QTY_FORMAT.format(item.remainingQty)} ${item.uomCode}`;

                return (
                  <li key={item.lotId}>
                    {/* 줄 전체가 고르기 단추(사용자 지시 2026-12-02 — 따로 [선택]을 두지 않는다). */}
                    <button
                      type="button"
                      className="pu-item mi-wip-pick-row"
                      disabled={isPicked}
                      aria-label={t.rowLabel(item.lotNo, remaining)}
                      onClick={() => {
                        setIsPicked(true);
                        onPick(item);
                      }}
                    >
                      <b className="mi-wip-pick-lot">{item.lotNo}</b>
                      <span>{item.producedOn}</span>
                      <span className="mi-wip-pick-wo">
                        <b>{noWorkOrder(item.workOrderNo)}</b>
                        {item.productionPlanNo !== undefined && (
                          <small>{item.productionPlanNo}</small>
                        )}
                      </span>
                      <b className="n">{remaining}</b>
                    </button>
                  </li>
                );
              })}
            </ul>
            {candidates.data.truncated && <PuNote>{t.truncated}</PuNote>}
          </>
        )}
      </div>
    </PuDialog>
  );
};
