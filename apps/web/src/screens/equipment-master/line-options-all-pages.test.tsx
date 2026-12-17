import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderHookWithProviders } from '../../test/api-harness';
import { useEquipmentGroupOptions } from '../downtime-summary/lookups';
import { useEquipmentGroupTargets } from '../work-calendar/queries';
import { useGroupOptions } from './queries';

const LINE_COUNT = 250;

const pagedLines = (path: string, toItem: (index: number) => Record<string, unknown>) =>
  createStubFetch([
    {
      match: (request) => new URL(request.url).pathname === path,
      respond: (request) => {
        const url = new URL(request.url);
        const page = Number(url.searchParams.get('page') ?? '1');
        const size = Math.min(200, Number(url.searchParams.get('size') ?? '50'));
        const start = (page - 1) * size;
        const items = Array.from(
          { length: Math.max(0, Math.min(size, LINE_COUNT - start)) },
          (_, offset) => toItem(start + offset + 1),
        );
        return jsonResponse({ items, page: { page, size, total: LINE_COUNT } });
      },
    },
  ]);

const group = (id: number) => ({
  equipmentGroupId: id,
  plantId: 1,
  groupCode: `LINE-${String(id).padStart(4, '0')}`,
  groupName: `라인 ${String(id)}`,
  isActive: true,
});

describe('생산라인 선택지는 쪽을 끝까지 불러온다 (#515)', () => {
  it('설비 등록 창의 소속 생산라인', async () => {
    const { result } = renderHookWithProviders(() => useGroupOptions('1'), {
      fetch: pagedLines('/mdm/equipment-groups', group),
    });

    await waitFor(() => {
      expect(result.current.groups).toHaveLength(LINE_COUNT);
    });
    expect(result.current.truncated).toBe(false);
    expect(result.current.groups.at(-1)?.groupCode).toBe('LINE-0250');
  });

  it('비가동 집계의 생산라인 조건', async () => {
    const { result } = renderHookWithProviders(() => useEquipmentGroupOptions(1), {
      fetch: pagedLines('/mdm/equipment-groups', group),
    });

    await waitFor(() => {
      expect(result.current.entries).toHaveLength(LINE_COUNT);
    });
    expect(result.current.truncated).toBe(false);
  });

  it('작업 캘린더의 적용 대상 생산라인', async () => {
    const { result } = renderHookWithProviders(() => useEquipmentGroupTargets(true, 1), {
      fetch: pagedLines('/mdm/production-lines', (id) => ({
        productionLineId: id,
        plantId: 1,
        lineCode: `LINE-${String(id).padStart(4, '0')}`,
        lineName: `라인 ${String(id)}`,
        lineTypeCode: 'LINE',
        isActive: true,
      })),
    });

    await waitFor(() => {
      expect(result.current).toHaveLength(LINE_COUNT);
    });
    expect(result.current.at(-1)?.label).toBe('라인 250');
  });
});
