import { Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { qtyText, type ItemRow } from './model';

const t = messages.productionIssue.order.summary;

/**
 * 자재 요약(FR-021) — 자재마다 요청 · 집음 · 집을 양 · 출고 예정 · 초과와 「다 집음」 · 「집을 LOT 없음」. 값은 서버가 낸 그대로이고, 집을 양만
 * 0 아래를 0 으로 보인다(넘친 양은 초과 칸이 말한다).
 *
 * ⭐ 2단 — 자재 한 줄(코드 · 이름 · 단위 · 다 집음) 아래에 수치 다섯 칸. 360dp 에서 일곱 열 표는 머리와 숫자가 글자
 *    단위로 끊겼다(실제 앱 확인 T-1). 수치 칸은 이름표 위 · 숫자 아래로 한눈에 읽힌다.
 */
export const ItemSummary = ({ rows }: { rows: ItemRow[] }) => (
  <section className="pissue__card" aria-label={t.heading}>
    <h2>{t.heading}</h2>
    {rows.map((row) => (
      <div key={row.itemId} className="pissue__item" role="group" aria-label={row.itemCode}>
        <div className="pissue__item-head">
          <span className="pissue__item-name">
            <span className="pissue__code">{row.itemCode}</span>
            <span className="pissue__muted">{`${row.itemName}, ${row.uomCode}`}</span>
          </span>
          {/* 집을 LOT 없음(#469)은 덜 집은 채로 끝난 것이라 「다 집음」과 가른다. */}
          {row.noLotLeft ? (
            <Chip status="warning">{t.noLotLeft}</Chip>
          ) : row.fullyPicked ? (
            <Chip status="success">{t.fullyPicked}</Chip>
          ) : null}
        </div>
        <dl className="pissue__figures">
          {(
            [
              [t.requested, row.requested],
              [t.picked, row.picked],
              [t.remaining, row.remaining],
              [t.planned, row.planned],
              [t.excess, row.excess],
            ] as const
          ).map(([label, value]) => (
            <div key={label} className="pissue__figure">
              <dt>{label}</dt>
              <dd>{qtyText(value)}</dd>
            </div>
          ))}
        </dl>
      </div>
    ))}
  </section>
);
