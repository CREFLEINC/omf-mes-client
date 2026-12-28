export interface NamedWarehouse {
  id: number;
  code: string;
  name: string;
}

export const readNamedWarehouse = (source: object, key: string): NamedWarehouse | undefined => {
  const value: unknown = Reflect.get(source, key);
  return value !== null &&
    typeof value === 'object' &&
    'id' in value &&
    typeof value.id === 'number' &&
    'code' in value &&
    typeof value.code === 'string' &&
    'name' in value &&
    typeof value.name === 'string'
    ? { id: value.id, code: value.code, name: value.name }
    : undefined;
};

export const readInProcessWarehouse = (source: object): { inProcessWarehouse?: NamedWarehouse } => {
  const inProcessWarehouse = readNamedWarehouse(source, 'inProcessWarehouse');
  return inProcessWarehouse === undefined ? {} : { inProcessWarehouse };
};

export const warehouseText = (warehouse: NamedWarehouse): string =>
  `${warehouse.name} (${warehouse.code})`;
