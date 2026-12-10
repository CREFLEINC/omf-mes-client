/**
 * 소포장 안내 — 출고 요청 수량을 소포장 단위로 맞추고, 출고 때 소포장마다 LOT 을 나눈 것을 알린다.
 * 관리웹 출고 요청·상세, PDA 자재 피킹, POP 분할 LOT 라벨이 같이 쓴다. 「올림」·「보정」 같은 말은 쓰지 않는다.
 */
export const packageFit = {
  /** 출고 요청 등록 결과 — 맞춘 품목마다 ⓘ 에 넣는 문장. */
  requested: (item: string, requested: string, need: string, pack: string, uom: string) =>
    `${item}: 요청 ${requested} ${uom} — 소포장 단위 ${pack} ${uom}에 맞춤(필요 ${need} ${uom})`,
  /** 출고 요청 상세 — 요청 수량 옆 ⓘ 에 넣는 문장. */
  detail: (need: string, requested: string, pack: string, uom: string) =>
    `필요 ${need} ${uom} → 요청 ${requested} ${uom} (소포장 단위 ${pack} ${uom}에 맞춤)`,
  /** 관리웹 요청 결과 — 맞춘 품목 이름 앞. 문장은 품목마다 ⓘ 에 있다. */
  adjustedItems: '소포장 단위에 맞춘 품목:',
  /** PDA 자재 피킹 — 계획 수량이 소포장 단위로 맞춰진 줄. */
  picking: (pack: string, need: string, uom: string) =>
    `소포장 단위 ${pack} ${uom}에 맞춘 수량입니다(필요 ${need} ${uom}).`,
  /** PDA 자재 피킹 — 스캔한 LOT 의 소포장이 요청 때 쓴 크기와 다를 때. `rest` 는 소포장보다 작은 나머지(없으면 null). */
  lotBagDiffers: (bag: string, count: number, rest: string | null, uom: string) =>
    `이 LOT의 소포장은 ${bag} ${uom}입니다. 출고 때 나뉘는 수량: ${bag} ${uom} × ${String(count)}${rest === null ? '' : ` + ${rest} ${uom}`}`,
  /** POP 분할 LOT 라벨 — 한 원래 LOT 을 소포장으로 나눈 묶음. 좁은 LOT 칸 안에 한 줄로 들어가게 짧게 쓴다. */
  labelGroup: (bag: string, count: number, rest: string | null, uom: string) =>
    `소포장 ${bag} ${uom} × ${String(count)}${rest === null ? '' : ` + 나머지 ${rest} ${uom}`}`,
};
