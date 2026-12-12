export const ERP_CODE_GROUP_CODES: readonly string[] = [
  'TRANS_TYPE',
  'COST_TYPE',
  'SL_TYPE',
  'UNIT',
  'SO_TYPE',
  'ORDER_TYPE',
  'SALE_GROUP',
  'PUR_GROUP',
];

const ERP_GROUP_SET = new Set(ERP_CODE_GROUP_CODES);

export const isErpCodeGroup = (groupCode: string): boolean => ERP_GROUP_SET.has(groupCode);
