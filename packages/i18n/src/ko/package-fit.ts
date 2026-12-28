export const packageFit = {
  requested: (item: string, requested: string, need: string, pack: string, uom: string) =>
    `${item}: 요청 ${requested} ${uom}, 소포장 단위 ${pack} ${uom}에 맞춤(필요 ${need} ${uom})`,
  detail: (need: string, requested: string, pack: string, uom: string) =>
    `필요 ${need} ${uom} → 요청 ${requested} ${uom} (소포장 단위 ${pack} ${uom}에 맞춤)`,
  adjustedItems: '소포장이나 대차 단위에 맞춘 품목:',
  picking: (pack: string, need: string, uom: string) =>
    `소포장 단위 ${pack} ${uom}에 맞춘 수량입니다(필요 ${need} ${uom}).`,
  lotBagDiffers: (bag: string, count: number, rest: string | null, uom: string) =>
    `이 LOT의 소포장은 ${bag} ${uom}입니다. 출고 시 나뉘는 수량: ${bag} ${uom} × ${String(count)}${rest === null ? '' : ` + ${rest} ${uom}`}`,
  labelGroup: (bag: string, count: number, rest: string | null, uom: string) =>
    `소포장 ${bag} ${uom} × ${String(count)}${rest === null ? '' : ` + 나머지 ${rest} ${uom}`}`,
  cartLoad: (cart: string, count: number, rest: string | null, uom: string) =>
    `${cart} ${uom}씩 ${String(count)}대${rest === null ? '' : ` + ${rest} ${uom}`}`,
  cartRequested: (item: string, requested: string, need: string, carts: string, uom: string) =>
    `${item}: 요청 ${requested} ${uom}, 대차 ${carts}(필요 ${need} ${uom})`,
  cartDetail: (need: string, requested: string, carts: string, uom: string) =>
    `필요 ${need} ${uom} → 요청 ${requested} ${uom} (대차 ${carts})`,
  cartPicking: (carts: string) => `대차 ${carts}`,
  cartPickingNeed: (carts: string, need: string, uom: string) =>
    `대차 ${carts}(필요 ${need} ${uom})`,
};
