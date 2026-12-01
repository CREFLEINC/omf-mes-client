import { Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { Button } from '../../patterns/button';
import { qtyText, type LotRow } from './model';

const t = messages.productionIssue.order;

/** 집은 LOT — 「추천 LOT 외」 칩과 「집기 취소」(출고 완료 전에만). */
export const PickedLots = ({
  lots,
  uomOf,
  disabled,
  onUnpick,
}: {
  lots: LotRow[];
  uomOf: (itemId: number) => string;
  disabled: boolean;
  onUnpick: (lot: LotRow) => void;
}) => (
  <section className="pissue__card" aria-label={t.picked.heading}>
    <h2>{t.picked.heading}</h2>
    {lots.length === 0 ? <p className="pissue__muted">{t.picked.none}</p> : null}
    {lots.map((lot) => (
      <div key={lot.lotId} className="pissue__lot">
        <span className="pissue__lot-main">
          <span className="pissue__lotno">{lot.lotNo}</span>
          <span className="pissue__muted">
            {lot.locations}
            {lot.outside ? (
              <>
                {' · '}
                <Chip status="warning">{t.picked.outside}</Chip>
              </>
            ) : null}
          </span>
        </span>
        <span className="pissue__qty">{qtyText(lot.qty, uomOf(lot.itemId))}</span>
        <Button
          variant="outlined"
          size="lg"
          aria-label={t.picked.unpickLabel(lot.lotNo)}
          disabled={disabled}
          onClick={() => {
            onUnpick(lot);
          }}
        >
          {t.picked.unpick}
        </Button>
      </div>
    ))}
  </section>
);

/** 아직 집지 않은 추천 LOT — 자재마다 먼저 집을 순서(선입선출, 유효기한 품목은 기한 순). */
export const RecommendedLots = ({
  lots,
  uomOf,
}: {
  lots: LotRow[];
  uomOf: (itemId: number) => string;
}) =>
  lots.length === 0 ? null : (
    <section className="pissue__card" aria-label={t.recommended.heading}>
      <h2>
        {t.recommended.heading} <span className="pissue__muted">{`· ${t.recommended.sub}`}</span>
      </h2>
      {lots.map((lot) => (
        <div key={lot.lotId} className="pissue__lot">
          {lot.rank === null ? null : (
            <span className="pissue__rank" aria-label={t.recommended.rankLabel(lot.rank)}>
              {lot.rank}
            </span>
          )}
          <span className="pissue__lot-main">
            <span className="pissue__lotno">{lot.lotNo}</span>
            <span className="pissue__muted">{lot.locations}</span>
          </span>
          <span className="pissue__qty">{qtyText(lot.qty, uomOf(lot.itemId))}</span>
        </div>
      ))}
    </section>
  );
