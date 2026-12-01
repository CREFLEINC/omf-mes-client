import { Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { qtyText, type ItemRow } from './model';

const t = messages.productionIssue.order.summary;

/**
 * 자재 요약(FR-021) — 자재마다 요청 · 집음 · 집을 양 · 출고 예정 · 초과와 「다 집음」. 값은 서버가 낸 그대로이고, 집을 양만
 * 0 아래를 0 으로 보인다(넘친 양은 초과 칸이 말한다).
 */
export const ItemSummary = ({ rows }: { rows: ItemRow[] }) => (
  <section className="pissue__card" aria-label={t.heading}>
    <h2>{t.heading}</h2>
    <table className="pissue__table">
      <thead>
        <tr>
          <th scope="col">{t.item}</th>
          <th scope="col">{t.requested}</th>
          <th scope="col">{t.picked}</th>
          <th scope="col">{t.remaining}</th>
          <th scope="col">{t.planned}</th>
          <th scope="col">{t.excess}</th>
          <th scope="col" aria-label={t.fullyPicked} />
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.itemId} aria-label={row.itemCode}>
            <td>
              <span className="pissue__code">{row.itemCode}</span>
              <span className="pissue__muted">{`${row.itemName} · ${row.uomCode}`}</span>
            </td>
            <td>{qtyText(row.requested)}</td>
            <td>{qtyText(row.picked)}</td>
            <td>{qtyText(row.remaining)}</td>
            <td>{qtyText(row.planned)}</td>
            <td>{qtyText(row.excess)}</td>
            <td>{row.fullyPicked ? <Chip status="success">{t.fullyPicked}</Chip> : null}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </section>
);
