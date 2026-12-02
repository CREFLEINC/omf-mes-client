import { FitLine } from '../../../patterns/fit-line';

/**
 * 주간 편성 카드 — 표 줄이 생산 라인 × 교대라 카드는 한 칸에 하나, 교대는 줄 머리로 본다(사용자 지시 2026-12-02 「주/야 칸을
 * 위/아래로」). ERP W/O 하나짜리 편성은 품목을 표 제목 아래에 한 번 두고 카드에는 수량만 둔다(`showItem` false). 여러 ERP W/O
 * 편성은 품목코드와 품목명을 같은 크기 · 굵기로 위아래에 둔다(품목명은 한 줄 — 길면 `FitLine` 이 글자를 줄인다). 확정 · 미확정
 * 칩은 두지 않는다 — 확정 여부는 카드 테두리(`data-confirmed`)와 편집 창으로 본다.
 */
export const WeeklyPlanCard = ({
  itemCode,
  itemName,
  showItem = true,
  quantity,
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
  quantity: string;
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
      <span className="erp-wo-week-card-quantity">{quantity}</span>
    </span>
  </button>
);
