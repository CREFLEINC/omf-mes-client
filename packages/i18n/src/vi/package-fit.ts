import type { ko } from '../ko';
import type { Translated } from './translated';

export const packageFit: Translated<typeof ko.packageFit> = {
  requested: (item, requested, need, pack, uom) =>
    `${item}: đã yêu cầu ${requested} ${uom} theo đơn vị gói nhỏ (${pack} ${uom}) (cần ${need} ${uom}).`,
  detail: (need, requested, pack, uom) =>
    `Cần ${need} ${uom} → Yêu cầu ${requested} ${uom} (theo đơn vị gói nhỏ ${pack} ${uom})`,
  picking: (pack, need, uom) => `Số lượng theo đơn vị gói nhỏ ${pack} ${uom} (cần ${need} ${uom}).`,
  lotBagDiffers: (bag, pieces, uom) =>
    `LOT này có gói nhỏ ${bag} ${uom} nên được chia thành ${pieces} ${uom}.`,
  labelGroup: (total, bag, count, uom) =>
    `Chia ${total} ${uom} thành gói nhỏ ${bag} ${uom}, ${String(count)} tem`,
  remainder: (rest, uom) => `${rest} ${uom} cuối cùng là phần còn lại nhỏ hơn gói nhỏ.`,
};
