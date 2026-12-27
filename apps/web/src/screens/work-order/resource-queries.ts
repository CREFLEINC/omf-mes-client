import type { components } from '@omf-mes/api-client';
import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { fetchWarehouseList } from '../../patterns/warehouse-list';
import { fetchAllPages } from '../../patterns/fetch-all-pages';

type ProductionLine = components['schemas']['ProductionLine'];
type Equipment = components['schemas']['Equipment'];
type Shift = components['schemas']['Shift'];
type Warehouse = components['schemas']['Warehouse'];
type Location = components['schemas']['Location'];
type PageMeta = components['schemas']['PageMeta'];

export interface WorkOrderProductionLineFact {
  productionLineId: number;
  plantId: number;
  parentLineId: number | null;
  lineCode: string;
  lineName: string;
  nameVi?: string | null;
  lineTypeCode: string;
  isActive: boolean;
  defaultFgLocationId: number | null;
  defaultScrapLocationId: number | null;
}

export interface WorkOrderEquipmentFact {
  equipmentId: number;
  plantId: number;
  equipmentCode: string;
  equipmentName: string;
  equipmentTypeCode: string;
  processId: number | null;
  productionLineId: number | null;
  statusCode: string;
  isActive: boolean;
}

export interface WorkOrderShiftFact {
  shiftId: number;
  plantId: number;
  shiftCode: string;
  shiftName: string;
  startTime: string;
  endTime: string;
  crossesMidnight: boolean;
  isActive: boolean;
}

export interface WorkOrderLocationFact {
  locationId: number;
  warehouseId: number;
  warehouseCode: string | null;
  warehouseTypeCode: string | null;
  warehouseName: string | null;
  locationCode: string;
  locationName: string;
  aliasName: string | null;
  isActive: boolean;
}

export interface WorkOrderLocationLookup {
  items: WorkOrderLocationFact[];
  truncated: boolean;
  isPending: boolean;
  isError: boolean;
}

export interface WorkOrderResourceList<TItem> {
  items: TItem[];
  page: PageMeta;
  truncated: boolean;
}

export const workOrderResourceKeys = {
  all: ['work-order-resources'] as const,
  productionLines: (plantId: number | null, page: number) =>
    ['work-order-resources', 'production-lines', plantId, page] as const,
  equipments: (plantId: number | null, productionLineId: number | null, page: number) =>
    ['work-order-resources', 'equipments', plantId, productionLineId, page] as const,
  equipment: (equipmentId: number | null) =>
    ['work-order-resources', 'equipment', equipmentId] as const,
  shifts: (plantId: number | null, page: number) =>
    ['work-order-resources', 'shifts', plantId, page] as const,
  warehouses: (plantId: number | null) => ['work-order-resources', 'warehouses', plantId] as const,
  locations: (warehouseId: number) => ['work-order-resources', 'locations', warehouseId] as const,
};

export const toWorkOrderProductionLineFact = (
  productionLine: ProductionLine,
): WorkOrderProductionLineFact => ({
  productionLineId: productionLine.productionLineId,
  plantId: productionLine.plantId,
  parentLineId: productionLine.parentLineId ?? null,
  lineCode: productionLine.lineCode,
  lineName: productionLine.lineName,
  ...(productionLine.nameVi ? { nameVi: productionLine.nameVi } : {}),
  lineTypeCode: productionLine.lineTypeCode,
  isActive: productionLine.isActive,
  ...lineDefaultLocationsOf(productionLine),
});

type LineDefaultLocationKey = 'defaultFgLocationId' | 'defaultScrapLocationId';

export const lineDefaultLocationsOf = (
  source: Pick<ProductionLine, LineDefaultLocationKey>,
): Record<LineDefaultLocationKey, number | null> => ({
  defaultFgLocationId: source.defaultFgLocationId ?? null,
  defaultScrapLocationId: source.defaultScrapLocationId ?? null,
});

export const LINE_LOCATION_WAREHOUSE_TYPES = {
  defaultFgLocationId: 'PRODUCT',
  defaultScrapLocationId: 'GENERAL',
} as const;

export const toWorkOrderEquipmentFact = (equipment: Equipment): WorkOrderEquipmentFact => ({
  equipmentId: equipment.equipmentId,
  plantId: equipment.plantId,
  equipmentCode: equipment.equipmentCode,
  equipmentName: equipment.equipmentName,
  equipmentTypeCode: equipment.equipmentTypeCode,
  processId: equipment.processId ?? null,
  productionLineId: equipment.productionLineId ?? null,
  statusCode: equipment.statusCode,
  isActive: equipment.isActive,
});

export const toWorkOrderShiftFact = (shift: Shift): WorkOrderShiftFact => ({
  shiftId: shift.shiftId,
  plantId: shift.plantId,
  shiftCode: shift.shiftCode,
  shiftName: shift.shiftName,
  startTime: shift.startTime,
  endTime: shift.endTime,
  crossesMidnight: shift.crossesMidnight,
  isActive: shift.isActive,
});

const toWorkOrderLocationFact = (
  location: Location,
  warehouse: Warehouse | undefined,
): WorkOrderLocationFact => ({
  locationId: location.locationId,
  warehouseId: location.warehouseId,
  warehouseCode: warehouse?.warehouseCode ?? null,
  warehouseTypeCode: warehouse?.warehouseTypeCode ?? null,
  warehouseName: warehouse?.warehouseName ?? null,
  locationCode: location.locationCode,
  locationName: location.locationName,
  aliasName: location.aliasName,
  isActive: location.isActive,
});

const toResourceList = <TSource, TFact>(
  response: { items: TSource[]; page: PageMeta },
  toFact: (item: TSource) => TFact,
): WorkOrderResourceList<TFact> => ({
  items: response.items.map(toFact),
  page: response.page,
  truncated: response.page.total > response.items.length,
});

export const useWorkOrderProductionLines = (
  plantId: number | null,
  page: number,
): UseQueryResult<WorkOrderResourceList<WorkOrderProductionLineFact>> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderResourceKeys.productionLines(plantId, page),
    enabled: plantId !== null,
    queryFn: async ({ signal }) => {
      if (plantId === null) {
        throw new Error('A plant is required to load production lines.');
      }

      return toResourceList(
        await runRequest(() =>
          client.GET('/mdm/production-lines', {
            params: { query: { plantId, includeInactive: true, page, size: 200 } },
            signal,
          }),
        ),
        toWorkOrderProductionLineFact,
      );
    },
  });
};

export const useWorkOrderEquipment = (
  equipmentId: number | null,
): UseQueryResult<WorkOrderEquipmentFact> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderResourceKeys.equipment(equipmentId),
    enabled: equipmentId !== null,
    queryFn: async ({ signal }) => {
      if (equipmentId === null) {
        throw new Error('An equipment id is required to load the equipment.');
      }

      const detail = await runRequest(() =>
        client.GET('/mdm/equipments/{equipmentId}', { params: { path: { equipmentId } }, signal }),
      );

      return toWorkOrderEquipmentFact(detail.equipment);
    },
  });
};

export const useWorkOrderEquipments = (
  plantId: number | null,
  productionLineId: number | null,
  page: number,
): UseQueryResult<WorkOrderResourceList<WorkOrderEquipmentFact>> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderResourceKeys.equipments(plantId, productionLineId, page),
    enabled: plantId !== null,
    queryFn: async ({ signal }) => {
      if (plantId === null) {
        throw new Error('A plant is required to load equipment.');
      }

      return toResourceList(
        await runRequest(() =>
          client.GET('/mdm/equipments', {
            params: {
              query: {
                plantId,
                ...(productionLineId === null ? {} : { productionLineId }),
                statusCode: 'IN_SERVICE',
                includeInactive: true,
                page,
              },
            },
            signal,
          }),
        ),
        toWorkOrderEquipmentFact,
      );
    },
  });
};

export const useWorkOrderShifts = (
  plantId: number | null,
  page: number,
): UseQueryResult<WorkOrderResourceList<WorkOrderShiftFact>> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderResourceKeys.shifts(plantId, page),
    enabled: plantId !== null,
    queryFn: async ({ signal }) => {
      if (plantId === null) {
        throw new Error('A plant is required to load shifts.');
      }

      return toResourceList(
        await runRequest(() =>
          client.GET('/mdm/shifts', {
            params: { query: { plantId, includeInactive: true, page } },
            signal,
          }),
        ),
        toWorkOrderShiftFact,
      );
    },
  });
};

export const useWorkOrderWarehouses = (
  plantId: number | null,
): UseQueryResult<{ items: Warehouse[]; page: PageMeta }> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderResourceKeys.warehouses(plantId),
    enabled: plantId !== null,
    queryFn: (context) => {
      if (plantId === null) {
        throw new Error('A plant is required to load warehouses.');
      }

      return fetchWarehouseList(context, client, { plantId, includeInactive: true });
    },
  });
};

export const useWorkOrderLocations = (plantId: number | null): WorkOrderLocationLookup => {
  const { client } = useApiClient();
  const warehouses = useWorkOrderWarehouses(plantId);
  const activeWarehouseIds =
    warehouses.data?.items
      .filter(
        (warehouse) =>
          warehouse.isActive &&
          warehouse.plantId === plantId &&
          warehouse.warehouseTypeCode !== 'MATERIAL',
      )
      .map((warehouse) => warehouse.warehouseId) ?? [];
  const locations = useQueries({
    queries: activeWarehouseIds.map((warehouseId) => ({
      queryKey: workOrderResourceKeys.locations(warehouseId),
      queryFn: ({ signal }) =>
        fetchAllPages((page, size) =>
          runRequest(() =>
            client.GET('/mdm/locations', {
              params: { query: { warehouseId, includeInactive: true, page, size } },
              signal,
            }),
          ),
        ),
    })),
  });

  return {
    items: locations.flatMap(
      (query) =>
        query.data?.items.map((location) =>
          toWorkOrderLocationFact(
            location,
            warehouses.data?.items.find(
              (warehouse) => warehouse.warehouseId === location.warehouseId,
            ),
          ),
        ) ?? [],
    ),
    truncated:
      (warehouses.data !== undefined &&
        warehouses.data.page.total > warehouses.data.items.length) ||
      locations.some(
        (query) => query.data !== undefined && query.data.page.total > query.data.items.length,
      ),
    isPending:
      plantId !== null && (warehouses.isPending || locations.some((query) => query.isPending)),
    isError: warehouses.isError || locations.some((query) => query.isError),
  };
};
