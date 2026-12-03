import { FitLine } from '../../../patterns/fit-line';

/**
 * 주간 편성 카드 — 표 줄이 생산 라인 × 교대라 카드는 한 칸에 하나, 교대는 줄 머리로 본다(사용자 지시 2026-12-02 「주/야 칸을
 * 위/아래로」). ERP W/O 하나짜리 편성은 품목을 표 제목 아래에 한 번 두고 카드에는 수량만 둔다(`showItem` false) — 미니 카드 +
 * 상태 점(사용자 결정 2026-12-02 「C」): 왼쪽 점(● 확정 초록 · ○ 미확정 파랑 테두리), 오른쪽 숫자는 크게 · 단위는 작게.
 * 여러 ERP W/O 편성은 품목코드와 품목명을 같은 크기 · 굵기로 위아래에 둔다(품목명은 한 줄 — 길면 `FitLine` 이 글자를 줄인다).
 * 확정 · 미확정 칩은 두지 않는다.
 */
export const WeeklyPlanCard = ({
  itemCode,
  itemName,
  showItem = true,
  quantity,
  unit,
  confirmed,
  other = false,
  selected,
  label,
  controls,
  onSelect,
}: {
  planNo: string;
  orderNo?: string;
  itemCode?: string;
  itemName?: string;
  showItem?: boolean;
  /** 수량 — `unit` 을 주면 숫자만, 아니면 단위까지 붙인 글. */
  quantity: string;
  /** 단위 — 주면 숫자 뒤에 작게 둔다. */
  unit?: string;
  confirmed: boolean;
  other?: boolean;
  selected: boolean;
  label: string;
  controls: string;
  onSelect: () => void;
}) => (
  <button
    type="button"
    className={`erp-wo-week-plan${other ? ' erp-wo-week-plan-other' : ''}${showItem ? '' : ' is-quantity-only'}`}
    aria-label={label}
    aria-pressed={selected}
    data-confirmed={confirmed}
    aria-controls={controls}
    onClick={onSelect}
  >
    {showItem && (
      <span className="erp-wo-week-card-item">
        {itemCode && <span className="erp-wo-week-card-code">{itemCode}</span>}
        <FitLine className="erp-wo-week-card-name" text={itemName || '품목명 확인 필요'} />
      </span>
    )}
    <span className="erp-wo-week-card-bottom">
      {!showItem && <span className="erp-wo-week-card-dot" aria-hidden="true" />}
      <span className="erp-wo-week-card-quantity">
        {unit === undefined ? (
          quantity
        ) : (
          <>
            <strong>{quantity}</strong> <span className="erp-wo-week-card-unit">{unit}</span>
          </>
        )}
      </span>
    </span>
  </button>
);
