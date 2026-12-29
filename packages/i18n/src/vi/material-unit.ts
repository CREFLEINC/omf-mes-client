import type { ko } from '../ko';
import type { Translated } from './translated';

export const materialUnit: Translated<typeof ko.materialUnit> = {
  box: 'thùng',
  smallPack: 'gói nhỏ',
  source: { box: 'thùng gốc', smallPack: 'gói nhỏ gốc', lot: 'LOT gốc' },
};
