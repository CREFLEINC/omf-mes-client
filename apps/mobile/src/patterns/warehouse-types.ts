export const PRODUCTION_WAREHOUSE = 'PRODUCTION';
export const MATERIAL_WAREHOUSE = 'MATERIAL';
export const PRODUCT_WAREHOUSE = 'PRODUCT';

export const receivesTransfersWithIssues = (warehouseTypeCode: string | undefined): boolean =>
  warehouseTypeCode === PRODUCTION_WAREHOUSE;
