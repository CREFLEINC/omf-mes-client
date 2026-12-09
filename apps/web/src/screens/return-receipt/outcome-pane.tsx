import { Button, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { Link } from 'react-router';

import { DISPOSITION_REQUEST_SCREEN_PATH } from '../disposition-request/filters';
import type { ActiveLine } from './line-draft';
import type { WarehouseView } from './types';

const t = messages.returnReceipt;

export interface Outcome {
  receiptNo: string;
  lines: ActiveLine[];
  warehouse: WarehouseView;
  /** 들어간 위치의 코드 */
  locationCode: string;
  /** 반품 수량의 합 「1,391 EA」 — 단위가 섞였으면 `null` */
  totalText: string | null;
}

export interface OutcomeLineProps {
  outcome: Outcome;
  /** 같은 원 출하(또는 원 출하 없이)로 이어서 등록한다 — 나눠 돌아오는 반품 */
  onAnother: () => void;
}

/**
 * 판정 의뢰 화면(W-04-07)의 진입 주소 — LOT 하나면 그 LOT 을, 여럿이면 창고를 겨눈다.
 * 주소 키는 그 화면의 `filters.ts` 가 정한다(`lot` · `wh`).
 */
export const dispositionRequestHref = (outcome: Outcome): string => {
  const params = new URLSearchParams();
  const first = outcome.lines[0];
  if (outcome.lines.length === 1 && first !== undefined) {
    params.set('lot', String(first.source.lotId));
  } else {
    params.set('wh', String(outcome.warehouse.warehouseId));
  }

  return `${DISPOSITION_REQUEST_SCREEN_PATH}?${params.toString()}`;
};

/**
 * 등록 뒤의 바닥 줄 — 점검 줄 자리에 초록 「등록됨」 한 줄과 [판정 의뢰로 →](사용자 결정 2026-12-09 안 A).
 * 이 화면은 여기서 끝난다 — 판정은 판정 의뢰 화면에서 한다.
 */
export const OutcomeLine = ({ outcome, onAnother }: OutcomeLineProps) => (
  <div
    className="iqc-verdict-band return-receipt-check"
    data-tone="success"
    role="status"
    aria-label={t.check.done}
  >
    <span className="return-receipt-check-text">
      <span className="iqc-verdict-band-state">
        <Icon name="check_circle" size={20} aria-hidden />
        {t.check.done}
      </span>
      <span className="iqc-verdict-band-item">{`${t.fields.receiptNo} ${outcome.receiptNo}`}</span>
      <span className="iqc-verdict-band-item">{t.outcome.lines(outcome.lines.length)}</span>
      {outcome.totalText !== null && (
        <span className="iqc-verdict-band-item">{outcome.totalText}</span>
      )}
    </span>
    <span className="iqc-verdict-band-end">
      <Button variant="outlined" onClick={onAnother}>
        {t.actions.registerAnother}
      </Button>
      <Link className="action-link-button" to={dispositionRequestHref(outcome)}>
        {`${t.actions.openDisposition} →`}
      </Link>
    </span>
  </div>
);
