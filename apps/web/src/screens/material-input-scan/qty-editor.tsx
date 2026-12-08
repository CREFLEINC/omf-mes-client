import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { applyKeypadKey, PuInput, PuKeypad, PuSection, PuUnit } from '../../patterns/pop-uniform';
import { validateQty } from './input-qty';

const t = messages.materialInputScan;

/**
 * 친 수량의 문제를 문장으로 옮긴다. **빈 칸은 아직 오류가 아니다** — 담자마자 붉은 글씨가
 * 뜨면 작업자가 무언가 잘못한 것으로 읽는다(C-7).
 */
const qtyError = (draft: string): string | undefined => {
  const problem = validateQty(draft);
  if (problem === null || problem === 'empty') return undefined;
  /* 소수점만 누르고 아직 소수 자리를 치지 않은 중간 값(「32.」)도 오류로 보이지 않는다 — 등록은 여전히 막힌다. */
  if (problem === 'format' && /^\d+\.$/.test(draft.trim())) return undefined;

  return t.scanned.qtyProblems[problem];
};

export interface QtySectionProps {
  /** 지금 넣는 LOT. 투입 중(스캔하고 아직 기록하지 않음)일 때만 칸과 키패드가 켜진다. 아니면 `null`. */
  lot: { lotId: number; lotNo: string } | null;
  /** 칸의 값(입력 중인 투입 수량). */
  qty: string;
  /** 칸 옆과 제목 줄 오른쪽 단위 — 넣는 자재 → 고른 자재 → 작업지시 단위. 모르면 빈 문자열. */
  uom: string;
  /** 그 단위의 소수 자릿수. 0이면 소수점 키를 끄고, N이면 켜서 소수 N자리까지만 받는다. */
  decimalScale: number;
  onQtyChange: (lotId: number, value: string) => void;
  /** 화면이 따로 아는 수량 문제(반제품 남은 투입 가능 수량 초과 등). 칸 아래 같은 자리에 낸다. */
  extraError?: string;
}

/**
 * 오른쪽 「투입 수량」 구획(POP 통일 규칙 8 — 키패드는 맨 오른쪽 열).
 *
 * 칸과 키패드는 담긴 LOT이 투입 중일 때만 켜진다 — 입력은 스캔에서만 시작한다(PI-29). 스캔하면 잔량이
 * 미리 채워지고(PI-05) 작업자가 고칠 수 있다(「미전송」이면 고친 양을 보낸다, PI-26). 소수점 키는 단위의
 * 소수 자릿수가 있을 때만 켠다 — KG 등 소수 단위(omf-all-around#466). 기록은 아래 작업 줄 [투입 등록]이 한다.
 */
export const QtySection = ({
  lot,
  qty,
  uom,
  decimalScale,
  onQtyChange,
  extraError,
}: QtySectionProps) => {
  const titleId = useId();
  const errorId = useId();
  const isOn = lot !== null;
  const value = isOn ? qty : '';
  const error = isOn ? (qtyError(value) ?? extraError) : undefined;
  const isDecimal = decimalScale > 0;

  return (
    <PuSection
      title={
        <>
          {t.qty.title}
          <span className="req" aria-hidden>
            {' *'}
          </span>
        </>
      }
      labelId={titleId}
      meta={uom === '' ? undefined : <span className="pu-help">{t.qty.unit(uom)}</span>}
      split
      className="mi-qty"
      bodyClassName="mi-qty-body"
    >
      <div className="mi-qty-top">
        <div className="pu-row">
          <PuInput
            numeric
            target={isOn}
            need={error !== undefined}
            disabled={!isOn}
            aria-label={lot === null ? t.qty.title : t.scanned.qtyLabel(lot.lotNo)}
            aria-describedby={error === undefined ? undefined : errorId}
            placeholder="0"
            value={value}
            inputMode="decimal"
            autoComplete="off"
            onChange={(event) => {
              if (lot !== null) onQtyChange(lot.lotId, event.target.value);
            }}
          />
          <PuUnit>{uom === '' ? '—' : uom}</PuUnit>
        </div>
      </div>
      <PuKeypad
        /*
         * 수량 문제는 키패드 위 칸 이름 자리에 같은 모양(붉은 굵은 글씨)으로 낸다 — 칸 아래 줄은 키패드와 겹쳤다
         * (omf-all-around#376 실검증).
         */
        targetLabel={
          !isOn ? null : error === undefined ? t.qty.title : <span id={errorId}>{error}</span>
        }
        decimal={isDecimal}
        disabled={!isOn}
        onKey={(key) => {
          if (lot !== null)
            onQtyChange(
              lot.lotId,
              applyKeypadKey(qty, key, { decimal: isDecimal, maxDecimals: decimalScale }),
            );
        }}
        onClearAll={() => {
          if (lot !== null) onQtyChange(lot.lotId, '');
        }}
      />
    </PuSection>
  );
};
