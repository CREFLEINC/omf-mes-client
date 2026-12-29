import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useMemo } from 'react';

import { useApiClient } from '../../../patterns/api-context';
import { locationShownName } from '../../../patterns/location-tree';
import { REFERENCE_PAGE_SIZE, type ReferenceSource } from '../../../patterns/reference-picker';
import { runRequest } from '../../../patterns/request';
import { useWorkOrderWarehouses } from '../../work-order/resource-queries';

type ProductionLine = components['schemas']['ProductionLine'];

const t = messages.erpWorkOrderFlow.process.pickers;

export const useLineSource = (
  plantId: number | null,
  lineNameOf: (line: ProductionLine) => string,
): ReferenceSource | null => {
  const { client } = useApiClient();
  return useMemo(
    () =>
      plantId === null
        ? null
        : {
            title: t.line,
            wide: true,
            key: ['reference', 'line', plantId],
            columns: { code: t.columns.lineCode, name: t.columns.lineName },
            search: async (term, page, _filterValue, size = REFERENCE_PAGE_SIZE) => {
              const data = await runRequest(() =>
                client.GET('/mdm/production-lines', {
                  params: {
                    query: {
                      plantId,
                      ...(term === '' ? {} : { q: term }),
                      page,
                      size,
                    },
                  },
                }),
              );
              return {
                items: data.items.map((item) => ({
                  id: item.productionLineId,
                  code: item.lineCode,
                  name: lineNameOf(item),
                })),
                total: data.page.total,
              };
            },
          },
    [client, lineNameOf, plantId],
  );
};

export const useEquipmentSource = (
  plantId: number | null,
  lineId: number | null,
): ReferenceSource | null => {
  const { client } = useApiClient();
  return useMemo(
    () =>
      plantId === null
        ? null
        : {
            title: t.equipment,
            key: ['reference', 'equipment', plantId, lineId],
            columns: { code: t.columns.equipmentCode, name: t.columns.equipmentName },
            search: async (term, page, _filterValue, size = REFERENCE_PAGE_SIZE) => {
              const data = await runRequest(() =>
                client.GET('/mdm/equipments', {
                  params: {
                    query: {
                      plantId,
                      ...(lineId === null ? {} : { productionLineId: lineId }),
                      ...(term === '' ? {} : { q: term }),
                      page,
                      size,
                    },
                  },
                }),
              );
              return {
                items: data.items.map((item) => ({
                  id: item.equipmentId,
                  code: item.equipmentCode,
                  name: item.equipmentName,
                  parentId: item.productionLineId ?? null,
                })),
                total: data.page.total,
              };
            },
          },
    [client, lineId, plantId],
  );
};

export const useMoldSource = (plantId: number | null): ReferenceSource | null => {
  const { client } = useApiClient();
  return useMemo(
    () =>
      plantId === null
        ? null
        : {
            title: t.mold,
            key: ['reference', 'mold', plantId],
            columns: { code: t.columns.moldCode, name: t.columns.moldName },
            search: async (term, page, _filterValue, size = REFERENCE_PAGE_SIZE) => {
              const data = await runRequest(() =>
                client.GET('/mdm/molds', {
                  params: {
                    query: {
                      plantId,
                      toolTypeCode: 'MOLD',
                      ...(term === '' ? {} : { q: term }),
                      page,
                      size,
                    },
                  },
                }),
              );
              return {
                items: data.items.map((item) => ({
                  id: item.moldId,
                  code: item.moldCode,
                  name: item.moldName,
                })),
                total: data.page.total,
              };
            },
          },
    [client, plantId],
  );
};

export const useWorkerSource = (plantId: number | null): ReferenceSource | null => {
  const { client } = useApiClient();
  return useMemo(
    () =>
      plantId === null
        ? null
        : {
            title: t.worker,
            key: ['reference', 'worker', plantId],
            columns: { code: t.columns.workerNo, name: t.columns.workerName },
            search: async (term, page, _filterValue, size = REFERENCE_PAGE_SIZE) => {
              const data = await runRequest(() =>
                client.GET('/mdm/workers', {
                  params: {
                    query: {
                      plantId,
                      ...(term === '' ? {} : { q: term }),
                      page,
                      size,
                    },
                  },
                }),
              );
              return {
                items: data.items.map((item) => ({
                  id: item.workerId,
                  code: item.workerNo,
                  name: item.workerName,
                })),
                total: data.page.total,
              };
            },
          },
    [client, plantId],
  );
};

export const useLocationSource = (
  plantId: number | null,
  warehouseTypeCode: string,
  fg?: { erpCode?: string; warehouseId?: number },
): ReferenceSource | null => {
  const { client } = useApiClient();
  const warehouses = useWorkOrderWarehouses(plantId);
  return useMemo(() => {
    const options = (warehouses.data?.items ?? [])
      .filter(
        (item) =>
          item.isActive &&
          item.plantId === plantId &&
          (fg
            ? item.warehouseTypeCode !== 'MATERIAL' &&
              !item.isExternal &&
              !item.isDefect &&
              (!fg.erpCode ||
                (item.warehouseId === fg.warehouseId && item.warehouseCode === fg.erpCode))
            : item.warehouseTypeCode === warehouseTypeCode),
      )
      .map((item) => ({ value: String(item.warehouseId), label: item.warehouseName }));
    const first = options[0];
    if (plantId === null || first === undefined) return null;
    return {
      title: t.location,
      key: [
        'reference',
        'location',
        plantId,
        warehouseTypeCode,
        fg?.erpCode ?? '',
        fg?.warehouseId ?? '',
      ],
      columns: {
        code: t.columns.locationCode,
        name: t.columns.locationName,
        group: t.columns.warehouse,
      },
      filter: { label: t.columns.warehouse, value: first.value, options },
      search: async (term, page, warehouseId, size = REFERENCE_PAGE_SIZE) => {
        if (!options.some((option) => option.value === warehouseId)) return { items: [], total: 0 };
        const data = await runRequest(() =>
          client.GET('/mdm/locations', {
            params: {
              query: {
                warehouseId: Number(warehouseId),
                ...(term === '' ? {} : { q: term }),
                page,
                size,
              },
            },
          }),
        );
        const group = options.find((option) => option.value === warehouseId)?.label;
        return {
          items: data.items
            .filter((item) => item.isActive && item.warehouseId === Number(warehouseId))
            .map((item) => ({
              id: item.locationId,
              code: item.locationCode,
              name: locationShownName(item),
              ...(group === undefined ? {} : { group }),
            })),
          total: data.page.total,
        };
      },
    };
  }, [client, plantId, warehouseTypeCode, warehouses.data, fg?.erpCode, fg?.warehouseId]);
};
