import type { ko } from '../ko';
import type { Translated } from './translated';

/** 단위 코드별 베트남어 이름. 서버에 베트남어 칸이 없어 화면에서 바꾼다(omf-all-around#501). */
export const uomNames: Translated<typeof ko.uomNames> = {
  BAG: 'BAG',
  BOX: 'Hộp',
  EA: 'Cái',
  G: 'Gam',
  GR: 'Gam (ERP)',
  KG: 'Kilôgam',
  M: 'Mét',
  M2: 'Mét vuông',
  MM: 'Milimét',
  PC: 'Cái (ERP)',
  PLT: 'Pallet',
  SH: 'Tấm',
};
