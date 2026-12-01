import { Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { JSX } from 'react';

import type { LotWipQuantities } from './types';
import { withUom } from './uoms';

const t = messages.lotStatusHistory.detail.wipQty;

const QTY_FORMAT = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 6 });
const qty = (value: number): string => QTY_FORMAT.format(value);

export interface WipQuantityBoxProps {
  quantities: LotWipQuantities;
  producedQty: number;
  remainingQty: number;
  producedOn: string | null;
  uomCode: string | null;
  /** [조정]을 둘지 — 권한 `W-03-01-WIP-ADJ`(FR-020). */
  canAdjust: boolean;
  onAdjust: () => void;
}

/**
 * 반제품 수량 상자(피처 018 FR-019 · 시안 ③ 「S2 상세 · 수량 내역」) — 실적 · 투입(스캔 · 목록 · 관리자 확인, 018 전 투입은 0 이
 * 아닐 때만) · 옛 자동 연결 · 조정 · 남은. 숫자는 서버 LOT 상세 그대로다 — 화면이 남은 수량을 다시 세지 않는다.
 */
export const WipQuantityBox = ({
  quantities,
  producedQty,
  remainingQty,
  producedOn,
  uomCode,
  canAdjust,
  onAdjust,
}: WipQuantityBoxProps): JSX.Element => {
  const { byPath } = quantities;
  const unit = (value: number): string => withUom(qty(value), uomCode);
  const minus = (value: number): string => (value === 0 ? unit(0) : t.minus(unit(value)));

  return (
    <section className="lot-detail-wip-qty" aria-label={t.title}>
      <div className="lot-detail-wip-qty-head">
        <h3>{t.title}</h3>
        {producedOn !== null && (
          <span className="field-note">{`${t.producedOn} ${producedOn}`}</span>
        )}
        {canAdjust && (
          <Button variant="outlined" size="sm" onClick={onAdjust}>
            {t.adjust}
          </Button>
        )}
      </div>
      <dl>
        <div>
          <dt>{t.produced}</dt>
          <dd>{unit(producedQty)}</dd>
        </div>
        <div>
          <dt>{t.input}</dt>
          <dd>{minus(quantities.inputQty)}</dd>
        </div>
        <div className="is-sub">
          <dt className="visually-hidden">{t.input}</dt>
          <dd>
            {t.byPath(qty(byPath.SCAN), qty(byPath.LIST), qty(byPath.ADMIN_CONFIRM))}
            {byPath.LEGACY > 0 ? t.byPathLegacy(qty(byPath.LEGACY)) : ''}
          </dd>
        </div>
        <div>
          <dt>{t.chained}</dt>
          <dd>{minus(quantities.chainedQty)}</dd>
        </div>
        <div>
          <dt>{t.adjusted}</dt>
          <dd>{minus(-quantities.adjustedQty)}</dd>
        </div>
        <div className="is-total">
          <dt>{t.remaining}</dt>
          <dd>{unit(remainingQty)}</dd>
        </div>
      </dl>
      {quantities.chainedQty > 0 && <p className="field-note">{t.chainedNote}</p>}
    </section>
  );
};
