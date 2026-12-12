import type { LocalizedLabel } from './localized-label';

export const ADMIN_PRODUCT_NAME = 'SAMJINLND VINA MES';

export const ADMIN_WEB_NAME: LocalizedLabel = { label: '관리웹', labelVi: 'Quản trị' };

export const ADMIN_BRAND: LocalizedLabel = {
  label: `${ADMIN_PRODUCT_NAME} ${ADMIN_WEB_NAME.label}`,
  labelVi: `${ADMIN_PRODUCT_NAME} ${ADMIN_WEB_NAME.labelVi}`,
};
