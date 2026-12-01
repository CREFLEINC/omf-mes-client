/**
 * 자재 관리 LOT 번호의 짧은 표시 — 라인 아래 LOT 줄이 쓴다(사용자 결정 2026-12-01 · 입고 관리 LOT 줄 정리 「끝 번호 · 칸 맞춤」).
 *
 * 번호는 `|` 로 가른 다섯 칸(품목코드|수량|날짜|공급사|일련번호)이다. 앞 칸(품목코드 · 수량 · 공급사)은 바로 위 라인 줄과
 * 발주 머리에 이미 있어, LOT 줄에는 끝 일련번호만 적는다. 규칙은 PDA 입하 등록(`apps/mobile` `patterns/lot-short-no.ts`)과
 * 같다 — 일련번호만, 한 라인 안에서 겹치면 날짜를 앞에 붙인다. 번호 전체는 칸에 커서를 두면 뜬다.
 */

const SEPARATOR = '|';
const SEGMENT_COUNT = 5;
const DATE = /^\d{6}$/;
const SERIAL = /^\d{4}$/;

interface LotTail {
  /** YYMMDD. */
  date: string;
  serial: string;
}

/** 번호 끝의 날짜 · 일련번호 칸. 다섯 칸 모양이 아니면 `null` — 어긋나게 끊지 않는다. */
const tailOf = (lotNo: string): LotTail | null => {
  const parts = lotNo.split(SEPARATOR);

  if (parts.length !== SEGMENT_COUNT) return null;

  const date = parts[2] ?? '';
  const serial = parts[4] ?? '';

  return DATE.test(date) && SERIAL.test(serial) ? { date, serial } : null;
};

/** 짧은 표시의 차례 — 일련번호만, 겹치면 날짜를 앞에 붙인다. */
const SHAPES: readonly ((tail: LotTail) => string)[] = [
  (tail) => tail.serial,
  (tail) => `${tail.date}${SEPARATOR}${tail.serial}`,
];

/**
 * 한 라인의 LOT 번호들을 서로 가를 수 있는 가장 짧은 표시(번호 → 표시). 줄인 번호만 싣는다 — 여기 없는 번호는 전체를 그대로 적는다.
 * 형식이 다른 번호가 하나라도 끼거나 날짜를 붙여도 겹치면 아무것도 줄이지 않는다(빈 Map).
 */
export const shortLotNos = (lotNos: readonly string[]): ReadonlyMap<string, string> => {
  const tails = lotNos.map(tailOf);

  if (lotNos.length === 0 || tails.some((tail) => tail === null)) return new Map();

  for (const shape of SHAPES) {
    const shorts = tails.map((tail) => shape(tail as LotTail));

    if (new Set(shorts).size === shorts.length) {
      return new Map(lotNos.map((lotNo, index) => [lotNo, shorts[index] as string]));
    }
  }

  return new Map();
};
