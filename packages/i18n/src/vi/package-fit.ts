import type { ko } from '../ko';
import type { Translated } from './translated';

export const packageFit: Translated<typeof ko.packageFit> = {
  requested: (item, requested, need, pack, uom) =>
    `${item}: đã yêu cầu ${requested} ${uom} theo đơn vị gói nhỏ ${pack} ${uom} (cần ${need} ${uom}).`,
  detail: (need, requested, pack, uom) =>
    `Cần ${need} ${uom} → Yêu cầu ${requested} ${uom} (theo đơn vị gói nhỏ ${pack} ${uom})`,
  adjustedItems: 'Mặt hàng đã điều chỉnh theo đơn vị gói nhỏ:',
  picking: (pack, need, uom) => `Số lượng theo đơn vị gói nhỏ ${pack} ${uom} (cần ${need} ${uom}).`,
  lotBagDiffers: (bag, count, rest, uom) =>
    `LOT này có gói nhỏ ${bag} ${uom}. Khi xuất được chia: ${bag} ${uom} × ${String(count)}${rest === null ? '' : ` + ${rest} ${uom}`}`,
  labelGroup: (bag, count, rest, uom) =>
    `Gói nhỏ ${bag} ${uom} × ${String(count)}${rest === null ? '' : ` + phần còn lại ${rest} ${uom}`}`,
};
